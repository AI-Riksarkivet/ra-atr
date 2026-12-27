/**
 * The vision encoder in steps, on a stand-in of a graphics card whose buffers are in memory: that a page gives the same
 * into however many pieces it is cut and wherever the weights come from, and that the card is never given more than it
 * does in a short while. Its blocks are a small attention: what a token becomes depends on all tokens and on where
 * each of them stands.
 */
import { Tensor } from 'onnxruntime-common';
import type { InferenceSession } from 'onnxruntime-common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	EncoderInSteps,
	wholeEncoder,
	writeWidened,
	type EncoderGraphs,
	type Place,
	type Span,
} from './encoder';
import { FULL_PATCHES, visionWork } from './speed';

const BLOCKS = 5;
const WIDTH = 4;
type Feeds = Record<string, Tensor>;

class StandInBuffer {
	readonly bytes: ArrayBuffer;
	isDestroyed = false;
	constructor(size: number) {
		this.bytes = new ArrayBuffer(size);
	}
	get values(): Float32Array<ArrayBuffer> {
		if (this.isDestroyed) throw new Error('This buffer was destroyed');
		return new Float32Array(this.bytes);
	}
	destroy() {
		if (this.isDestroyed) throw new Error('It was destroyed before');
		this.isDestroyed = true;
	}
}

/** What the card is asked to do, in the order in which it does it. */
class StandInCard {
	readonly buffers: StandInBuffer[] = [];
	/** Milliseconds of work that it has been given and not done yet, by the clock of the test. */
	waiting = 0;
	/** The most that it was ever given at a time. */
	most = 0;
	/** How long it takes for a block with all tokens; a piece of them takes its part of that. */
	pace = 0;
	/** How long it takes to tell that it is done with something. */
	delay = 0;
	/** Bytes that were written to its buffers and that it has not taken over, and the most that there ever were. */
	onTheirWay = 0;
	mostOnTheirWay = 0;
	/** How many of them are on their way for work that it was given. */
	#sent = 0;
	/** Milliseconds of work that it has done. */
	#done = 0;
	/** The most bytes that its buffers ever held together. */
	mostHeld = 0;
	/** How often it was waited for. */
	waits = 0;

	get alive(): StandInBuffer[] {
		return this.buffers.filter(({ isDestroyed }) => !isDestroyed);
	}

	get held(): number {
		return this.alive.reduce((sum, { bytes }) => sum + bytes.byteLength, 0);
	}

	work(ms: number) {
		this.waiting += ms;
		this.most = Math.max(this.most, this.waiting);
	}

