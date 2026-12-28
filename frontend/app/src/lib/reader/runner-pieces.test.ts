/**
 * A page's way into the decoder, on a stand-in of a graphics card. Whether it goes in at once or in pieces, the reader
 * writes the same and the draft is told the same, and a slow card is never given more than it does in a short while.
 */
import { Tensor } from 'onnxruntime-common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Page } from '@ra-atr/reading/preprocess';
import { StandInCard, valuesOf } from './card.fixtures';
import { LAYERS, PLAIN, Runner, type DraftConfig, type GreedyOptions, type Sessions } from './runner';
import { FULL_PATCHES } from './speed';

const VOCAB = 97;
const K = 3;
const WIDTH = 4;
const PROMPT = [11, 12, 13];
/** A full page: a row for four patches each, and one for all of them. */
const ROWS = FULL_PATCHES / 4 + 1;
const CACHE = Array.from({ length: LAYERS }, (_, i) => [`${i}.key`, `${i}.value`]).flat();
const OURS = ['logits', 'aux_states', 'row_shares', 'row_choice'];

type Feeds = Record<string, Tensor>;

let card: StandInCard;
/** The calls of the decoder: how many rows of the page and which tokens it was given, and what it was asked for. */
let calls: { rows: number; ids: number[]; asked: string[] }[];
/** What the draft was told of the rows before the tokens that it proposes. */
let told: number[][];
/** Milliseconds that the card takes for a row. */
let pace: number;

const int64 = (values: number[], dims: number[]) => new Tensor('int64', BigInt64Array.from(values, BigInt), dims);
const float32 = (values: number[], dims: number[]) => new Tensor('float32', Float32Array.from(values), dims);
const zeros = (dims: number[]) => float32(Array<number>(dims.reduce((a, b) => a * b)).fill(0), dims);
const onCard = (values: number[], rows: number) => card.tensor(Float32Array.from(values), rows);
const numbersOf = (tensor: Tensor) =>
	tensor.location === 'gpu-buffer' ? [...valuesOf(tensor)] : [...(tensor.data as Float32Array)];

/** The page's rows, no two of them alike. */
const numbers = Array.from({ length: ROWS * WIDTH }, (_, i) => Math.fround(Math.sin(i)));
const features = () => onCard(numbers, ROWS);

/**
 * A decoder with these outputs besides its cache. What it makes of a row depends on all that its cache holds up to there,
 * and on where that lies. Of the cache only the first layer's keys are looked at.
 */
const decoderWith = (outputs: string[], cacheType = 'float32') => ({
	inputNames: ['input_ids', 'table_t', ...(outputs.includes('row_shares') ? ['cell_count'] : [])],
	outputNames: outputs,
	inputMetadata: [{ name: 'past_key_values.0.key', isTensor: true, type: cacheType, shape: [] }],
	async run(feeds: Feeds, fetches: Record<string, Tensor | null>) {
		const ids = [...(feeds.input_ids!.data as BigInt64Array)].map(Number);
		const embeds = numbersOf(feeds.inputs_embeds!);
		const rows = feeds.inputs_embeds!.dims[1]!;
		// Asked for nothing by its name it gives everything, and a cache of its own.
		const isBound = 'aux_states' in fetches;
		const asked = isBound ? Object.keys(fetches).filter((name) => !name.startsWith('present')) : outputs;
		calls.push({ rows, ids, asked });
		card.work(pace * (rows + ids.length));
		// What comes back from the card is waited for.
		if (asked.includes('logits')) await card.device.queue.onSubmittedWorkDone();

		const past = feeds['past_key_values.0.key']!;
		if (isBound) expect(fetches['present.0.key']).toBe(past);
		const present = isBound ? past : onCard(numbersOf(past), past.dims[1]!);
		const cache = valuesOf(present);
		const begin = feeds.attention_mask!.dims[1]! - rows - ids.length;
		const ofPage = Array.from({ length: rows }, (_, i) => embeds[i * WIDTH]! + embeds[i * WIDTH + 3]!);
		cache.set([...ofPage, ...ids.map((id) => id / VOCAB)], begin);
		// Each row looks at those before it and at itself, and at none that lies there from before.
		let sum = 0;
		const seen = [...cache].map((value, i) => (sum += Math.fround(value * Math.cos(i))));
		const states = seen.slice(begin, begin + rows + ids.length);
		const ofTokens = states.slice(rows);
		const made: Record<string, () => Tensor> = {
			logits: () => {
				const scores = Array<number>(ids.length * VOCAB).fill(0);
				for (const [row, state] of ofTokens.entries())
					scores[row * VOCAB + (Math.floor(Math.abs(state) * 1000) % VOCAB)] = 1;
				return float32(scores, [1, ids.length, VOCAB]);
			},
			aux_states: () =>
				onCard(
					states.flatMap((state, i) => [state, begin + i]),
					states.length,
				),
			row_shares: () =>
				float32(
					ofTokens.flatMap((state) => [Math.abs(state) % 1, 0.5]),
					[1, ids.length, 2],
				),
			// Nobody has tried whether it is right, so nobody goes by it.
			row_choice: () => zeros([1, ids.length, 33]),
		};
		return Object.fromEntries([
			...asked.map((name) => [name, made[name]!()]),
			...CACHE.map((name) => [
				`present.${name}`,
				name === '0.key' ? present : (fetches[`present.${name}`] ?? zeros([1])),
			]),
		]) as Feeds;
	},
});

