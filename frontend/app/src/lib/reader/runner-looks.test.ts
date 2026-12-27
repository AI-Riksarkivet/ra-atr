/**
 * Where the runner says the model looked, and how sure it was: one of each for every token it keeps, from the row that
 * chose the token, whether tokens are read one a call or drafted and verified; and that the decoder's own word on its
 * highest scores is taken for them only after it was right. The graphs are stand-ins: the model writes the next higher
 * id, and looked most at the cell with the number of the id it read, a little at the next one, and hardly at the first;
 * the draft is wrong now and then.
 */
import { Tensor } from 'onnxruntime-common';
import type { InferenceSession } from 'onnxruntime-common';
import { describe, expect, it } from 'vitest';
import type { Look } from '@ra-atr/reading';
import { wholeEncoder } from './encoder';
import { PLAIN, Runner, type GreedyOptions } from './runner';

const VOCAB = 100;
const K = 4;
const PREFIX = 7;
const CELLS = 200;
const PROMPT_IDS = [5, 10];

type Feeds = Record<string, Tensor>;
const session = (inputNames: string[], outputNames: string[], run: (feeds: Feeds) => Feeds) =>
	({
		inputNames,
		outputNames,
		inputMetadata: [],
		run: async (feeds: Feeds) => run(feeds),
	}) as unknown as InferenceSession;
const int64 = (values: number[], dims: number[]) => new Tensor('int64', BigInt64Array.from(values, BigInt), dims);
const zeros = (dims: number[]) => new Tensor('float32', new Float32Array(dims.reduce((a, b) => a * b, 1)), dims);

/** What becomes of the scores of the decoder's calls. */
interface Scores {
	calls: number;
	fetched: number;
	disposed: number;
}

/**
 * `word`: what the decoder says is the highest score of a row whose highest is that of `best`; it says that of two
 * tokens, the second is always the first of the vocabulary.
 */
function runnerWith(
	positions: boolean,
	counts: number[],
	blocks: number[],
	word?: (best: number) => number,
	scores: Scores = { calls: 0, fetched: 0, disposed: 0 },
) {
	const inputs = ['input_ids', 'table_t', ...(positions ? ['cell_count'] : [])];
	const decoder = session(inputs, ['logits', ...(word ? ['row_choice'] : [])], (feeds) => {
		const ids = [...(feeds.input_ids!.data as BigInt64Array)].map(Number);
		blocks.push(ids.length);
		if (feeds.cell_count) counts.push(Number(feeds.cell_count.data[0]));
		const logits = zeros([1, ids.length, VOCAB]);
		const all = logits.data as Float32Array;
		ids.forEach((id, row) => (all[row * VOCAB + id + 1] = 1));
		scores.calls++;
		logits.getData = async () => (scores.fetched++, all);
		logits.dispose = () => void scores.disposed++;
		const out: Feeds = { logits, aux_states: zeros([1, feeds.inputs_embeds!.dims[1]! + ids.length, 1]) };
		const total = feeds.attention_mask!.dims[1]!;
		for (let i = 0; i < 10; i++)
			for (const kind of ['key', 'value']) out[`present.${i}.${kind}`] = zeros([1, 1, total, 1]);
		if (word) {
			const sum = Math.log(Math.E + VOCAB - 1);
			const said = ids.flatMap((id) => [sum, 1, 0, word(id + 1), 0]);
			out.row_choice = new Tensor('float32', Float32Array.from(said), [1, ids.length, 5]);
		}
		if (positions) {
			out.row_shares = zeros([1, ids.length, CELLS]);
			ids.forEach((id, row) => {
				const shares = (out.row_shares!.data as Float32Array).subarray(row * CELLS, (row + 1) * CELLS);
				shares.set([0.01]);
				shares.set([0.5, 0.25], id);
			});
		}
		return out;
	});
	const draft = session([], [], (feeds) => {
		const anchor = Number(feeds.input_ids!.data[0]);
		const candidates = Array<number>(K * 16).fill(0);
		for (let i = 0; i < K; i++) candidates[i * 16] = (anchor + i) % 5 === 0 ? 0 : anchor + i + 1;
		const out: Feeds = { candidate_ids: int64(candidates, [K, 16]), scores: zeros([K, 16, 16]) };
		for (let i = 0; i < 3; i++) for (const kind of ['key', 'value']) out[`present_${kind}.${i}`] = zeros([1, 1, 1]);
		return out;
	});
	const runner = new Runner(Tensor, { vision: wholeEncoder(decoder), decoder, draft }, {} as never);
	runner.setDraft({ table: zeros([1, 1]), tableOnGpu: false, k: K, cacheMode: 'cpu-slice' });
	return runner;
}

