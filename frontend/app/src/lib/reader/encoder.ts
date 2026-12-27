/**
 * ra-atr's own: what makes a page into what the decoder reads. It is the published graph as it is, or that graph in
 * steps, so that the computer stays usable while a slow graphics card takes a page in.
 *
 * As one graph the vision encoder is one piece of work, which the runtime hands to the card all at once: a minute of it
 * on the graphics that is built into a processor. Whatever else wants the card waits meanwhile, the screen first of all.
 * Its weights are held several times over, too, several gigabytes together. In steps it is four small graphs that give
 * the same numbers (tools/reader-encoder/cut.py), and:
 *
 * - The tokens go through a block in as many pieces as it takes for each to need SHARE milliseconds at the most, and the
 *   next piece is handed over when the one before it is done. Between them the screen has its turn, a reading can be
 *   stopped, and how far it is can be told.
 * - A block's weights are inputs of the two graphs that serve all blocks. They come from the kept file for every page,
 *   each block's into the place of the former one's, or they stay on a card that is fast and has room for them (`goBy`).
 */
import type { InferenceSession, Tensor as OrtTensor, TensorConstructor } from 'onnxruntime-common';
import { widen } from './half';
import type { FloatType } from './selfcheck';
import { FULL_PATCHES, estimateFull, visionWork } from './speed';
import { settled } from './waiting';
import { valuesOf } from './weights';

type Feeds = Record<string, OrtTensor>;
type RunOptions = InferenceSession.RunOptions;

export interface EncodeOptions {
	/** Told how much of the page is done, from 0 to 1. */
	told?: ((share: number) => void) | undefined;
	/** Asked between the steps; true ends the page with an AbortError. */
	cancelled?: (() => boolean) | undefined;
	/** Only to have everything run once: what comes out may be anything of the right size. */
	isTrial?: boolean | undefined;
}

export interface Encoder {
	readonly inputNames: readonly string[];
	run(feeds: Feeds, options: RunOptions, how?: EncodeOptions): Promise<InferenceSession.ReturnType>;
	/** How many seconds it takes for a page when nothing has to be compiled for it. */
	secondsFor(feeds: Feeds, options: RunOptions): Promise<number>;
	release(): Promise<void>;
}

/** The published graph as it is: nothing is told of it, and it runs to its end. */
export const wholeEncoder = (session: InferenceSession): Encoder => ({
	inputNames: session.inputNames,
	run: (feeds, options) => session.run(feeds, options),
	async secondsFor(feeds, options) {
		const time = async () => {
			const started = performance.now();
			const { image_features: features } = await session.run(feeds, options);
			// Read back, so that the card is done with it.
			await features!.getData();
			features!.dispose();
			return (performance.now() - started) / 1000;
		};
		// The first may still compile something for this size.
		return Math.min(await time(), await time());
	},
	release: () => session.release(),
});

/** Some of a model's bytes: in which of its files, from where on, how many. */
export type Span = readonly [file: string, offset: number, length: number];

/** A block has two: up to its attention, and from there on. */
type Half = 'before' | 'after';
type Step = 'head' | Half | 'tail';

/** Where the weights lie that the steps take: `weights.json` of the tool. */
export interface EncoderWeights {
	computes: FloatType;
	/** Of the first and the last graph, one after the other. */
	head: readonly Span[];
	tail: readonly Span[];
	/** The inputs of the two graphs between them that are weights, and of each block where these are. */
	inputs: readonly { of: Half; name: string; dims: readonly number[]; stored: FloatType }[];
	blocks: readonly (readonly Span[])[];
}

export interface EncoderGraphs extends Record<Step, Uint8Array> {
	weights: EncoderWeights;
}

/** What the steps run on, and where the weights come from. */
export interface Place {
	Tensor: TensorConstructor;
	/** The runtime's own device, which there is as soon as it has a session. */
	device(): Promise<GPUDevice>;
	/** A session of a graph, over `weights` if it asks for some; its outputs stay on the card. */
	open(graph: Uint8Array, weights?: Uint8Array<ArrayBuffer>): Promise<InferenceSession>;
	read(span: Span): Promise<Uint8Array<ArrayBuffer>>;
}