	readonly device = {
		createBuffer: ({ size, usage }: { size: number; usage: number }) => {
			if (usage !== 7) throw new Error('It is not for computing and for copies in both directions');
			const buffer = new StandInBuffer(size);
			this.buffers.push(buffer);
			this.mostHeld = Math.max(this.mostHeld, this.held);
			return buffer;
		},
		createCommandEncoder: () => {
			const copies: (() => void)[] = [];
			return {
				copyBufferToBuffer: (
					from: StandInBuffer,
					a: number,
					to: StandInBuffer,
					b: number,
					size: number,
				) =>
					copies.push(() =>
						to.values.set(from.values.subarray(a / 4, (a + size) / 4), b / 4),
					),
				finish: () => copies,
			};
		},
		queue: {
			submit: (all: (() => void)[][]) => {
				this.#sent = this.onTheirWay;
				all.flat().forEach((copy) => copy());
			},
			writeBuffer: (to: StandInBuffer, at: number, data: Float32Array | Uint8Array, start = 0, n?: number) => {
				const part = data.subarray(start, n === undefined ? undefined : start + n);
				this.onTheirWay += part.byteLength;
				this.mostOnTheirWay = Math.max(this.mostOnTheirWay, this.onTheirWay);
				new Uint8Array(to.bytes).set(
					new Uint8Array(part.buffer as ArrayBuffer, part.byteOffset, part.byteLength),
					at,
				);
			},
			/** Time passes only for those who wait for it. */
			onSubmittedWorkDone: () => {
				this.waits++;
				const until = this.#done + this.waiting;
				const taken = this.#sent;
				this.#sent = 0;
				return {
					// oxlint-disable-next-line unicorn/no-thenable -- a promise would not know that somebody waits for it
					then: (resolve: (nothing: undefined) => void) => {
						// It is done with what it had when it was asked, and has not begun what came since.
						const done = Math.max(0, until - this.#done);
						this.#done += done;
						this.waiting -= done;
						this.onTheirWay -= taken;
						clock += done + this.delay;
						resolve(undefined);
					},
				};
			},
		},
	};

	/** A tensor on it. */
	tensor(values: Float32Array, rows: number): Tensor {
		const buffer = this.device.createBuffer({ size: values.byteLength, usage: 7 });
		buffer.values.set(values);
		return Tensor.fromGpuBuffer(buffer as unknown as GPUBuffer, {
			dataType: 'float32',
			dims: [1, rows, values.length / rows],
			dispose: () => buffer.destroy(),
			download: async () => buffer.values.slice(),
		});
	}
}

let clock: number;
let card: StandInCard;
let sessions: { step: string; weights: Uint8Array | undefined; isReleased: boolean }[];

const valuesOf = (tensor: Tensor) => (tensor.gpuBuffer as unknown as StandInBuffer).values;

/** Each graph as a function of what it is given. */
const graphs: Record<string, (feeds: Feeds, weights?: Uint8Array) => Feeds> = {
	head({ pixel_values }, weights) {
		const [rows, cols] = pixel_values!.dims as [number, number];
		const of = pixel_values!.data as Float32Array;
		const tokens = rows * cols + 10;
		const values = Float32Array.from({ length: tokens * WIDTH }, (_, i) => of[i % of.length]! + weights![0]!);
		return { tokens: card.tensor(values, tokens) };
	},
	before({ tokens, first }) {
		const [w] = valuesOf(first!);
		const rows = tokens!.dims[1]!;
		card.work((card.pace * rows) / allTokens / 9);
		const made = (change: (value: number) => number) => card.tensor(valuesOf(tokens!).map(change), rows);
		return {
			query: made((x) => Math.fround(x * w!)),
			key: made((x) => Math.fround(x + w!)),
			value: made((x) => Math.fround(x - w!)),
		};
	},
	after({ tokens, query, key, value, second }) {
		const [a, b] = valuesOf(second!);
		const rows = tokens!.dims[1]!;
		card.work((8 * card.pace * rows) / allTokens / 9);
		const [k, v] = [valuesOf(key!), valuesOf(value!)];
		const sums = new Float32Array(WIDTH);
		// Where each of them stands counts.
		for (let i = 0; i < k.length; i++) sums[i % WIDTH]! += (k[i]! * v[i]! * (i >> 2)) / allTokens ** 2;
		const [x, q] = [valuesOf(tokens!), valuesOf(query!)];
		const made = x.map((value, i) => Math.fround(value * a! + q[i]! * sums[i % WIDTH]! * b!));
		return { made: card.tensor(made, rows) };
	},
	tail({ tokens, rows, cols }, weights) {
		const size = Number(rows!.data[0]) * Number(cols!.data[0]);
		const made = valuesOf(tokens!).map((x) => x + weights![0]! + 1 / size);
		return { image_features: card.tensor(made, tokens!.dims[1]!) };
	},
};
/** So many tokens has the page that goes through. */
let allTokens: number;
/** On the card, for all weights. */
const hasRoom = async () => true;

/** The model's one file: a number for each weight. */
const FILE = Float32Array.from({ length: 2 + BLOCKS * 3 }, (_, i) => 1 + i / 16);
let reads: Span[];
/** The file is not there any more. */
let isGone: boolean;
let place: Place;
const span = (from: number, count: number): Span => ['weights', 4 * from, 4 * count];
const given: EncoderGraphs = {
	...(Object.fromEntries(
		Object.keys(graphs).map((step) => [step, new TextEncoder().encode(step)]),
	) as Record<'head' | 'before' | 'after' | 'tail', Uint8Array>),
	weights: {
		computes: 'float32',
		head: [span(0, 1), span(1, 1)],
		tail: [span(1, 1)],
		inputs: [
			{ of: 'before', name: 'first', dims: [1], stored: 'float32' },
			{ of: 'after', name: 'second', dims: [2], stored: 'float32' },
		],
		blocks: Array.from({ length: BLOCKS }, (_, i) => [span(2 + 3 * i, 1), span(3 + 3 * i, 2)]),
	},
};

beforeEach(() => {
	clock = 1e6;
	card = new StandInCard();
	sessions = [];
	reads = [];
	isGone = false;
	vi.spyOn(performance, 'now').mockImplementation(() => clock);
	vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4 });
	place = {
		Tensor,
		device: async () => card.device as unknown as GPUDevice,
		open: async (graph, weights) => {
			const step = new TextDecoder().decode(graph);
			const session = { step, weights, isReleased: false };
			sessions.push(session);
			return {
				inputNames: step === 'head' ? ['pixel_values', 'pos_wy'] : [],
				run: async (feeds: Feeds) => graphs[step]!(feeds, weights),
				release: async () => void (session.isReleased = true),
			} as unknown as InferenceSession;
		},
		read: async (one) => {
			reads.push(one);
			if (isGone) throw new Error('It is gone');
			const [, offset, length] = one;
			return new Uint8Array(FILE.buffer.slice(offset, offset + length));
		},
	};
	return () => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	};
});