describe.each(['drafted', 'one a call'])('tokens %s', (how) => {
	const decode = (runner: Runner, onLooks?: GreedyOptions['onLooks'], besides: GreedyOptions = {}) => {
		const options = { maxNewTokens: 30, rule: PLAIN, ...(onLooks && { onLooks }), ...besides };
		const features = zeros([1, PREFIX, 1024]);
		return how === 'drafted'
			? runner.speculative(features, PROMPT_IDS, options, K)
			: runner.greedy(features, PROMPT_IDS, options);
	};

	it('each have the look of the row that chose them', async () => {
		const counts: number[] = [];
		const blocks: number[] = [];
		const { ids, looks, logProbs } = await decode(runnerWith(true, counts, blocks));
		const written = ids.slice(PROMPT_IDS.length);
		expect(written).toHaveLength(30);
		// One score of 1 among zeros.
		expect(logProbs).toHaveLength(30);
		for (const p of logProbs) expect(Math.exp(p)).toBeCloseTo(Math.E / (Math.E + VOCAB - 1));
		// The token before a token is the one its query stood at.
		expect(looks).toEqual(
			written.map((id) => [
				[id - 1, 0.5],
				[id, 0.25],
			]),
		);
		// The image's last row is its summary, not a cell.
		expect(new Set(counts)).toEqual(new Set([PREFIX - 1]));
		// Whole and cut-off drafts both happened.
		if (how === 'drafted') expect(blocks.length).toBeLessThan(20);
	});

	it('are told with their looks while the rest is written', async () => {
		const told: { looks: readonly Look[]; tokens: readonly number[] }[] = [];
		const { ids, looks } = await decode(runnerWith(true, [], []), (looks, tokens) =>
			told.push({ looks, tokens }),
		);
		expect(told.length).toBeGreaterThan(5);
		expect(told.flatMap(({ tokens }) => tokens)).toEqual(ids.slice(PROMPT_IDS.length));
		expect(told.flatMap(({ looks }) => looks)).toEqual(looks);
	});

	it('are the same without the extra output, and have no looks', async () => {
		const counts: number[] = [];
		const plain = await decode(runnerWith(false, counts, []));
		const withLooks = await decode(runnerWith(true, [], []));
		expect(plain.ids).toEqual(withLooks.ids);
		expect(plain.looks).toBeUndefined();
		expect(counts).toEqual([]);
	});

	describe('chosen by the decoder itself', () => {
		const warmUp = (runner: Runner) => decode(runner, undefined, { maxNewTokens: 3, warmup: true });
		const none = (): Scores => ({ calls: 0, fetched: 0, disposed: 0 });

		it('are the same, and once it was right in the warm-up no score is fetched', async () => {
			const scores = none();
			const runner = runnerWith(false, [], [], (best) => best, scores);
			await warmUp(runner);
			expect(scores.fetched).toBeGreaterThan(0);
			Object.assign(scores, none());
			const read = await decode(runner);
			const plain = await decode(runnerWith(false, [], []));
			expect(read.ids).toEqual(plain.ids);
			for (const [i, p] of read.logProbs.entries()) expect(p).toBeCloseTo(plain.logProbs[i]!, 5);
			expect(scores.fetched).toBe(0);
			// They would stay on the graphics card for good.
			expect(scores.disposed).toBe(scores.calls);
		});

		it('are looked for in all scores when it was not tried, or was wrong', async () => {
			const { ids } = await decode(runnerWith(false, [], []));
			const untried = none();
			expect((await decode(runnerWith(false, [], [], (best) => best, untried))).ids).toEqual(ids);
			expect(untried.fetched).toBeGreaterThanOrEqual(untried.calls);
			// Wrong in a later call than the first: a token that it reads there only.
			const wrong = none();
			const runner = runnerWith(false, [], [], (best) => (best > 11 ? best + 1 : best), wrong);
			await warmUp(runner);
			Object.assign(wrong, none());
			expect((await decode(runner)).ids).toEqual(ids);
			expect(wrong.fetched).toBeGreaterThanOrEqual(wrong.calls);
			expect(wrong.disposed).toBe(wrong.calls);
		});
	});
});
