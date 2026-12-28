/**
 * ra-atr's own: work for the graphics card in steps, and a page's tensors that are cut and put together on it.
 *
 * Whatever is given to the card at once keeps the screen waiting until it is done. So on a slow card the encoder takes a
 * page in a piece after the other, and the next one is handed over when the one before it is done.
 */
import type { Tensor as OrtTensor, TensorConstructor } from 'onnxruntime-common';
import type { FloatType } from './selfcheck';

/** Bytes of a value. */
export const BYTES = { float16: 2, float32: 4 } as const;
/** For so many milliseconds at the most the card is taken in one go. */
export const SHARE = 60;
/** The fewest tokens of a piece: the runtime computes the attention of fewer than 32 in another way. */
export const FEWEST = 64;

/** Asked when it is needed: these names are only there where WebGPU is. */
export const usage = () => GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;

/** Hands the card one step after the other. */
export class Steps {
	#last: Promise<unknown> = Promise.resolve();
	readonly #queue: GPUQueue;
	readonly #cancelled: (() => boolean) | undefined;

	/** `cancelled` is asked between the steps; true ends them with an AbortError. */
	constructor(queue: GPUQueue, cancelled: (() => boolean) | undefined) {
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

const bytesOfRow = ({ dims, type }: OrtTensor) => dims[2]! * BYTES[type as FloatType];

/** The tensors of one page on the card, a row for each token: cut and put together there, and let go of. */
export class OnCard {
	readonly #held = new Set<OrtTensor>();
	/** Buffers of what was put together and let go of, by their size: the next block needs the same. */
	readonly #free = new Map<number, GPUBuffer[]>();
	readonly #Tensor: TensorConstructor;
	readonly #device: GPUDevice;

	constructor(Tensor: TensorConstructor, device: GPUDevice) {
		this.#Tensor = Tensor;
		this.#device = device;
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
		const whole = this.#make(rows, some[0]!, { isNeededAgain: true });
		this.#copy(some, whole, 'into');
		this.drop(...some);
		return whole;
	}

	/** So many tensors of about the same size in place of one. */
	cut(whole: OrtTensor, pieces: number): OrtTensor[] {
		if (pieces === 1) return [whole];
		const rows = whole.dims[1]!;
		const at = Array.from({ length: pieces + 1 }, (_, i) => Math.round((i * rows) / pieces));
		const some = at.slice(1).map((end, i) => this.#make(end - at[i]!, whole));
		this.#copy(some, whole, 'from');
		this.drop(whole);
		return some;
	}

	/** Let go of everything. */
	clear(): void {
		this.drop(...this.#held);
		for (const buffers of this.#free.values()) for (const buffer of buffers) buffer.destroy();
	}

	/** Room for so many rows like those of `like`. */
	#make(rows: number, like: OrtTensor, { isNeededAgain = false } = {}): OrtTensor {
		const size = rows * bytesOfRow(like);
		const free = this.#free.get(size) ?? [];
		this.#free.set(size, free);
		const buffer = free.pop() ?? this.#device.createBuffer({ size, usage: usage() });
		return this.hold(
			this.#Tensor.fromGpuBuffer(buffer, {
				dataType: like.type as FloatType,
				dims: [1, rows, like.dims[2]!],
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
			const size = part.dims[1]! * bytesOfRow(part);
			const some = part.gpuBuffer as GPUBuffer;
			if (way === 'into') commands.copyBufferToBuffer(some, 0, all, at, size);
			else commands.copyBufferToBuffer(all, at, some, 0, size);
			at += size;
		}
		this.#device.queue.submit([commands.finish()]);
	}
}