/** A page of so many patches. */
function pageOf(rows: number, cols: number): Feeds {
	allTokens = rows * cols + 10;
	const pixels = Float32Array.from({ length: 768 }, (_, i) => Math.sin(i));
	return { pixel_values: { dims: [rows, cols, 768], data: pixels } as unknown as Tensor };
}

/** What comes out for a page, and into how many pieces its blocks were cut. */
async function through(encoder: EncoderInSteps, page: Feeds, how = {}) {
	const after = vi.spyOn(graphs, 'after');
	try {
		const { image_features } = await encoder.run(page, {}, how);
		return { values: valuesOf(image_features!).slice(), pieces: after.mock.calls.length };
	} finally {
		after.mockRestore();
	}
}

/** For a card that takes so many milliseconds for a block of a full page. */
const secondsAt = (ms: number) => (ms * BLOCKS) / 1000;

describe('a page', () => {
	it('gives the same in however many pieces it goes through', async () => {
		const page = pageOf(30, 40);
		const encoder = await EncoderInSteps.open(given, place);
		const whole = await through(encoder, page);
		expect(whole.pieces).toBe(BLOCKS);
		// The rest of the test says nothing if it gives nothing.
		expect(new Set(whole.values).size).toBeGreaterThan(500);
		card.pace = 400;
		await encoder.goBy({ seconds: secondsAt(400 / shareOf(1200)), holds: true, hasRoom });
		const parted = await through(encoder, page);
		expect(parted.pieces).toBe(7 * BLOCKS);
		expect(parted.values).toEqual(whole.values);
	});

	it('keeps the card for a short while at a time', async () => {
		const page = pageOf(30, 40);
		card.pace = 800;
		const encoder = await EncoderInSteps.open(given, place);
		await encoder.goBy({ seconds: secondsAt(800 / shareOf(1200)), holds: true, hasRoom });
		card.waits = 0;
		expect((await through(encoder, page)).pieces).toBe(14 * BLOCKS);
		expect(card.most).toBeLessThanOrEqual(60);
		// For the head, before the page is cut, and in each block for eight pieces, for the other six, and for each of the
		// longer second steps.
		expect(card.waits).toBe(2 + BLOCKS * (2 + 14));
	});

	it('has the next block there when one is done, but no more, where a block is short enough', async () => {
		const encoder = await EncoderInSteps.open(given, place);
		card.pace = 50;
		await through(encoder, pageOf(30, 40));
		expect(card.most).toBeCloseTo(2 * 50);
	});

	it('is cut anew when the card turns out to be slower or faster', async () => {
		const page = pageOf(30, 40);
		card.pace = 590;
		const encoder = await EncoderInSteps.open(given, place);
		// Nothing is known of the card: two blocks go as they are, and then it shows.
		expect((await through(encoder, page)).pieces).toBe(2 + 3 * 10);
		// From then on it is known.
		expect((await through(encoder, page)).pieces).toBe(5 * 10);
		card.pace = 60;
		const { pieces } = await through(encoder, page);
		expect(pieces).toBeLessThan(25);
	});

	it('is not cut anew for a small difference', async () => {
		const encoder = await EncoderInSteps.open(given, place);
		await encoder.goBy({ seconds: secondsAt(350 / shareOf(1200)), holds: true, hasRoom });
		// Seven would be right.
		card.pace = 400;
		expect((await through(encoder, pageOf(30, 40))).pieces).toBe(6 * BLOCKS);
	});

	it('is not cut finer and finer because each piece is waited for', async () => {
		const page = pageOf(30, 40);
		const encoder = await EncoderInSteps.open(given, place);
		await encoder.goBy({ seconds: secondsAt(40 / shareOf(1200)), holds: true, hasRoom });
		Object.assign(card, { pace: 40, delay: 100 });
		for (let i = 0; i < 4; i++)
			expect((await through(encoder, page)).pieces).toBeLessThanOrEqual(3 * BLOCKS);
	});

	it('that is small is not cut into fewer tokens than the runtime takes the same way', async () => {
		card.pace = 5000;
		const encoder = await EncoderInSteps.open(given, place);
		await encoder.goBy({ seconds: 1000, holds: true, hasRoom });
		// 130 tokens.
		expect((await through(encoder, pageOf(10, 12))).pieces).toBe(2 * BLOCKS);
		expect((await through(encoder, pageOf(10, 4))).pieces).toBe(BLOCKS);
	});

	it('is never cut on a card that gives something else for pieces', async () => {
		card.pace = 5000;
		const encoder = await EncoderInSteps.open(given, place);
		await encoder.goBy({ seconds: 1000, holds: false, hasRoom });
		expect((await through(encoder, pageOf(30, 40))).pieces).toBe(BLOCKS);
	});

	it('is told of as it goes through, and ends when nobody wants it any more', async () => {
		const page = pageOf(30, 40);
		const encoder = await EncoderInSteps.open(given, place);
		const told: number[] = [];
		await through(encoder, page, { told: (share: number) => told.push(share) });
		expect(told).toEqual([0.2, 0.4, 0.6, 0.8, 1]);

		const alive = card.alive.length;
		const ending = through(encoder, page, { cancelled: () => told.length > 7, told: () => told.push(0) });
		await expect(ending).rejects.toMatchObject({ name: 'AbortError' });
		expect(told).toHaveLength(8);
		// Nothing of it stays on the card, and the next one goes through as ever.
		expect(card.alive).toHaveLength(alive);
		expect((await through(encoder, page)).pieces).toBe(BLOCKS);
	});

	it('leaves nothing on the card but what it gives', async () => {
		card.pace = 500;
		const encoder = await EncoderInSteps.open(given, place);
		const before = card.alive.length;
		for (let i = 1; i < 4; i++) {
			await through(encoder, pageOf(30, 40));
			expect(card.alive).toHaveLength(before + i);
		}
	});

	it.each([1, 10])('takes no more of the card than one block needs, in %i pieces', async (pieces) => {
		card.pace = 59 * pieces;
		const encoder = await EncoderInSteps.open(given, place);
		await encoder.goBy({ seconds: secondsAt(card.pace / shareOf(1200)), holds: true, hasRoom });
		const page = pageOf(30, 40);
		const before = card.held;
		expect((await through(encoder, page)).pieces).toBe(pieces * BLOCKS);
		// The tokens, what each asks for, and the keys and the values, which in pieces are there twice when they are joined.
		const ofTokens = allTokens * WIDTH * 4;
		expect(card.mostHeld - before).toBeLessThanOrEqual((pieces > 1 ? 6 : 5) * ofTokens);
		if (pieces === 1) return;
		// What goes in, what comes out, and one place each for the keys and the values of all blocks.
		const whole = card.buffers.filter(({ bytes }) => bytes.byteLength === ofTokens);
		expect(whole).toHaveLength(4);
	});
});