/** For so many milliseconds at the most the card is taken in one go. */
const SHARE = 60;
/** The pieces are cut anew where so many times more or fewer of them would be right. */
const OFF = 1.5;
/**
 * Into no more than so many times the pieces that the card's trial spoke for. Steps may take longer because something
 * else is at work on the card, or because the browser is late to tell: smaller ones would only be waited for more often.
 */
const MOST = 3;
/** The fewest tokens of a piece: the runtime computes the attention of fewer than 32 in another way. */
const FEWEST = 64;
/** So many pieces go up to their attention in the time in which one goes on from there. */
const TOGETHER = 8;
/** All weights stay on the card where fetching them would add more than this part of a page's time. */
const WORTH = 0.15;
/** How far the same page may come out apart, by the way it is computed: rounding is far below it, a fault far above. */
const ALIKE = 0.02;
const BYTES = { float16: 2, float32: 4 } as const;

/** What is found out about a card. */
interface Known {
	seconds: number;
	holds: boolean;
	hasRoom: () => Promise<boolean>;
}

/** A block's weights on the card, as inputs. */
type BlockWeights = Record<Half, Feeds>;

/** A page's way through the blocks. */
interface Way extends Pick<EncodeOptions, 'told' | 'cancelled'> {
	weightsOf: (block: number) => Promise<BlockWeights>;
	/** Into how many pieces it is cut; unset: as the card needs it. */
	pieces?: number;
}

export class EncoderInSteps implements Encoder {
	readonly #Tensor: TensorConstructor;
	readonly #device: GPUDevice;
	readonly #weights: EncoderWeights;
	readonly #sessions: Record<Step, InferenceSession>;
	/** Let go of once all weights are on the card: it may hold the files. */
	#source: Place['read'] | undefined;
	/** Of every block once they stay; else one place for all of them in turn. */
	readonly #blocks: BlockWeights[] = [];
	readonly #buffers: GPUBuffer[] = [];
	/** Seconds that it took to bring the weights of a block onto the card. */
	#fetching = 0;
	/** Seconds that the card takes for a full page, as far as is known: it decides on the pieces to begin with. */
	#pace = 0;
	/** The same as its trial told it. */
	#tried = Infinity;
	#mayCut = true;

	private constructor(
		{ Tensor, read }: Place,
		device: GPUDevice,
		weights: EncoderWeights,
		sessions: Record<Step, InferenceSession>,
	) {
		this.#Tensor = Tensor;
		this.#source = read;
		this.#device = device;
		this.#weights = weights;
		this.#sessions = sessions;
	}

	/** With the weights of the first block, which will do to try it. */
	static async open({ weights, ...graphs }: EncoderGraphs, place: Place): Promise<EncoderInSteps> {
		const opened: InferenceSession[] = [];
		const open = async (step: Step, spans?: readonly Span[]) => {
			const data = spans && joined(await Promise.all(spans.map(place.read)));
			const session = await place.open(graphs[step], data);
			opened.push(session);
			return session;
		};
		try {
			// One after the other: the runtime makes one session at a time.
			const sessions = {
				head: await open('head', weights.head),
				before: await open('before'),
				after: await open('after'),
				tail: await open('tail', weights.tail),
			};
			const encoder = new EncoderInSteps(place, await place.device(), weights, sessions);
			const started = performance.now();
			await encoder.#fetch(0);
			encoder.#fetching = (performance.now() - started) / 1000;
			return encoder;
		} catch (e) {
			for (const session of opened) await session.release();
			throw e;
		}
	}

	get inputNames(): readonly string[] {
		return this.#sessions.head.inputNames;
	}

