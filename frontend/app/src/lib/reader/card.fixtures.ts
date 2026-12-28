/** A stand-in of a graphics card for tests: its buffers are in memory, and it takes as long as a test wants. */
import { Tensor } from 'onnxruntime-common';

export class StandInBuffer {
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
export class StandInCard {
	/** The time, which passes only while somebody waits for the card. */
	clock = 1e6;
	readonly buffers: StandInBuffer[] = [];
	/** Milliseconds of work that it has been given and not done yet, by its clock. */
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
						this.clock += done + this.delay;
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

/** What a tensor on the card holds. */
export const valuesOf = (tensor: Tensor): Float32Array<ArrayBuffer> =>
	(tensor.gpuBuffer as unknown as StandInBuffer).values;
