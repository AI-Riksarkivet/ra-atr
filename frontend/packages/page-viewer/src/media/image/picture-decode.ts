import { answerTo } from './picture-decode.job.ts';

/** A picture's bytes and how to decode them, sent to be decoded. */
export interface PictureJob {
	bytes: Blob;
	options: ImageBitmapOptions;
}

/** What the decoding worker answers: the job's number and its bitmap, or why there is none. */
export interface PictureAnswer {
	id: number;
	bitmap: ImageBitmap | null;
	error: string | null;
}

/** A job ended without a bitmap through no fault of its bytes: overtaken before its turn, or the decoder closed. */
export class DecodeDropped extends Error {}

interface Queued {
	job: PictureJob;
	/** Whether the job is still wanted: asked when its turn comes. */
	wanted: () => boolean;
	answer: (bitmap: ImageBitmap) => void;
	fail: (error: Error) => void;
}

/**
 * Decodes a still's bytes off the thread that draws: a module worker (`picture-decode.worker.ts`) runs
 * `createImageBitmap` on them, at the size asked for, and hands the bitmap back, moved rather than copied. On the main
 * thread a decode that also resizes held it for the whole decode (measured 2026-12-10 on the GB10, headless Chromium 159:
 * 4003 ms for a 20000 × 14000 PNG drawn at 16384 × 11468).
 *
 * One job runs at a time, and a job no longer wanted when its turn comes is dropped unstarted: a decode holds its
 * picture's encoded and decoded pixels at once, so jobs running side by side while a person pages quickly would each
 * hold that much (`docs/design/renderer.md` §3, Memory). A job already running cannot be stopped and runs to its end.
 *
 * Where the page may start no worker, as an app that is shown inside a chat, the pictures are decoded on its own thread.
 */
export class PictureDecoder {
	private worker: Worker | null = null;
	/** Whether a worker has ever answered here. */
	private answered = false;
	/** No worker runs here. */
	private alone = false;
	private next = 0;
	private readonly queue: Queued[] = [];
	private running: (Queued & { id: number }) | null = null;
	private closed = false;

	/** The job's bitmap. Rejects with `DecodeDropped` when `wanted` says no before the job starts or the decoder closes,
	 *  and with the browser's reason when the bytes are not a picture it decodes. */
	decode(job: PictureJob, wanted: () => boolean): Promise<ImageBitmap> {
		if (this.closed) return Promise.reject(new DecodeDropped('the decoder was closed'));
		return new Promise<ImageBitmap>((answer, fail) => {
			this.queue.push({ job, wanted, answer, fail });
			this.pump();
		});
	}

	/** Stop the worker; every job waiting or running is dropped. */
	close(): void {
		this.closed = true;
		this.worker?.terminate();
		this.worker = null;
		const dropped = new DecodeDropped('the decoder was closed');
		this.running?.fail(dropped);
		this.running = null;
		for (const queued of this.queue.splice(0)) queued.fail(dropped);
	}

	/** Start the next wanted job when none is running. */
	private pump(): void {
		while (this.running === null) {
			const queued = this.queue.shift();
			if (queued === undefined) return;
			if (!queued.wanted()) {
				queued.fail(new DecodeDropped('overtaken before its turn'));
				continue;
			}
			const running = { ...queued, id: this.next++ };
			this.running = running;
			this.begin(running);
		}
	}

	private begin({ id, job }: { id: number; job: PictureJob }): void {
		const worker = this.started();
		if (worker) worker.postMessage({ id, job });
		else void answerTo(id, job).then((answer) => this.take(answer));
	}

	private take({ id, bitmap, error }: PictureAnswer): void {
		const running = this.running;
		if (running === null || running.id !== id) {
			bitmap?.close();
			return;
		}
		this.running = null;
		if (bitmap) running.answer(bitmap);
		else running.fail(new Error(error ?? 'the picture was not decoded'));
		this.pump();
	}

	private started(): Worker | null {
		if (this.worker !== null || this.alone) return this.worker;
		let worker: Worker;
		try {
			worker = new Worker(new URL('./picture-decode.worker.ts', import.meta.url), {
				type: 'module',
			});
		} catch {
			this.alone = true;
			return null;
		}
		worker.onmessage = ({ data }: MessageEvent<PictureAnswer>) => {
			this.answered = true;
			this.take(data);
		};
		worker.onerror = (event) => {
			// A worker that cannot run answers nothing more: its job fails, and the next job starts another worker.
			event.preventDefault();
			worker.terminate();
			if (this.worker === worker) this.worker = null;
			if (!this.answered) {
				// None has ever run here, and none will.
				this.alone = true;
				if (this.running) this.begin(this.running);
				return;
			}
			const running = this.running;
			this.running = null;
			running?.fail(
				new Error(`the picture decoder stopped: ${event.message || 'no reason given'}`),
			);
			this.pump();
		};
		this.worker = worker;
		return worker;
	}
}