describe('the weights', () => {
	const ofBlocks = (some = reads) => some.filter(([, offset]) => offset >= 8);

	it('of a slow card come from the file for every page', async () => {
		place.read = slowly(place.read, 10);
		const encoder = await EncoderInSteps.open(given, place);
		await encoder.goBy({ seconds: 10, holds: true, hasRoom });
		expect(ofBlocks()).toHaveLength(2);
		reads = [];
		const page = pageOf(30, 40);
		const first = await through(encoder, page);
		expect(ofBlocks()).toHaveLength(2 * BLOCKS);
		expect((await through(encoder, page)).values).toEqual(first.values);
		expect(ofBlocks()).toHaveLength(4 * BLOCKS);
	});

	it('of a fast card stay there, and give the same', async () => {
		place.read = slowly(place.read, 10);
		const page = pageOf(30, 40);
		const slow = await through(await EncoderInSteps.open(given, place), page);
		const encoder = await EncoderInSteps.open(given, place);
		await encoder.goBy({ seconds: 0.1, holds: true, hasRoom });
		reads = [];
		expect((await through(encoder, page)).values).toEqual(slow.values);
		expect(reads).toEqual([]);
	});

	it('of a fast card come from the file as well where it has no room for them', async () => {
		place.read = slowly(place.read, 10);
		const encoder = await EncoderInSteps.open(given, place);
		await encoder.goBy({ seconds: 0.1, holds: true, hasRoom: async () => false });
		reads = [];
		await through(encoder, pageOf(30, 40));
		expect(ofBlocks()).toHaveLength(2 * BLOCKS);
	});

	it('are not asked room for where they would not stay', async () => {
		const encoder = await EncoderInSteps.open(given, place);
		const asked = vi.fn(hasRoom);
		await encoder.goBy({ seconds: 10, holds: true, hasRoom: asked });
		expect(asked).not.toHaveBeenCalled();
	});

	it('of a fast card are not all on their way to it at once', async () => {
		place.read = slowly(place.read, 10);
		const encoder = await EncoderInSteps.open(given, place);
		const ofOne = card.mostOnTheirWay;
		await encoder.goBy({ seconds: 0.1, holds: true, hasRoom });
		// Those of the first block, with which it was tried, and of the second.
		expect(card.mostOnTheirWay).toBe(2 * ofOne);
		expect(card.onTheirWay).toBe(0);
	});

	it('stored in half precision give the same page', async () => {
		const page = pageOf(30, 40);
		const single = await through(await EncoderInSteps.open(given, place), page);
		const { weights } = given;
		const halves = Uint16Array.from(FILE, halfOf);
		const { read } = place;
		place.read = async (one) => {
			const [, offset, length] = one;
			if (!ofBlocks([one]).length) return read(one);
			return new Uint8Array(halves.buffer.slice(offset / 2, (offset + length) / 2));
		};
		const inputs = weights.inputs.map((input) => ({ ...input, stored: 'float16' as const }));
		const encoder = await EncoderInSteps.open({ ...given, weights: { ...weights, inputs } }, place);
		expect((await through(encoder, page)).values).toEqual(single.values);
	});

	it('of the first and the last step are given to them as one', async () => {
		await EncoderInSteps.open(given, place);
		const bytes = new Uint8Array(FILE.buffer);
		const ofStep = Object.fromEntries(sessions.map(({ step, weights }) => [step, weights]));
		expect(ofStep).toEqual({
			head: bytes.slice(0, 8),
			before: undefined,
			after: undefined,
			tail: bytes.slice(4, 8),
		});
	});

	it('that cannot be read are no fault where the page was given up first', async () => {
		const { read } = place;
		place.read = (one) => {
			// Those of the first block are there still, with which the page begins.
			isGone = reads.length >= 7;
			return read(one);
		};
		const encoder = await EncoderInSteps.open(given, place);
		let waits = 0;
		const ending = through(encoder, pageOf(30, 40), { cancelled: () => ++waits > 1 });
		await expect(ending).rejects.toMatchObject({ name: 'AbortError' });
	});

	it('are not fetched to try the card', async () => {
		const encoder = await EncoderInSteps.open(given, place);
		reads = [];
		await through(encoder, pageOf(4, 4), { isTrial: true });
		await encoder.secondsFor(pageOf(30, 40), {});
		await encoder.holdsInPieces(pageOf(30, 40), {});
		expect(reads).toEqual([]);
	});

	it('that cannot be read end the page, and are asked for again for the next one', async () => {
		const encoder = await EncoderInSteps.open(given, place);
		const page = pageOf(30, 40);
		isGone = true;
		await expect(through(encoder, page)).rejects.toThrow('gone');
		isGone = false;
		expect((await through(encoder, page)).pieces).toBe(BLOCKS);
	});

	it('stored in half precision come out as they are', () => {
		const half = Uint16Array.of(0x3c00, 0xc000, 0x3555, 0);
		const buffer = new StandInBuffer(16);
		// Not where a number of two bytes may begin.
		const bytes = new Uint8Array(9);
		bytes.set(new Uint8Array(half.buffer), 1);
		writeWidened(
			card.device as unknown as GPUDevice,
			buffer as unknown as GPUBuffer,
			bytes.subarray(1),
		);
		expect([...buffer.values]).toEqual([1, -2, 0.333251953125, 0]);
	});
});

