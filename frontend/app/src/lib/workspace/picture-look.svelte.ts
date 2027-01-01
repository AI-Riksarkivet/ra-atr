/** A model in a worker looks at pictures, one after the other. It leaves the memory when it has looked. */
import { leftInWords, timeLeft } from '#lib/engine/time-left.ts';
import type { VolumePicture } from './volume-pictures.ts';

export interface PictureAsk {
	id: number;
	picture: Blob;
}
export type PictureAnswer<Said> =
	/** So much of the model is here. */
	| { percent: number }
	/** The model cannot be had, or cannot start. */
	| { failed: true }
	| { id: number; said: Said };

/** How it stands: so much of the model is here, or so many of the pictures have been looked at. */
export type Looking =
	| { percent: number }
	/** `left`: `about 5 min left`, once that can be told. */
	| { done: number; of: number; left: string | null };

/** The picture of one; null where its scan cannot be had. */
export type Cut = (picture: VolumePicture) => Promise<Blob | null>;

export class PictureLook<Said> {
	readonly #start: () => Worker;
	#looking = $state.raw<Looking | null>(null);
	#failed = $state(false);
	#stop: (() => void) | null = null;

	constructor(start: () => Worker) {
		this.#start = start;
	}

	get looking(): Looking | null {
		return this.#looking;
	}
	/** The model could not be had the last time. */
	get failed(): boolean {
		return this.#failed;
	}

	stop(): void {
		this.#stop?.();
	}

	/** A failure has been seen. */
	forgive(): void {
		this.#failed = false;
	}

	/** `said`: of each what the model says, as soon as it has. Answers how many it has come to. */
	async at(
		asked: readonly VolumePicture[],
		cut: Cut,
		said: (picture: VolumePicture, what: Said) => void,
	): Promise<number> {
		this.#failed = false;
		this.#looking = { percent: 0 };
		const worker = this.#start();
		let answered: ((what: Said) => void) | undefined;
		const ended = new Promise<'stopped' | 'failed'>((resolve) => {
			this.#stop = () => resolve('stopped');
			worker.onerror = () => resolve('failed');
			worker.onmessage = ({ data }: MessageEvent<PictureAnswer<Said>>) => {
				if ('failed' in data) resolve('failed');
				else if ('said' in data) answered?.(data.said);
				else if (this.#looking && 'percent' in this.#looking) this.#looking = data;
			};
		});
		let done = 0;
		const took: number[] = [];
		const all = async (): Promise<'done'> => {
			for (const [id, picture] of asked.entries()) {
				const since = performance.now();
				// oxlint-disable-next-line no-await-in-loop -- one scan in memory at a time
				const own = await cut(picture);
				if (own) {
					// oxlint-disable-next-line no-await-in-loop
					const what = await new Promise<Said>((resolve) => {
						answered = resolve;
						worker.postMessage({ id, picture: own } satisfies PictureAsk);
					});
					said(picture, what);
				}
				if (!this.#stop) break;
				took.push(performance.now() - since);
				const left = timeLeft(took, asked.length - ++done, 0);
				this.#looking = {
					done,
					of: asked.length,
					left: left === null ? null : leftInWords(left),
				};
			}
			return 'done';
		};
		const how = await Promise.race([all(), ended]);
		this.#stop = null;
		worker.terminate();
		this.#looking = null;
		this.#failed = how === 'failed';
		return done;
	}
}
