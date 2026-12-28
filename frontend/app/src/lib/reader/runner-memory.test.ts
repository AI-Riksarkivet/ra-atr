/**
 * What a reading on the processor leaves behind. The cache of a page is about 100 MB there and is made anew for every call
 * of the decoder, so its memory has to be given back as soon as the next one is there: a browser's collector may let
 * dozens of them lie. The graphs are stand-ins: the model writes the next higher id, and the draft is wrong now and then.
 */
import { Tensor } from 'onnxruntime-common';
import type { InferenceSession } from 'onnxruntime-common';
import { describe, expect, it } from 'vitest';
import { wholeEncoder } from './encoder';
import { HEAD_DIM, KV_HEADS, LAYERS, PLAIN, Runner } from './runner';

const VOCAB = 100;
const K = 4;
const PREFIX = 7;
const PROMPT_IDS = [5, 10];
const CACHE = Array.from({ length: LAYERS }, (_, i) => [`${i}.key`, `${i}.value`]).flat();

type Feeds = Record<string, Tensor>;
const session = (inputNames: string[], outputNames: string[], run: (feeds: Feeds) => Feeds) =>
	({
		inputNames,
		outputNames,
		inputMetadata: [],
		run: async (feeds: Feeds) => run(feeds),
	}) as unknown as InferenceSession;
const zeros = (dims: number[]) => new Tensor('float32', new Float32Array(dims.reduce((a, b) => a * b, 1)), dims);
const heldBy = (tensor: Tensor) => (tensor.data as Float32Array).buffer as ArrayBuffer;

describe.each(['drafted', 'one a call'])('tokens %s', (how) => {
	it('leave no cache behind but the one that the next call needs', async () => {
		/** The memory of the caches that were made and handed over so far. */
		const all = new Set<ArrayBuffer>();
		const stillHeld = () => [...all].filter(({ byteLength }) => byteLength > 0).length;
		let calls = 0;

		const decoder = session(['input_ids', 'table_t'], ['logits'], (feeds) => {
			calls++;
			const past = CACHE.map((name) => heldBy(feeds[`past_key_values.${name}`]!));
			for (const one of past) all.add(one);
			// The first call has nothing behind it.
			if (calls > 1) for (const { byteLength } of past) expect(byteLength).toBeGreaterThan(0);
			expect(stillHeld()).toBe(calls > 1 ? CACHE.length : 0);

			const ids = [...(feeds.input_ids!.data as BigInt64Array)].map(Number);
			const logits = zeros([1, ids.length, VOCAB]);
			ids.forEach((id, row) => ((logits.data as Float32Array)[row * VOCAB + id + 1] = 1));
			const out: Feeds = { logits, aux_states: zeros([1, feeds.inputs_embeds!.dims[1]! + ids.length, 1]) };
			for (const name of CACHE) {
				const present = zeros([1, KV_HEADS, feeds.attention_mask!.dims[1]!, HEAD_DIM]);
				out[`present.${name}`] = present;
				all.add(heldBy(present));
			}
			return out;
		});
		const draft = session([], [], (feeds) => {
			const anchor = Number(feeds.input_ids!.data[0]);
			const candidates = Array<number>(K * 16).fill(0);
			for (let i = 0; i < K; i++) candidates[i * 16] = (anchor + i) % 5 === 0 ? 0 : anchor + i + 1;
			const out: Feeds = {
				candidate_ids: new Tensor('int64', BigInt64Array.from(candidates, BigInt), [K, 16]),
				scores: zeros([K, 16, 16]),
			};
			for (let i = 0; i < 3; i++) for (const kind of ['key', 'value']) out[`present_${kind}.${i}`] = zeros([1, 1, 1]);
			return out;
		});
		const runner = new Runner(Tensor, { vision: wholeEncoder(decoder), decoder, draft }, {} as never);
		runner.setDraft({ table: zeros([1, 1]), tableOnGpu: false, k: K, cacheMode: 'cpu-slice' });

		const page = zeros([1, PREFIX, 1024]);
		const options = { maxNewTokens: 30, rule: PLAIN };
		const { ids } =
			how === 'drafted'
				? await runner.speculative(page, PROMPT_IDS, options, K)
				: await runner.greedy(page, PROMPT_IDS, options);

		expect(ids).toEqual([...PROMPT_IDS, ...Array.from({ length: 30 }, (_, i) => 11 + i)]);
		expect(calls).toBeGreaterThan(5);
		expect(stillHeld()).toBe(0);
		// It is the caller's, who may want to read it again.
		expect(heldBy(page).byteLength).toBeGreaterThan(0);
	});
});