const draft = {
	async run(feeds: Feeds) {
		// Of the rows of the last call so many count: the drafts after them were wrong.
		const { dims } = feeds.ctx_states_all!;
		told.push(numbersOf(feeds.ctx_states_all!).slice(0, Number(feeds.ctx_len!.data[0]) * dims[2]!));
		return Object.fromEntries([
			['candidate_ids', int64(Array<number>(K * 16).fill(0), [K, 16])],
			['scores', zeros([K, 16, 16])],
			...[0, 1, 2].flatMap((i) => ['key', 'value'].map((kind) => [`present_${kind}.${i}`, zeros([1, 1, 1])])),
		]);
	},
};

/** `config`: what is otherwise with the draft. */
function runnerWith(sessions: Record<string, unknown> = {}, config: Partial<DraftConfig> = {}): Runner {
	const tokenizer = { encode: () => ({ ids: PROMPT }), decode: () => '' };
	const all = { decoder: decoderWith(OURS), draft, ...sessions } as unknown as Sessions;
	const runner = new Runner(Tensor, all, tokenizer as never);
	runner.setDraft({
		table: int64([0], [1]),
		tableOnGpu: true,
		k: K,
		cacheMode: 'in-place',
		// What lies there from before is nothing that counts.
		makeCache: (capacity) => CACHE.map(() => onCard(Array<number>(capacity).fill(7), capacity)),
		device: card.device as unknown as GPUDevice,
		...config,
	});
	return runner;
}

/** The text of a page on a card that took so many seconds to look at it, by `runner`. */
const write = (
	visionSeconds: number,
	{ runner = runnerWith(), page = features(), ...besides }: GreedyOptions & { runner?: Runner; page?: Tensor } = {},
) => runner.speculative(page, PROMPT, { maxNewTokens: 12, rule: PLAIN, visionSeconds, ...besides }, K);

/** The calls that took the page in. */
const forPage = () => calls.filter(({ rows }) => rows > 0);

beforeEach(() => {
	card = new StandInCard();
	calls = [];
	told = [];
	pace = 0;
	vi.spyOn(performance, 'now').mockImplementation(() => card.clock);
	vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4 });
	return () => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	};
});