describe('what is found out about a card', () => {
	it('is how long it takes for a page in one piece, whatever its first block had to wait for', async () => {
		card.pace = 400;
		const encoder = await EncoderInSteps.open(given, place);
		card.waiting = 5000;
		const after = vi.spyOn(graphs, 'after');
		const before = card.alive.length;
		expect(await encoder.secondsFor(pageOf(30, 40), {})).toBeCloseTo(secondsAt(400), 5);
		expect(after).toHaveBeenCalledTimes(BLOCKS);
		expect(card.alive).toHaveLength(before);
	});

	it('is not the time of one block for which the computer had something else to do', async () => {
		const encoder = await EncoderInSteps.open(given, place);
		card.pace = 40;
		const { after } = graphs;
		let block = 0;
		vi.spyOn(graphs, 'after').mockImplementation((feeds) => {
			if (++block === 3) card.work(5000);
			return after!(feeds);
		});
		expect(await encoder.secondsFor(pageOf(30, 40), {})).toBeCloseTo(secondsAt(40), 5);
	});

	it('is not how long the first page took, which is only to try it', async () => {
		const encoder = await EncoderInSteps.open(given, place);
		await encoder.goBy({ seconds: secondsAt(400 / shareOf(1200)), holds: true, hasRoom });
		card.pace = 1;
		await through(encoder, pageOf(10, 12), { isTrial: true });
		card.pace = 400;
		expect((await through(encoder, pageOf(30, 40))).pieces).toBe(7 * BLOCKS);
	});

	it.each([
		[0.001, true],
		[0.1, false],
	])('is that pieces come out right where they are off by %d: %s', async (off, isRight) => {
		const encoder = await EncoderInSteps.open(given, place);
		const { tail } = graphs;
		const pieces = [1 + off, 1];
		vi.spyOn(graphs, 'tail').mockImplementation((feeds, weights) => {
			const made = tail!(feeds, weights);
			const values = valuesOf(made.image_features!);
			const times = pieces.shift()!;
			values.set(values.map((value) => value * times));
			return made;
		});
		expect(await encoder.holdsInPieces(pageOf(30, 40), {})).toBe(isRight);
	});

	it('is whether pieces of a page come out as the page does', async () => {
		// However slow it is, these are three and one.
		card.pace = 400;
		const encoder = await EncoderInSteps.open(given, place);
		const { after } = graphs;
		const pieces = vi.spyOn(graphs, 'after');
		const before = card.alive.length;
		expect(await encoder.holdsInPieces(pageOf(30, 40), {})).toBe(true);
		expect(pieces).toHaveBeenCalledTimes((3 + 1) * BLOCKS);
		expect(card.alive).toHaveLength(before);
		// One that takes the tokens that it is given for all that there are.
		vi.spyOn(graphs, 'after').mockImplementation((feeds) =>
			after!({ ...feeds, key: feeds.query!, value: feeds.query! }),
		);
		expect(await encoder.holdsInPieces(pageOf(30, 40), {})).toBe(false);
		vi.spyOn(graphs, 'after').mockImplementation((feeds) => {
			const made = after!(feeds);
			valuesOf(made.made!)[7] = NaN;
			return made;
		});
		expect(await encoder.holdsInPieces(pageOf(30, 40), {})).toBe(false);
	});
});

