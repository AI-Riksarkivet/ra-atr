/**
 * The reader's three ONNX graphs driven as `runs/htr/onnx/run_onnx.py` drives them: the vision encoder with the
 * position weights computed here, the token table, and the greedy loop over the decoder with its KV cache, under
 * the decoding rule of the published scores (`runs/htr/onnx/read_split.py`).
 *
 * The ONNX runtime and the tokenizer are handed in, so the same code runs on onnxruntime-web in the worker and on
 * onnxruntime-node in the Node check (`test/step_a.ts`), which compares its token ids with the Python runner's.
 */
import type { Tokenizer } from '@huggingface/tokenizers';
import type { InferenceSession, Tensor as OrtTensor, TensorConstructor } from 'onnxruntime-common';
import { PROMPT, answerOf, type Look, type Others } from '@ra-atr/reading';
import { Chooser, MASK_TOKEN, accept, walk, type DraftStats } from './draft';
import type { EncodeOptions, Encoder } from './encoder';
import { fastDecoder } from './fast-decode';
import { Highest, type Row } from './highest';
import { FEWEST, OnCard, SHARE, Steps } from './on-card';
import { OtherWords, type Choice } from './others';
import { piecesOf } from './pieces';
import { PATCH, SOURCE_GRID, positionWeights, type Page } from '@ra-atr/reading/preprocess';
import type { Marks } from './repetition-stop';
import { secondsToTakeIn } from './speed';

export const LAYERS = 10;
export const KV_HEADS = 8;
export const HEAD_DIM = 64;
export const HIDDEN = 1024;
export const EOS = 2;
/** read_split.py MAX_NEW. */
export const MAX_NEW = 4000;
export const GRAPHS = ['vision_encoder', 'embed_tokens', 'decoder_model_merged'] as const;
/** The draft packs add the DFlash2 draft (draft.onnx). */
export type Graph = (typeof GRAPHS)[number] | 'draft';

/** What is added to argmax. */
export interface Rule {
	repetitionPenalty: number;
	/** No n-gram of this size twice; 0 switches it off. */
	noRepeatNgram: number;
	/** ra-atr: the size in the rows of a table, where a row of empty cells may be longer than that; unset: the same. */
	tableNgram?: number;
	/** The last token allowed by the limit is `</s>`, as `generate` forces it. */
	forcedEos: boolean;
	/** ra-atr: how many times in a row a block may repeat a token or a phrase (repetition-stop.ts); 0: no stop. */
	repetitionStop?: number;
}
export const PLAIN: Rule = { repetitionPenalty: 1.0, noRepeatNgram: 0, forcedEos: false };
/**
 * ra-atr: the rule the model's own server reads with since 15 December 2026 (`serving/serve.sh` of its repository): no
 * penalty, and a stop for a block that repeats itself. On its 172 test pages the version of that day got 3.77 % of the
 * characters wrong, and 4.05 % with the penalty of 1.1 that upstream's demo still has. At most MAX_NEW new tokens.
 *
 * The size for tables is not that server's: it is the one that the model's authors give their own model for tables, since
 * no row of twelve empty cells can be written with 10. On 233 handwritten pages with tables, 60 % of the cells that stand
 * beside each other come out so instead of 57 % (F1), and the text is the same. It is for the rows only, and only where the
 * model could tell how many columns there are (draft.ts Chooser): dense tables come out worse with it.
 */
export const PUBLISHED: Rule = {
	repetitionPenalty: 1.0,
	noRepeatNgram: 10,
	tableNgram: 20,
	forcedEos: true,
	repetitionStop: 10,
};

const PRESENT: string[] = [];
const PAST: string[] = [];
/** The draft's own context cache (3 layers): its inputs and outputs. */
const DRAFT_PAST = [0, 1, 2].flatMap((i) => [`past_key.${i}`, `past_value.${i}`]);
const DRAFT_PRESENT = [0, 1, 2].flatMap((i) => [`present_key.${i}`, `present_value.${i}`]);
/** No prefix rows after the first call (a tensor with a zero dimension stays on the CPU). */
const EMPTY_EMBEDS = (Tensor: TensorConstructor) =>
	new Tensor('float32', new Float32Array(0), [1, 0, HIDDEN]);
for (let index = 0; index < LAYERS; index++) {
	for (const kind of ['key', 'value']) {
		PRESENT.push(`present.${index}.${kind}`);
		PAST.push(`past_key_values.${index}.${kind}`);
	}
}

/**
 * The outputs of the decoder that stay in GPU buffers on WebGPU: the KV cache. Only the logits come back to
 * JavaScript at each step.
 */
export function decoderOutputLocations(verify = false): Record<string, 'cpu' | 'gpu-buffer'> {
	// ra-atr: of a verify decoder's logits, `row_choice` comes back; they are fetched where that does not do (`Scores`).
	const locations: Record<string, 'cpu' | 'gpu-buffer'> = { logits: verify ? 'gpu-buffer' : 'cpu', row_choice: 'cpu' };
	for (const name of PRESENT) locations[name] = 'gpu-buffer';
	// The verify decoder's layer states go straight into the draft.
	if (verify) locations.aux_states = 'gpu-buffer';
	// ra-atr: fetched while the next call runs (`Looks`).
	locations.row_shares = 'gpu-buffer';
	return locations;
}

/** The draft's outputs: its candidates and scores to JavaScript, its context cache stays on the GPU. */
export function draftOutputLocations(): Record<string, 'cpu' | 'gpu-buffer'> {
	const locations: Record<string, 'cpu' | 'gpu-buffer'> = { candidate_ids: 'cpu', scores: 'cpu' };
	for (const name of DRAFT_PRESENT) locations[name] = 'gpu-buffer';
	return locations;
}