	/**
	 * Told before the first page what is known of the card: how many seconds it takes for a full page, and whether a
	 * page comes out of it in pieces as it does in one. `hasRoom` is asked only where all weights would better stay on it.
	 */
	async goBy({ seconds, holds, hasRoom }: Known): Promise<void> {
		this.#pace = seconds;
		this.#tried = seconds;
		this.#mayCut = holds;
		const { blocks } = this.#weights;
		if (blocks.length * this.#fetching <= WORTH * seconds || !(await hasRoom())) return;
		for (let block = 1; block < blocks.length; block++) {
			await this.#fetch(block);
			// Not those of all blocks are on their way at once.
			await settled(this.#device.queue);
		}
		this.#source = undefined;
	}

	/** Whether the card gives the same for a page in pieces as in one. */
	async holdsInPieces(feeds: Feeds, options: RunOptions): Promise<boolean> {
		const valuesOf = async (pieces: number) => {
			const { made } = await this.#encode(feeds, options, { weightsOf: this.#anyOf, pieces });
			const features = made.image_features!;
			const values = (await features.getData()) as Float32Array;
			features.dispose();
			return values;
		};
		return isAlike(await valuesOf(3), await valuesOf(1));
	}

	async secondsFor(feeds: Feeds, options: RunOptions): Promise<number> {
		const way = { weightsOf: this.#anyOf, pieces: 1 };
		const { made, seconds } = await this.#encode(feeds, options, way);
		made.image_features!.dispose();
		return seconds;
	}

	async run(
		feeds: Feeds,
		options: RunOptions,
		{ isTrial, ...how }: EncodeOptions = {},
	): Promise<InferenceSession.ReturnType> {
		const stay = !this.#source;
		const weightsOf = isTrial
			? this.#anyOf
			: stay
				? async (block: number) => this.#blocks[block]!
				: this.#inTurn();
		const { made, seconds, patches } = await this.#encode(feeds, options, { ...how, weightsOf });
		if (!isTrial) this.#pace = estimateFull(seconds, patches);
		return made;
	}

	async release(): Promise<void> {
		for (const session of Object.values(this.#sessions)) await session.release();
		for (const buffer of this.#buffers) buffer.destroy();
	}

	async #encode(
		feeds: Feeds,
		options: RunOptions,
		{ weightsOf, told, cancelled, pieces: wished }: Way,
	): Promise<{ made: InferenceSession.ReturnType; seconds: number; patches: number }> {
		const { head, tail } = this.#sessions;
		const { length: blocks } = this.#weights.blocks;
		const [rows, cols] = feeds.pixel_values!.dims as [number, number];
		const patches = rows * cols;
		const page = new OnCard(this.#Tensor, this.#device, this.#weights.computes);
		const steps = new Steps(this.#device.queue, cancelled);
		try {
			let some = [page.hold((await head.run(feeds, options)).tokens!)];
			await steps.wait({ isAhead: true });
			/** Milliseconds for a block of this page, on a card that takes so many seconds for a full one. */
			const blockAt = (seconds: number) =>
				(1000 * seconds * visionWork(patches)) / visionWork(FULL_PATCHES) / blocks;
			/** Pieces for a block that takes the card so many milliseconds. */
			const needed = (took: number) => Math.max(1, Math.ceil(took / SHARE));
			const smallest = Math.floor(some[0]!.dims[1]! / FEWEST);
			const most = this.#mayCut ? Math.max(1, Math.min(smallest, MOST * needed(blockAt(this.#tried)))) : 1;
			const piecesFor = (took: number) => Math.min(most, needed(took));
			let pieces = wished ?? piecesFor(blockAt(this.#pace));
			const times: number[] = [];
			for (let block = 0; block < blocks; block++) {
				const weights = await weightsOf(block);
				if (some.length !== pieces) {
					// The time of a block that is still ahead is not this one's.
					await steps.wait();
					some = page.cut(page.join(some), pieces);
				}
				const began = performance.now();
				some = await this.#through(some, weights, options, page, steps);
				told?.((block + 1) / blocks);
				// The first one still has the head in front of it, and may have something to compile.
				if (block === 0) continue;
				const took = performance.now() - began;
				times.push(took);
				const now = piecesFor(took);
				if (!wished && Math.max(now / pieces, pieces / now) > OFF) pieces = now;
			}
			const size = (n: number) => new this.#Tensor('int64', BigInt64Array.of(BigInt(n)), [1]);
			const tokens = page.join(some);
			const made = await tail.run({ tokens, rows: size(rows), cols: size(cols) }, options);
			return { made, seconds: (blocks * medianOf(times)) / 1000, patches };
		} finally {
			page.clear();
		}
	}

	/** The tokens, a piece after the other, through one block. */
	async #through(
		some: readonly OrtTensor[],
		weights: BlockWeights,
		options: RunOptions,
		page: OnCard,
		steps: Steps,
	): Promise<OrtTensor[]> {
		const { before, after } = this.#sessions;
		// Where a whole block is short enough, the next one is there when it is done: the card is never idle then.
		const isAhead = some.length === 1;
		const looks: InferenceSession.ReturnType[] = [];
		for (const [i, tokens] of some.entries()) {
			const look = await before.run({ tokens, ...weights.before }, options);
			looks.push(look);
			for (const each of Object.values(look)) page.hold(each);
			if (!isAhead && ((i + 1) % TOGETHER === 0 || i + 1 === some.length)) await steps.wait();
		}
		const key = page.join(looks.map((look) => look.key!));
		const value = page.join(looks.map((look) => look.value!));
		const made: OrtTensor[] = [];
		for (const [i, tokens] of some.entries()) {
			const query = looks[i]!.query!;
			const out = await after.run({ tokens, query, key, value, ...weights.after }, options);
			made.push(page.hold(out.made!));
			page.drop(tokens, query);
			await steps.wait({ isAhead });
		}
		page.drop(key, value);
		return made;
	}

	/** One block's weights in the place of all: nothing has to be fetched to try the card. */
	readonly #anyOf = async (): Promise<BlockWeights> => this.#blocks[0]!;

	/** The weights of one block after the other in the one place that there is; the next ones are read meanwhile. */
	#inTurn(): (block: number) => Promise<BlockWeights> {
		const place = this.#blocks[0]!;
		const read = (block: number) => {
			const bytes = this.#read(block);
			// Whoever asks for it hears of what went wrong; when the page is given up first, nobody asks.
			bytes.catch(() => {});
			return bytes;
		};
		let next = read(0);
		return async (block) => {
			const bytes = await next;
			if (block + 1 < this.#weights.blocks.length) next = read(block + 1);
			// What the card was given to do before is done with the former ones still.
			this.#write(bytes, place);
			return place;
		};
	}

	/** The weights of a block onto the card, to stay there. */
	async #fetch(block: number): Promise<void> {
		const { inputs, computes } = this.#weights;
		const bytes = await this.#read(block);
		const place: BlockWeights = { before: {}, after: {} };
		for (const { of, name, dims } of inputs) {
			const size = dims.reduce((a, b) => a * b, BYTES[computes]);
			const buffer = this.#device.createBuffer({ size, usage: usage() });
			this.#buffers.push(buffer);
			place[of][name] = this.#Tensor.fromGpuBuffer(buffer, { dataType: computes, dims });
		}
		this.#write(bytes, place);
		this.#blocks[block] = place;
	}

	/** A block's weights as they are stored, in the order of `inputs`. */
	#read(block: number): Promise<Uint8Array<ArrayBuffer>[]> {
		return Promise.all(this.#weights.blocks[block]!.map(this.#source!));
	}

	#write(stored: readonly Uint8Array<ArrayBuffer>[], place: BlockWeights): void {
		const { inputs, computes } = this.#weights;
		for (const [i, { of, name, stored: type }] of inputs.entries()) {
			const buffer = place[of][name]!.gpuBuffer as GPUBuffer;
			if (type === computes) this.#device.queue.writeBuffer(buffer, 0, stored[i]!);
			else writeWidened(this.#device, buffer, stored[i]!);
		}
	}
}

/** Values that are widened at a time. */
const SLICE = 2 ** 21;
let slice: Float32Array<ArrayBuffer> | undefined;

/** Half-precision values into a buffer for single precision, some at a time: they are not all in memory once more. */
export function writeWidened(device: GPUDevice, buffer: GPUBuffer, bytes: Uint8Array): void {
	const half = valuesOf(bytes);
	const wide = (slice ??= new Float32Array(SLICE));
	for (let start = 0; start < half.length; start += SLICE) {
		const part = half.subarray(start, start + SLICE);
		widen(part, wide);
		// It has copied the values when it returns.
		device.queue.writeBuffer(buffer, 4 * start, wide, 0, part.length);
	}
}

/** Asked when it is needed: these names are only there where WebGPU is. */
const usage = () => GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;

/** Hands the card one step after the other. */
class Steps {
	#last: Promise<unknown> = Promise.resolve();
	readonly #queue: GPUQueue;
	readonly #cancelled: EncodeOptions['cancelled'];

	constructor(queue: GPUQueue, cancelled: EncodeOptions['cancelled']) {
		this.#queue = queue;
		this.#cancelled = cancelled;
	}

	/** Until the card has done what it was given; with `isAhead`, all of it but the last step. */
	async wait({ isAhead = false } = {}): Promise<void> {
		const now = this.#queue.onSubmittedWorkDone();
		await (isAhead ? this.#last : now);
		this.#last = now;
		if (this.#cancelled?.()) throw new DOMException('The request was cancelled.', 'AbortError');
	}
}

/** The tensors of one page on the card, a row for each token: cut and put together there, and let go of. */
class OnCard {
	readonly #held = new Set<OrtTensor>();
	/** Buffers of what was put together and let go of, by their size: the next block needs the same. */
	readonly #free = new Map<number, GPUBuffer[]>();
	readonly #Tensor: TensorConstructor;
	readonly #device: GPUDevice;
	readonly #type: FloatType;

	constructor(Tensor: TensorConstructor, device: GPUDevice, type: FloatType) {
		this.#Tensor = Tensor;
		this.#device = device;
		this.#type = type;
	}

	hold(tensor: OrtTensor): OrtTensor {
		this.#held.add(tensor);
		return tensor;
	}

	drop(...tensors: readonly OrtTensor[]): void {
		for (const tensor of tensors) if (this.#held.delete(tensor)) tensor.dispose();
	}

	/** One tensor in place of several. */
	join(some: readonly OrtTensor[]): OrtTensor {
		if (some.length === 1) return some[0]!;
		const rows = some.reduce((sum, { dims }) => sum + dims[1]!, 0);
		const whole = this.#make(rows, some[0]!.dims[2]!, { isNeededAgain: true });
		this.#copy(some, whole, 'into');
		this.drop(...some);
		return whole;
	}

	/** So many tensors of about the same size in place of one. */
	cut(whole: OrtTensor, pieces: number): OrtTensor[] {
		if (pieces === 1) return [whole];
		const [, rows, width] = whole.dims as [number, number, number];
		const at = Array.from({ length: pieces + 1 }, (_, i) => Math.round((i * rows) / pieces));
		const some = at.slice(1).map((end, i) => this.#make(end - at[i]!, width));
		this.#copy(some, whole, 'from');
		this.drop(whole);
		return some;
	}

	/** Let go of everything. */
	clear(): void {
		this.drop(...this.#held);
		for (const buffers of this.#free.values()) for (const buffer of buffers) buffer.destroy();
	}

	#make(rows: number, width: number, { isNeededAgain = false } = {}): OrtTensor {
		const size = rows * width * BYTES[this.#type];
		const free = this.#free.get(size) ?? [];
		this.#free.set(size, free);
		const buffer = free.pop() ?? this.#device.createBuffer({ size, usage: usage() });
		return this.hold(
			this.#Tensor.fromGpuBuffer(buffer, {
				dataType: this.#type,
				dims: [1, rows, width],
				dispose: () => void (isNeededAgain ? free.push(buffer) : buffer.destroy()),
			}),
		);
	}

	/** The rows of each part into the whole, or from it, one part's after the other's. */
	#copy(parts: readonly OrtTensor[], whole: OrtTensor, way: 'into' | 'from'): void {
		const commands = this.#device.createCommandEncoder();
		const all = whole.gpuBuffer as GPUBuffer;
		let at = 0;
		for (const part of parts) {
			const size = part.dims[1]! * part.dims[2]! * BYTES[this.#type];
			const some = part.gpuBuffer as GPUBuffer;
			if (way === 'into') commands.copyBufferToBuffer(some, 0, all, at, size);
			else commands.copyBufferToBuffer(all, at, some, 0, size);
			at += size;
		}
		this.#device.queue.submit([commands.finish()]);
	}
}

const medianOf = (times: readonly number[]): number =>
	times.toSorted((a, b) => a - b)[times.length >> 1] ?? 0;

/** Whether `some` is what `right` is but for roundings; never where one of the values is none. */
function isAlike(some: Float32Array, right: Float32Array): boolean {
	let apart = 0;
	let all = 0;
	for (let i = 0; i < right.length; i++) {
		apart += (some[i]! - right[i]!) ** 2;
		all += right[i]! ** 2;
	}
	return some.length === right.length && apart <= ALIKE ** 2 * all;
}

function joined(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
	const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
	let at = 0;
	for (const part of parts) {
		all.set(part, at);
		at += part.length;
	}
	return all;
}