describe('a page goes into the decoder', () => {
	it('at once where the card is fast', async () => {
		await write(1);
		expect(forPage()).toEqual([{ rows: ROWS, ids: PROMPT, asked: OURS }]);
	});

	it('in pieces where it is slow, and comes out the same', async () => {
		const whole = await write(1);
		const toldOfWhole = told;
		// It says nothing if every page came out like this.
		expect(new Set(whole.ids).size).toBeGreaterThan(8);
		expect(toldOfWhole[0]).toHaveLength((ROWS + PROMPT.length) * 2);
		told = [];
		calls = [];
		const parted = await write(20);
		expect(forPage().length).toBeGreaterThan(5);
		expect(parted.ids).toEqual(whole.ids);
		expect(parted.logProbs).toEqual(whole.logProbs);
		expect(parted.looks).toEqual(whole.looks);
		expect(told).toEqual(toldOfWhole);
	});

	it('with the whole of its rows, the prompt last, and nothing is fetched before that', async () => {
		await write(20);
		const pieces = forPage();
		expect(pieces.length).toBeGreaterThan(5);
		expect(pieces.reduce((sum, { rows }) => sum + rows, 0)).toBe(ROWS);
		const last = pieces.pop()!;
		expect(last).toMatchObject({ ids: PROMPT, asked: OURS });
		for (const { ids, asked } of pieces) {
			expect(ids).toHaveLength(1);
			expect(asked).toEqual(['aux_states']);
		}
	});

	it('so that the card is taken for a short while at a time', async () => {
		// A card that takes 20 s to look at a page needs about 0.7 s to take it in.
		pace = 700 / ROWS;
		await write(20);
		expect(card.most).toBeLessThanOrEqual(60);
		expect(card.most).toBeGreaterThan(40);
	});

	it('in no smaller pieces than the runtime takes the same way', async () => {
		await write(1000);
		const pieces = forPage();
		expect(pieces).toHaveLength(Math.floor(ROWS / 64));
		expect(Math.min(...pieces.map(({ rows }) => rows))).toBeGreaterThanOrEqual(64);
		// A region that has no more than that is one.
		calls = [];
		await write(1000, { page: onCard(numbers.slice(0, 40 * WIDTH), 40) });
		expect(forPage()).toMatchObject([{ rows: 40, ids: PROMPT }]);
	});

	it.each<[why: string, given: () => Parameters<typeof write>[1]]>([
		['the processor looked at it', () => ({ page: float32(numbers, [1, ROWS, WIDTH]) })],
		['pieces come out of the card otherwise', () => ({ runner: runnerWith({}, { device: undefined }) })],
		['its cache is copied', () => ({ runner: runnerWith({}, { cacheMode: 'gpu-copy' }) })],
	])('at once where %s, however long that took', async (_, given) => {
		const { ids } = await write(200, given());
		expect(forPage()).toHaveLength(1);
		expect(ids).toEqual((await write(1)).ids);
	});

	it('in pieces that are whole where the cache alone is in half precision', async () => {
		const { ids } = await write(1);
		const runner = runnerWith({ decoder: decoderWith(OURS, 'float16') });
		expect((await write(20, { runner })).ids).toEqual(ids);
	});

	it('which is asked for nothing that it does not have', async () => {
		const { ids } = await write(1);
		calls = [];
		const published = ['logits', 'aux_states'];
		const runner = runnerWith({ decoder: decoderWith(published) });
		expect((await write(20, { runner })).ids).toEqual(ids);
		expect(forPage().at(-1)!.asked).toEqual(published);
	});

	it('until nobody wants it any more', async () => {
		let asked = 0;
		const ending = write(20, { cancelled: () => ++asked === 3 });
		await expect(ending).rejects.toMatchObject({ name: 'AbortError' });
		expect(calls).toHaveLength(3);
		// The page itself belongs to who gave it.
		expect(card.held).toBe(ROWS * WIDTH * 4);
	});

	it('and leaves nothing on the card', async () => {
		await write(20);
		expect(card.held).toBe(ROWS * WIDTH * 4);
	});

	it('as one call in the figures, with the time of those that wrote', async () => {
		const count = async (seconds: number) => (await write(seconds)).draft!.targetCalls;
		const ofWhole = await count(1);
		expect(ofWhole).toBeGreaterThan(1);
		expect(await count(20)).toBe(ofWhole);
		calls = [];
		pace = 1;
		const { verifySeconds } = (await write(20)).draft!;
		const writing = calls.filter(({ rows }) => !rows);
		expect(1000 * verifySeconds).toBeCloseTo(writing.reduce((sum, { ids }) => sum + ids.length, 0));
	});

	it('by the time that the card took to look at it', async () => {
		const read = async (seconds: number) => {
			calls = [];
			const run = async () => {
				card.clock += 1000 * seconds;
				return { image_features: features() };
			};
			const page = { pixelValues: new Float32Array(768), rows: 1, cols: 1, contentSize: [32, 32] };
			const runner = runnerWith({ vision: { inputNames: [], run } });
			await runner.read(page as unknown as Page, { maxNewTokens: 3, rule: PLAIN });
			return forPage().length;
		};
		expect(await read(1)).toBe(1);
		expect(await read(20)).toBeGreaterThan(5);
	});
});