/** ra-atr: what the repetition penalty makes of the score of a token that was seen. It raises none. */
export function penalised(score: number, rule: Rule): number {
	const penalty = Math.fround(rule.repetitionPenalty); // float32 arithmetic, as numpy and torch do it
	return Math.fround(score < 0 ? score * penalty : score / penalty);
}

/**
 * run_onnx.apply_rule on the logits, in place: Transformers' RepetitionPenaltyLogitsProcessor, then
 * NoRepeatNGramLogitsProcessor, over prompt + generated. `seen` holds the ids so far.
 * ra-atr: `banned` holds those that would repeat an n-gram (draft.ts Chooser).
 */
export function applyRule(
	logits: Float32Array,
	seen: ReadonlySet<number>,
	banned: ReadonlySet<number> | undefined,
	rule: Rule,
): void {
	if (rule.repetitionPenalty !== 1.0) for (const id of seen) logits[id] = penalised(logits[id]!, rule);
	if (banned) for (const id of banned) logits[id] = -Infinity;
}

/** numpy argmax: the first index of the largest value. */
export function argmax(values: Float32Array): number {
	let best = 0;
	let bestValue = values[0]!;
	for (let i = 1; i < values.length; i++) {
		if (values[i]! > bestValue) {
			bestValue = values[i]!;
			best = i;
		}
	}
	return best;
}

function dispose(tensors: readonly (OrtTensor | undefined)[]): void {
	for (const tensor of tensors) {
		try {
			tensor?.dispose();
		} catch {
			// already released
		}
	}
}

/**
 * ra-atr: for a cache that is no longer needed. On the processor a page's is about 100 MB and is made anew with every
 * token. Its memory is given back here and now, for a browser's collector comes when it likes: WebKit's let up to 6 GB of
 * them lie, and ends a page that takes 8 GB on many a computer.
 */
function free(cache: readonly OrtTensor[]): void {
	for (const tensor of cache) {
		const memory = tensor.location === 'cpu' ? (tensor.data as Float32Array).buffer : undefined;
		dispose([tensor]);
		// Moved into nothing, it is gone. A browser that cannot do this yet waits for its collector.
		if (memory instanceof ArrayBuffer) memory.transfer?.(0);
	}
}

/** ra-atr: the scores that a call of the decoder gave its new rows, which may have stayed on the graphics card. */
class Scores {
	readonly #logits: OrtTensor;
	readonly #choice: OrtTensor | undefined;

	/** `choice`: the decoder's own word on each row (highest.ts), when it gives it. */
	constructor(logits: OrtTensor, choice?: OrtTensor) {
		this.#logits = logits;
		this.#choice = choice;
	}