it('what was opened is let go of when the rest cannot be', async () => {
	const { open } = place;
	place.open = (graph, weights) =>
		graph === given.after ? Promise.reject(new Error('refused')) : open(graph, weights);
	await expect(EncoderInSteps.open(given, place)).rejects.toThrow('refused');
	expect(sessions).toMatchObject([
		{ step: 'head', isReleased: true },
		{ step: 'before', isReleased: true },
	]);
});

it('nothing is left on the card when it is released', async () => {
	const encoder = await EncoderInSteps.open(given, place);
	await encoder.goBy({ seconds: 0, holds: true, hasRoom });
	await encoder.release();
	expect(card.buffers.every(({ isDestroyed }) => isDestroyed)).toBe(true);
	expect(sessions.every(({ isReleased }) => isReleased)).toBe(true);
});

describe('the published graph as it is', () => {
	it('takes the faster of two runs for its speed, each until the card is done', async () => {
		const took = [900, 300];
		const dispose = vi.fn();
		const session = {
			inputNames: ['pixel_values'],
			run: async () => ({
				image_features: { getData: async () => void (clock += took.shift()!), dispose },
			}),
		} as unknown as InferenceSession;
		const encoder = wholeEncoder(session);
		expect(encoder.inputNames).toEqual(['pixel_values']);
		expect(await encoder.secondsFor({}, {})).toBe(0.3);
		expect(dispose).toHaveBeenCalledTimes(2);
	});
});

/** A number from 1 to 2 in half precision, of which it needs no more digits. */
const halfOf = (value: number) => 0x3c00 + (value - 1) * 1024;

/** Of a full page's work, a page of so many patches. */
const shareOf = (patches: number) => visionWork(patches) / visionWork(FULL_PATCHES);

/** The same with so many milliseconds on the clock. */
const slowly =
	(read: Place['read'], ms: number): Place['read'] =>
	(span) => {
		clock += ms;
		return read(span);
	};