	/** A row, as `at` counts them. */
	at(row: number): Row {
		return {
			highest: this.#choice && new Highest(rowOf(this.#choice.data as Float32Array, this.#choice, row)),
			all: async () => rowOf((await this.#logits.getData(true)) as Float32Array, this.#logits, row),
		};
	}

	/** Whether the decoder's own word on every row is what the scores say. */
	async agree(): Promise<boolean> {
		for (let row = 0; row < this.#logits.dims[1]!; row++) {
			const { highest, all } = this.at(row) as Exclude<Row, Float32Array>;
			if (!highest?.isOf(await all())) return false;
		}
		return true;
	}

	dispose(): void {
		dispose([this.#logits, this.#choice]);
	}
}

/** The values of a row of a tensor [1, rows, width], as `at` counts them. */
function rowOf(data: Float32Array, { dims: [, rows, width] }: OrtTensor, row: number): Float32Array {
	const at = (row < 0 ? rows! + row : row) * width!;
	return data.subarray(at, at + width!);
}

/** The cells that a look is told by: at most so many, and none with less than this part of the largest share. */
const LOOK_CELLS = 16;
const LOOK_LEAST = 0.1;

function lookOf(shares: Float32Array): Look {
	const least = shares[argmax(shares)]! * LOOK_LEAST;
	const cells: [number, number][] = [];
	for (let cell = 0; cell < shares.length; cell++) if (shares[cell]! >= least) cells.push([cell, shares[cell]!]);
	// Of equal shares the first cell stays the first.
	return cells.sort((a, b) => b[1] - a[1]).slice(0, LOOK_CELLS);
}

/** The looks of `count` rows of a call, the first of them `from`, as `slice` counts it. */
async function looksOf(shares: OrtTensor, from: number, count: number): Promise<Look[]> {
	const [, rows, cells] = shares.dims as [number, number, number];
	const data = (await shares.getData(true)) as Float32Array;
	return Array.from({ length: rows }, (_, row) => row)
		.slice(from)
		.slice(0, count)
		.map((row) => lookOf(data.subarray(row * cells, (row + 1) * cells)));
}

/**
 * ra-atr: the looks of a reading, call by call. On a graphics card a call's shares are on their way back while the next
 * call runs, so that the reading never waits for them.
 */
class Looks {
	readonly #calls: Promise<Look[]>[] = [];
	readonly #arrived: GreedyOptions['onLooks'];

	constructor(arrived: GreedyOptions['onLooks']) {
		this.#arrived = arrived;
	}

	/** Those of the call that chose `tokens`, the first of them from its row `from`, as `slice` counts it. */
	add(shares: OrtTensor | undefined, from: number, tokens: readonly number[]): void {
		if (!shares) return;
		const call = looksOf(shares, from, tokens.length);
		call.then(
			(looks) => this.#arrived?.(looks, tokens),
			// A reading that fails before its end asks for none of them.
			() => undefined,
		);
		this.#calls.push(call);
	}

	/** All of them, one a token; none when some were lost: a page is read without them too. */
	async all(): Promise<Look[] | undefined> {
		return Promise.all(this.#calls).then(
			(calls) => calls.flat(),
			() => undefined,
		);
	}
}

export interface Sessions {
	/** ra-atr: the graph's session, or the graph in steps (encoder.ts). */
	vision: Encoder;
	/** Absent in the fused layout, whose decoder takes token ids (the table folded into its tied lm_head). */
	embed?: InferenceSession | undefined;
	decoder: InferenceSession;
	/** The draft packs (fast32w16d, fast16v): the DFlash2 draft; the decoder is then the block-verifying one. */
	draft?: InferenceSession | undefined;
}

/**
 * How the reader's key/value cache is kept on the draft path:
 * - `in-place`: one static buffer a layer and kind ([1, 8, capacity, 64], on the GPU), bound as past AND as the
 *   pre-allocated present; GroupQueryAttention writes only the new rows at total - seq and reads nothing past
 *   total (the attention mask's length). Rolling back to the accepted length is the next call's shorter mask.
 * - `gpu-copy`: the static buffers fed as past, the runtime allocates the present (capacity rows, past copied in).
 * - `cpu-slice`: the cache comes back to the CPU each call (a device made by the page, or WASM): the present is
 *   cut to the accepted rows in JavaScript and fed again (a dynamic cache, as the one-token loop's).
 */
export type CacheMode = 'in-place' | 'gpu-copy' | 'cpu-slice';

/** What the draft path needs beside the sessions. */
export interface DraftConfig {
	/** The tied table [1024, vocab] in the decoder's float type, fed to the verify decoder and the draft. */
	table: OrtTensor;
	tableOnGpu: boolean;
	/** Tokens the draft proposes a call (1..32). */
	k: number;
	/** The cache to try first; `in-place` falls back to `gpu-copy` when the runtime refuses the binding. */
	cacheMode: CacheMode;
	/** For `in-place` / `gpu-copy`: 2 x LAYERS static cache tensors of `capacity` rows (GPU buffers). */
	makeCache?: ((capacity: number) => OrtTensor[]) | undefined;
	/** ra-atr: the card that both graphs run on, if pieces of a page come out of it as the page does. */
	device?: GPUDevice | undefined;
	/** Why the cache mode changed during this worker's life (the first refused binding), for Details. */
	cacheNote?: string | undefined;
}

export interface GreedyOptions {
	maxNewTokens?: number;
	rule?: Rule;
	/** ra-atr: the picture shows one table: the answer is made to begin with one (draft.ts Chooser). */
	asTable?: boolean;
	/** Called after each new token with all ids so far (prompt + generated); awaited. */
	onToken?: (token: number, ids: readonly number[], step: number) => void | Promise<void>;
	/** ra-atr: called when a call's looks are here, one for each of the tokens it chose, a call or so after these. */
	onLooks?: (looks: readonly Look[], tokens: readonly number[]) => void;
	/** Checked after each token: true stops the loop. */
	cancelled?: () => boolean;
	/** Draft packs: 0 reads one token a call (the verify decoder as a plain decoder); unset: the runner's k. */
	draftK?: number;
	/** The start-up's warm-up: on the draft path the end token does not stop it (a draft and a verify call run). */
	warmup?: boolean;
	/** ra-atr: how many seconds the card needed to look at the page: on the draft path a slow one takes it in in pieces. */
	visionSeconds?: number;
}

export interface Decoded {
	/** Prompt + generated, like `model.generate`. */
	ids: number[];
	promptLength: number;
	/** The first decoder call: the whole prefix (page + prompt) at once. */
	firstStepSeconds: number;
	decodeSeconds: number;
	/** Steps after the first: seconds inside `session.run` (decoder and token table), summed. */
	runSeconds: number;
	stopped: boolean;
	/** ra-atr: ended before its end, in a table that the model lost its place in (draft.ts Chooser). */
	isLost: boolean;
	/** The draft path's statistics. */
	draft?: DraftStats | undefined;
	/** ra-atr: the logarithm of the probability the model gave each generated token (draft.ts Chooser). */
	logProbs: number[];
	/** ra-atr: where the model looked for each generated token, when the decoder says it (`Look` in @ra-atr/reading). */
	looks?: Look[] | undefined;
	/** ra-atr: what else the words may be that the model is unsure of, when the draft path has read the page on a card. */
	others?: readonly Others[] | undefined;
}

/** read_split.py's row for one page, in short. */
export interface Read {
	ids: number[];
	newIds: number[];
	raw: string;
	tokens: number;
	finish: 'stop' | 'length' | 'stopped';
	ended: boolean;
	prefixLength: number;
	visionSeconds: number;
	firstStepSeconds: number;
	decodeSeconds: number;
	/** Steps after the first: seconds inside `session.run`, summed (the rest is JavaScript and messages). */
	runSeconds: number;
	draft?: DraftStats | undefined;
	/** ra-atr: one a new token, see Decoded. */
	logProbs: number[];
	looks?: Look[] | undefined;
	others?: readonly Others[] | undefined;
}

/** What the vision encoder is given of a page. ra-atr: a function of its own, for its speed is measured without a runner. */
export function encoderFeeds(
	Tensor: TensorConstructor,
	page: Page,
	inputNames: readonly string[],
): Record<string, OrtTensor> {
	const [contentHeight, contentWidth] = page.contentSize;
	if (Math.min(contentHeight, contentWidth) <= PATCH) {
		throw new Error('A page of at most 16 px on a side cannot be read (that branch is not exported).');
	}
	const pixels = new Tensor('float32', page.pixelValues, [page.rows, page.cols, 768]);
	if (inputNames.includes('pos_wy')) {
		const weights = (patches: number, content: number) =>
			new Tensor('float32', positionWeights(patches, content), [patches, SOURCE_GRID]);
		return {
			pixel_values: pixels,
			pos_wy: weights(page.rows, contentHeight),
			pos_wx: weights(page.cols, contentWidth),
		};
	}
	const sizes = BigInt64Array.from([BigInt(contentHeight), BigInt(contentWidth)]);
	return { pixel_values: pixels, content_sizes: new Tensor('int64', sizes, [1, 2]) };
}

export class Runner {
	readonly #Tensor: TensorConstructor;
	readonly #sessions: Sessions;
	readonly #tokenizer: Tokenizer;
	/** The tokenizer's decode without its per-token scan of the added tokens (fast-decode.ts), when it applies. */
	readonly #fastDecode: ((ids: readonly number[]) => string) | undefined;
	readonly #runOptions: InferenceSession.RunOptions;
	/** The decoder takes input_ids (fused layout) rather than embeddings. */
	readonly #fused: boolean;
	/** The type of the decoder's cache inputs: float16 in the fused layout's fp16 graphs, else float32. */
	readonly #cacheType: 'float16' | 'float32';
	#ones = new BigInt64Array(0);
	/** The verify decoder takes the tied table as an input (draft packs). */
	readonly #takesTable: boolean;
	/** ra-atr: the decoder's own word on its scores is what they say: compared at every call of the warm-up. */
	#choiceHolds: boolean | undefined;
	#draft: DraftConfig | undefined;

	/** `Tensor` is the runtime's tensor class (`ort.Tensor`); `runOptions` go to every `session.run`. */
	constructor(
		Tensor: TensorConstructor,
		sessions: Sessions,
		tokenizer: Tokenizer,
		runOptions: InferenceSession.RunOptions = {},
	) {
		this.#Tensor = Tensor;
		this.#sessions = sessions;
		this.#tokenizer = tokenizer;
		this.#fastDecode = fastDecoder(tokenizer);
		this.#runOptions = runOptions;
		this.#fused = sessions.decoder.inputNames.includes('input_ids');
		const cache = sessions.decoder.inputMetadata.find((m) => m.name === PAST[0]);
		this.#cacheType = cache?.isTensor && cache.type === 'float16' ? 'float16' : 'float32';
		this.#takesTable = sessions.decoder.inputNames.includes('table_t');
	}

	/** Draft packs: the table, k and the cache mode (reader.worker.ts). */
	setDraft(config: DraftConfig | undefined): void {
		this.#draft = config;
	}

	get draft(): DraftConfig | undefined {
		return this.#draft;
	}

	/** A graph's session (Details → Profile swaps one for a profiling session of the same graph, and back). */
	session(kind: 'decoder' | 'draft'): InferenceSession | undefined {
		return this.#sessions[kind];
	}

	setSession(kind: 'decoder' | 'draft', session: InferenceSession): void {
		this.#sessions[kind] = session;
	}

	/** ra-atr: the decoder has the extra output `row_shares` (tools/reader-decoder/add_outputs.py). */
	get givesLooks(): boolean {
		return this.#sessions.decoder.inputNames.includes('cell_count');
	}

	/** ra-atr: it has the extra output `row_choice` too. */
	get #givesChoice(): boolean {
		return this.#sessions.decoder.outputNames.includes('row_choice');
	}

	/**
	 * ra-atr: the scores of a call. That the graphics card finds the highest right is tried on the calls of the warm-up;
	 * until it is known, and where it does not, they are looked for here.
	 */
	async #scoresOf(outputs: Record<string, OrtTensor>, warmup: boolean): Promise<Scores> {
		const { logits, row_choice: choice } = outputs;
		if (warmup && choice && this.#choiceHolds !== false)
			this.#choiceHolds = await new Scores(logits!, choice).agree();
		return new Scores(logits!, this.#choiceHolds ? choice : undefined);
	}

	/** ra-atr: the number of image cells of a page of `prefix` rows, whose last row is a summary and no cell. */
	#cellCount(prefix: number): OrtTensor {
		return new this.#Tensor('int64', BigInt64Array.from([BigInt(prefix - 1)]), [1]);
	}

	get tokenizer(): Tokenizer {
		return this.#tokenizer;
	}

	#marks: Marks | undefined;

	/** ra-atr: the tokens that a block's marks are written with, for a rule that stops repetition. */
	#marksFor({ repetitionStop }: Rule): Marks | undefined {
		if (!repetitionStop) return undefined;
		if (this.#marks) return this.#marks;
		const vocabulary = [...this.#tokenizer.get_vocab(true)];
		const those = (is: (token: string) => boolean) => vocabulary.flatMap(([token, id]) => (is(token) ? [id] : []));
		const named = (start: string) => those((token) => token.startsWith(start) && token.endsWith('>'));
		return (this.#marks = {
			corners: named('<x_'),
			classes: new Set(named('<class_')),
			table: this.promptIds('\\begin{tabular'),
			cells: new Map(
				vocabulary.filter(([token]) => token.includes('&')).map(([token, id]) => [id, token.split('&').length - 1]),
			),
			rows: new Set(those((token) => token.includes('\\\\'))),
		});
	}

	/** One token's embedding needs no session of its own (fused layout). */
	get fused(): boolean {
		return this.#fused;
	}

	promptIds(prompt: string = PROMPT): number[] {
		return this.#tokenizer.encode(prompt, { add_special_tokens: false }).ids.map(Number);
	}

	/** Token ids -> text, special tokens kept (`batch_decode(skip_special_tokens=False)`). */
	decode(ids: readonly number[]): string {
		if (this.#fastDecode) return this.#fastDecode(ids);
		return this.#tokenizer.decode([...ids], {
			skip_special_tokens: false,
			clean_up_tokenization_spaces: false,
		});
	}

	/** The answer so far: the text of prompt + generated ids, cut after the prompt and cleaned. */
	answer(ids: readonly number[], prompt: string = PROMPT): string {
		return answerOf(this.decode(ids), prompt);
	}

	#stream: { ids: readonly number[]; count: number; text: string } | undefined;

	/**
	 * `answer` for the text streamed while a page is read (14 Dec): the same string, but the decoded text of all but
	 * the last few dozen ids is kept between calls, so a call decodes only the tail. Decoding all ids each time cost
	 * about 0.11 ms a token a call (68 ms at 600 tokens, every 8 tokens: most of a long page's decoding time). The
	 * byte-level decoder's text of a sequence is the concatenation of its pieces' texts as long as no piece ends
	 * inside a character (no U+FFFD), which is checked before a piece is kept. `ids` must be the one growing array
	 * of a read (the Chooser's); another array starts afresh.
	 */
	streamAnswer(ids: readonly number[], prompt: string = PROMPT): string {
		const CHUNK = 32;
		if (this.#stream?.ids !== ids || this.#stream.count > ids.length)
			this.#stream = { ids, count: 0, text: '' };
		const s = this.#stream;
		while (ids.length - s.count > 2 * CHUNK) {
			// A piece that ends inside a character is lengthened by up to 3 ids (a character is at most 4 bytes).
			let kept = false;
			for (let size = CHUNK; size <= CHUNK + 3 && !kept; size++) {
				const piece = this.decode(ids.slice(s.count, s.count + size));
				if (piece.includes('\uFFFD')) continue;
				s.text += piece;
				s.count += size;
				kept = true;
			}
			if (!kept) break;
		}
		return answerOf(s.text + this.decode(ids.slice(s.count)), prompt);
	}

	/** run_onnx.encode_page: the page's prefix embeddings [1, rows * cols / 4 + 1, 1024], on the CPU. */
	/**
	 * The vision output can come in a GPU buffer (the worker's preferredOutputLocation when the runtime owns the
	 * device); with this set (the decoder is not on that GPU) it is read to the CPU first.
	 */
	featuresToCpu = false;

	async encodePage(page: Page, how?: EncodeOptions): Promise<OrtTensor> {
		const Tensor = this.#Tensor;
		const { vision } = this.#sessions;
		const feeds = encoderFeeds(Tensor, page, vision.inputNames);
		try {
			const outputs = await vision.run(feeds, this.#runOptions, how);
			const features = outputs.image_features!;
			if (features.location !== 'gpu-buffer' || !this.featuresToCpu) return features;
			const data = (await features.getData(true)) as Float32Array;
			return new Tensor('float32', data, features.dims as number[]);
		} finally {
			dispose(Object.values(feeds));
		}
	}

	async embed(ids: readonly number[]): Promise<OrtTensor> {
		if (!this.#sessions.embed) throw new Error('This pack has no token table session (fused layout).');
		const input = new this.#Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
		try {
			const outputs = await this.#sessions.embed!.run({ input_ids: input }, this.#runOptions);
			return outputs.inputs_embeds!;
		} finally {
			dispose([input]);
		}
	}

	/** run_onnx.decoder_step: the logits of the last position and the new cache. */
	async step(
		embeds: OrtTensor,
		total: number,
		past: readonly OrtTensor[],
		ids?: readonly number[],
		prefix?: number,
		warmup = false,
	): Promise<{ scores: Scores; present: OrtTensor[]; shares: OrtTensor | undefined }> {
		if (this.#ones.length < total) this.#ones = new BigInt64Array(total + 4096).fill(1n);
		const mask = new this.#Tensor('int64', this.#ones.subarray(0, total), [1, total]);
		const feeds: Record<string, OrtTensor> = { inputs_embeds: embeds, attention_mask: mask };
		// Fused layout: the new tokens go in as ids, embedded inside the decoder (one session.run a step).
		const idTensor = ids && new this.#Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
		if (idTensor) feeds.input_ids = idTensor;
		for (let index = 0; index < PAST.length; index++) feeds[PAST[index]!] = past[index]!;
		if (this.#takesTable) {
			if (!this.#draft) throw new Error('This decoder takes the token table as an input: setDraft first.');
			feeds.table_t = this.#draft.table;
		}
		if (prefix && this.givesLooks) feeds.cell_count = this.#cellCount(prefix);
		try {
			const outputs = await this.#sessions.decoder.run(feeds, this.#runOptions);
			// The verify decoder returns every new row's logits and the draft's states: the last row is the step's.
			const scores = await this.#scoresOf(outputs, warmup);
			outputs.aux_states?.dispose();
			const present = PRESENT.map((name) => outputs[name]!);
			return { scores, present, shares: outputs.row_shares };
		} finally {
			if (idTensor) dispose([idTensor]);
		}
	}

	/** run_onnx.greedy: argmax decoding under `rule`; stops after the end token or at `maxNewTokens`. */
	async greedy(
		features: OrtTensor,
		promptIds: readonly number[],
		{ maxNewTokens = MAX_NEW, rule = PUBLISHED, asTable, onToken, onLooks, cancelled, warmup }: GreedyOptions = {},
	): Promise<Decoded> {
		const Tensor = this.#Tensor;
		const started = performance.now();
		// ra-atr: the choice is the draft path's own, a token at a time, so that the rule stands in one place.
		const chooser = new Chooser(promptIds, rule, maxNewTokens, false, this.#marksFor(rule), asTable);
		const fused = this.#fused;
		const prefix = features.dims[1]!;
		let total = prefix + promptIds.length;
		/** Fused layout: the ids of this call (the prompt, then one token); the image prefix goes in as embeddings. */
		let stepIds: number[] | undefined;
		let embeds: OrtTensor;
		if (fused) {
			embeds = features; // owned by read(): not disposed here
			stepIds = [...promptIds];
		} else {
			const promptEmbeds = await this.embed(promptIds);
			const joined = new Float32Array((prefix + promptIds.length) * HIDDEN);
			joined.set(
				(features.location === 'gpu-buffer' ? await features.getData() : features.data) as Float32Array,
				0,
			);
			joined.set(promptEmbeds.data as Float32Array, prefix * HIDDEN);
			dispose([promptEmbeds]);
			embeds = new Tensor('float32', joined, [1, total, HIDDEN]);
		}
		// A tensor with a zero dimension has no data: onnxruntime-web keeps it on the CPU whatever the session.
		let past: OrtTensor[] = PAST.map(() =>
			this.#cacheType === 'float16'
				? new Tensor('float16', new Uint16Array(0), [1, KV_HEADS, 0, HEAD_DIM])
				: new Tensor('float32', new Float32Array(0), [1, KV_HEADS, 0, HEAD_DIM]),
		);
		let firstStepSeconds = 0;
		let runSeconds = 0;
		let stopped = false;
		const looks = new Looks(onLooks);
		try {
			for (let step = 0; step < maxNewTokens; step++) {
				const runStarted = performance.now();
				const { scores, present, shares } = await this.step(embeds, total, past, stepIds, prefix, warmup);
				if (step > 0) runSeconds += (performance.now() - runStarted) / 1000;
				free(past);
				if (embeds !== features) dispose([embeds]);
				past = present;
				if (step === 0) firstStepSeconds = (performance.now() - started) / 1000;
				const token = await chooser.choose(scores.at(-1)).finally(() => scores.dispose());
				const done = chooser.keep(token);
				looks.add(shares, -1, [token]);
				if (onToken) await onToken(token, chooser.ids, step);
				if (done) break;
				if (cancelled?.()) {
					stopped = true;
					break;
				}
				if (fused) {
					embeds = new Tensor('float32', new Float32Array(0), [1, 0, HIDDEN]);
					stepIds = [token];
				} else {
					const embedStarted = performance.now();
					embeds = await this.embed([token]);
					runSeconds += (performance.now() - embedStarted) / 1000;
				}
				total += 1;
			}
		} finally {
			free(past);
		}
		return {
			ids: chooser.ids,
			promptLength: promptIds.length,
			firstStepSeconds,
			decodeSeconds: (performance.now() - started) / 1000,
			runSeconds,
			stopped,
			isLost: chooser.isLost,
			logProbs: chooser.logProbs,
			looks: this.givesLooks ? await looks.all() : undefined,
		};
	}

	/** One preprocessed page -> token ids and text. */
	async read(
		page: Page,
		options: GreedyOptions & {
			prompt?: string;
			/** ra-atr: told how much of the page has been taken in, from 0 to 1. */
			onVision?: (share: number) => void;
			onVisionDone?: (seconds: number) => void;
		} = {},
	): Promise<Read> {
		const prompt = options.prompt ?? PROMPT;
		const maxNewTokens = options.maxNewTokens ?? MAX_NEW;
		const promptIds = this.promptIds(prompt);
		const visionStarted = performance.now();
		const features = await this.encodePage(page, {
			told: options.onVision,
			cancelled: options.cancelled,
			isTrial: options.warmup,
		});
		const visionSeconds = (performance.now() - visionStarted) / 1000;
		options.onVisionDone?.(visionSeconds);
		const prefixLength = features.dims[1]!;
		let decoded: Decoded;
		const k = options.draftK ?? this.#draft?.k ?? 0;
		try {
			decoded =
				this.#sessions.draft && this.#draft && k > 0
					? await this.speculative(features, promptIds, { ...options, maxNewTokens, visionSeconds }, k)
					: await this.greedy(features, promptIds, { ...options, maxNewTokens });
		} finally {
			dispose([features]);
		}
		const newIds = decoded.ids.slice(decoded.promptLength);
		const raw = this.answer(decoded.ids, prompt);
		const capped = newIds.length >= maxNewTokens;
		return {
			ids: decoded.ids,
			newIds,
			raw,
			tokens: newIds.length,
			finish: decoded.stopped ? 'stopped' : capped || decoded.isLost ? 'length' : 'stop',
			ended: newIds[newIds.length - 1] === EOS && !capped,
			prefixLength,
			visionSeconds,
			firstStepSeconds: decoded.firstStepSeconds,
			decodeSeconds: decoded.decodeSeconds,
			runSeconds: decoded.runSeconds,
			draft: decoded.draft,
			logProbs: decoded.logProbs,
			looks: decoded.looks,
			others: decoded.others,
		};
	}

	/**
	 * Draft-and-verify (runs/htr/onnx/spec_decode.py read_spec): the verify decoder reads the page and the prompt;
	 * then each round the draft proposes k tokens after the anchor (the last token chosen, not yet in the reader's
	 * cache) from the reader's states of the rows accepted last round, the verify decoder reads [anchor, d_0..d_{k-1}]
	 * in one call, and `accept` keeps the rule's choice row by row up to the first that is not the next draft. The
	 * cache keeps the anchor and the accepted drafts; the last choice is the next anchor. Logits come back once a
	 * call (k + 1 rows), the draft's candidates and scores once a draft call; nothing else is read back on the GPU
	 * paths.
	 * ra-atr: of the logits the highest of each row, all of them only where these do not settle a choice (`Scores`).
	 */
	async speculative(
		features: OrtTensor,
		promptIds: readonly number[],
		{
			maxNewTokens = MAX_NEW,
			rule = PUBLISHED,
			asTable,
			onToken,
			onLooks,
			cancelled,
			warmup = false,
			visionSeconds = 0,
		}: GreedyOptions,
		k: number,
	): Promise<Decoded> {
		const Tensor = this.#Tensor;
		const config = this.#draft;
		const draftSession = this.#sessions.draft;
		if (!config || !draftSession) throw new Error('No draft loaded.');
		const decoder = this.#sessions.decoder;
		const started = performance.now();
		const chooser = new Chooser(promptIds, rule, maxNewTokens, warmup, this.#marksFor(rule), asTable);
		const prefix = features.dims[1]!;
		const cellCount = this.givesLooks ? this.#cellCount(prefix) : undefined;
		const looks = new Looks(onLooks);
		const capacity = prefix + promptIds.length + maxNewTokens + k + 1;
		const half = this.#cacheType === 'float16';
		const empty = (dims: number[]) =>
			half
				? new Tensor('float16', new Uint16Array(0), dims)
				: new Tensor('float32', new Float32Array(0), dims);
		let mode: CacheMode = config.makeCache ? config.cacheMode : 'cpu-slice';
		let cache: OrtTensor[] =
			mode === 'cpu-slice' ? PAST.map(() => empty([1, KV_HEADS, 0, HEAD_DIM])) : config.makeCache!(capacity);
		let draftPast: OrtTensor[] = DRAFT_PAST.map(() => empty([KV_HEADS, 0, HEAD_DIM]));
		let valid = 0;
		const stats: DraftStats = {
			k,
			targetCalls: 0,
			draftCalls: 0,
			keptPerCall: [],
			verifySeconds: 0,
			draftSeconds: 0,
			cacheMode: mode,
			tableOnGpu: config.tableOnGpu,
			outside: { propose: 0, verify: 0, choose: 0, onToken: 0 },
		};
		const outside = stats.outside!;
		const sameBuffer = (a: OrtTensor, b: OrtTensor) =>
			a === b || (a.location === 'gpu-buffer' && b.location === 'gpu-buffer' && a.gpuBuffer === b.gpuBuffer);
		const cut = (t: OrtTensor, rows: number): OrtTensor => {
			const [batch, heads, length, width] = t.dims as [number, number, number, number];
			if (length === rows) return t;
			const data = t.data as Uint16Array | Float32Array;
			const out = new (data.constructor as { new (n: number): Uint16Array | Float32Array })(
				heads * rows * width,
			);
			for (let h = 0; h < heads; h++)
				out.set(data.subarray(h * length * width, h * length * width + rows * width), h * rows * width);
			const made = new Tensor(t.type as 'float16' | 'float32', out as never, [batch, heads, rows, width]);
			free([t]);
			return made;
		};

		/** What the decoder gives besides the cache. */
		const all = [
			'logits',
			'aux_states',
			...(cellCount ? ['row_shares'] : []),
			...(this.#givesChoice ? ['row_choice'] : []),
		];
		/** The new rows into the cache, behind the first `valid`. `asked`: what is wanted besides. */
		const call = async (embeds: OrtTensor, ids: readonly number[], asked: readonly string[]) => {
			const total = valid + embeds.dims[1]! + ids.length;
			if (this.#ones.length < total) this.#ones = new BigInt64Array(total + 4096).fill(1n);
			const mask = new Tensor('int64', this.#ones.subarray(0, total), [1, total]);
			const idTensor = new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
			const feeds: Record<string, OrtTensor> = {
				inputs_embeds: embeds,
				input_ids: idTensor,
				attention_mask: mask,
				table_t: config.table,
			};
			if (cellCount) feeds.cell_count = cellCount;
			for (let i = 0; i < PAST.length; i++) feeds[PAST[i]!] = cache[i]!;
			let outputs: Record<string, OrtTensor>;
			try {
				if (mode === 'in-place') {
					const fetches: Record<string, OrtTensor | null> = {};
					for (const name of asked) fetches[name] = null;
					for (let i = 0; i < PRESENT.length; i++) fetches[PRESENT[i]!] = cache[i]!;
					try {
						outputs = (await decoder.run(feeds, fetches, this.#runOptions)) as Record<string, OrtTensor>;
					} catch (e) {
						// ra-atr: the graph with more outputs is given up first (reader.worker.ts `warm`): another run of a
						// session whose run failed inside the graph never came back.
						if (cellCount) throw e;
						// The runtime refused a pre-allocated present bound to the past: let it allocate the present.
						mode = config.cacheMode = 'gpu-copy';
						config.cacheNote ??= `present bound to the past refused: ${String(e).slice(0, 160)}`;
						outputs = (await decoder.run(feeds, this.#runOptions)) as Record<string, OrtTensor>;
					}
				} else outputs = (await decoder.run(feeds, this.#runOptions)) as Record<string, OrtTensor>;
			} finally {
				dispose([idTensor]);
			}
			const present = PRESENT.map((name) => outputs[name]!);
			if (mode === 'cpu-slice') {
				free(cache);
				cache = present;
			} else {
				for (let i = 0; i < PRESENT.length; i++) {
					if (sameBuffer(present[i]!, cache[i]!)) continue;
					if (mode === 'in-place') {
						mode = config.cacheMode = 'gpu-copy';
						config.cacheNote ??= 'the runtime returned the present in buffers of its own';
					}
					dispose([cache[i]]);
					cache[i] = present[i]!;
				}
			}
			return outputs;
		};

		const verify = async (embeds: OrtTensor, ids: readonly number[]) => {
			const runStarted = performance.now();
			const outputs = await call(embeds, ids, all);
			const seconds = (performance.now() - runStarted) / 1000;
			stats.targetCalls++;
			return {
				scores: await this.#scoresOf(outputs, warmup),
				aux: outputs.aux_states!,
				/** A row's is where the model looked for the token that the row's logits choose. */
				shares: outputs.row_shares,
				seconds,
			};
		};

		/**
		 * ra-atr: the page and the prompt, most of all that the decoder ever reads. A slow card takes some of the page's rows
		 * at a time, so that the screen has its turn in between. The decoder wants a token with them, and with all pieces but
		 * the last it stands for nothing: the next piece begins where its row lies, in the cache and among the draft's states.
		 */
		const takeIn = async (): ReturnType<typeof verify> => {
			const { device } = config;
			const isOnCard = mode === 'in-place' && features.location === 'gpu-buffer';
			const took = 1000 * secondsToTakeIn(visionSeconds, 4 * (prefix - 1));
			const pieces = Math.min(Math.floor(prefix / FEWEST), Math.ceil(took / SHARE));
			if (pieces <= 1 || !isOnCard || !device) return verify(features, promptIds);
			const page = new OnCard(Tensor, device);
			const steps = new Steps(device.queue, cancelled);
			try {
				const some = page.cut(features, pieces);
				const last = some.pop()!;
				const states: OrtTensor[] = [];
				for (const rows of some) {
					const { aux_states } = await call(rows, promptIds.slice(0, 1), ['aux_states']);
					states.push(page.hold(aux_states!));
					valid += rows.dims[1]!;
					await steps.wait();
				}
				const answer = await verify(last, promptIds);
				return { ...answer, aux: page.give(page.join([...states, page.hold(answer.aux)], 1)) };
			} finally {
				page.clear();
			}
		};

		const propose = async (aux: OrtTensor, n: number, anchor: number): Promise<number[]> => {
			const ids = new Tensor(
				'int64',
				BigInt64Array.from([anchor, ...Array<number>(k).fill(MASK_TOKEN)], BigInt),
				[k + 1],
			);
			const ctxLen = new Tensor('int64', BigInt64Array.from([BigInt(n)]), [1]);
			const feeds: Record<string, OrtTensor> = {
				ctx_states_all: aux,
				ctx_len: ctxLen,
				input_ids: ids,
				table_t: config.table,
			};
			for (let i = 0; i < DRAFT_PAST.length; i++) feeds[DRAFT_PAST[i]!] = draftPast[i]!;
			const runStarted = performance.now();
			let outputs: Record<string, OrtTensor>;
			try {
				outputs = (await draftSession.run(feeds, this.#runOptions)) as Record<string, OrtTensor>;
			} finally {
				dispose([ids, ctxLen]);
			}
			stats.draftSeconds += (performance.now() - runStarted) / 1000;
			stats.draftCalls++;
			dispose(draftPast);
			draftPast = DRAFT_PRESENT.map((name) => outputs[name]!);
			const candidates = outputs.candidate_ids!;
			const scores = outputs.scores!;
			const tokens = walk(candidates.data as BigInt64Array, scores.data as Float32Array, k);
			dispose([candidates, scores]);
			return tokens;
		};

		let stopped = false;
		let firstStepSeconds = 0;
		let aux: OrtTensor | undefined;
		let others: readonly Others[] | undefined;
		/** ra-atr: what the decoder writes after each of `ids`, were they in the answer from `at` on (others.ts). */
		const follow = async (at: number, ids: readonly number[]): Promise<Choice[]> => {
			valid = prefix + promptIds.length + at;
			const { row_choice: choice } = await call(EMPTY_EMBEDS(Tensor), ids, ['row_choice']);
			try {
				return ids.map((_, row) => new Highest(rowOf(choice!.data as Float32Array, choice!, row)).first);
			} finally {
				dispose([choice]);
			}
		};
		try {
			const first = await takeIn();
			valid = prefix + promptIds.length;
			aux = first.aux;
			let n = aux.dims[1]!;
			let anchor = await chooser.choose(first.scores.at(-1)).finally(() => first.scores.dispose());
			let done = chooser.keep(anchor);
			looks.add(first.shares, -1, [anchor]);
			firstStepSeconds = (performance.now() - started) / 1000;
			if (onToken) await onToken(anchor, chooser.ids, 0);
			if (!done && cancelled?.()) stopped = done = true;
			while (!done) {
				let t = performance.now();
				const draftBefore = stats.draftSeconds;
				const proposal = await propose(aux, n, anchor);
				dispose([aux]);
				aux = undefined;
				outside.propose += (performance.now() - t) / 1000 - (stats.draftSeconds - draftBefore);
				t = performance.now();
				const call = await verify(EMPTY_EMBEDS(Tensor), [anchor, ...proposal]);
				outside.verify += (performance.now() - t) / 1000 - call.seconds;
				stats.verifySeconds += call.seconds;
				aux = call.aux;
				t = performance.now();
				let tokenSeconds = 0;
				const result = await accept(
					chooser,
					proposal,
					(i) => call.scores.at(i),
					async (token) => {
						const t0 = performance.now();
						if (onToken) await onToken(token, chooser.ids, chooser.generated - 1);
						tokenSeconds += (performance.now() - t0) / 1000;
						if (cancelled?.()) {
							stopped = true;
							return true;
						}
						return false;
					},
				).finally(() => call.scores.dispose());
				outside.onToken += tokenSeconds;
				outside.choose += (performance.now() - t) / 1000 - tokenSeconds;
				done = result.done;
				// A row's look belongs to the token chosen from it; the rows after the last kept token are dropped.
				looks.add(call.shares, 0, result.kept);
				stats.keptPerCall.push(result.kept.length);
				// The anchor and the accepted drafts are in the cache now; the last choice is the next anchor.
				valid += result.kept.length;
				if (mode === 'cpu-slice') cache = cache.map((t) => cut(t, valid));
				n = result.kept.length;
				anchor = result.kept[result.kept.length - 1]!;
			}
			const pieces = piecesOf(this.tokenizer);
			if (pieces && !stopped && !warmup && mode === 'in-place' && this.#choiceHolds) {
				const written = { ids: chooser.ids.slice(promptIds.length), logProbs: chooser.logProbs, runnersUp: chooser.runnersUp };
				others = await new OtherWords(written, pieces).all(follow, cancelled);
			}
		} finally {
			dispose([aux]);
			free(cache);
			dispose(draftPast);
		}
		stats.cacheMode = mode;
		return {
			ids: chooser.ids,
			promptLength: promptIds.length,
			firstStepSeconds,
			decodeSeconds: (performance.now() - started) / 1000,
			runSeconds: stats.verifySeconds + stats.draftSeconds,
			stopped,
			isLost: chooser.isLost,
			draft: stats,
			logProbs: chooser.logProbs,
			looks: cellCount ? await looks.all() : undefined,
			others,
		};
	}

	async release(): Promise<void> {
		for (const session of Object.values(this.#sessions))
			if (session) await (session as InferenceSession).release();
	}
}
