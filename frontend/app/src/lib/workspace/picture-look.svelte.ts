/** A model looks at pictures, one after the other. Where it runs in a worker, it leaves the memory when it has looked. */
import { leftInWords, timeLeft } from '#lib/engine/time-left.ts';
import type { VolumePicture } from './volume-pictures.ts';

export type PictureAsk = { id: number } & (
	| { picture: Blob }
	/** `isAlone`: no picture comes after them. */
	| { words: string; isAlone: boolean }
);
export type PictureAnswer<Said> =
	/** So much of the model is here. */
	| { percent: number }
	/** The model cannot be had, or cannot start. */
	| { failed: true }
	| { id: number; said: Said };

/** Whatever looks at pictures: it is given a way to answer, and then one picture at a time. */
export type Looker<Said> = (answer: (with_: PictureAnswer<Said>) => void) => {
	ask(picture: PictureAsk): void;
	end(): void;
	/** There is nothing to download first. */
	isReady?: boolean;
};

export const inWorker =
	<Said>(start: () => Worker): Looker<Said> =>
	(answer) => {
		const worker = start();
		worker.onerror = () => answer({ failed: true });
		worker.onmessage = ({ data }: MessageEvent<PictureAnswer<Said>>) => answer(data);
		return { ask: (picture) => worker.postMessage(picture), end: () => worker.terminate() };
	};

/** How it stands: so much of the model is here, or so many of the pictures have been looked at. */
export type Looking =
	| { percent: number }
	/** `left`: `about 5 min left`, once that can be told. */
	| { done: number; of: number; left: string | null };

/** The picture of one; null where its scan cannot be had. */
export type Cut = (picture: VolumePicture) => Promise<Blob | null>;

export class PictureLook<Said> {
	#looking = $state.raw<Looking | null>(null);
	#failed = $state(false);
	#stop: (() => void) | null = null;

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
		start: Looker<Said>,
		asked: readonly VolumePicture[],
		cut: Cut,
		said: (picture: VolumePicture, what: Said) => void,
		/** Asked before the pictures. */
		first?: { words: string; said: (what: Said) => void },
	): Promise<number> {
		this.#failed = false;
		let answered: ((what: Said) => void) | undefined;
		let end!: (how: 'stopped' | 'failed') => void;
		const ended = new Promise<'stopped' | 'failed'>((resolve) => (end = resolve));
		this.#stop = () => end('stopped');
		const looker = start((data) => {
			if ('failed' in data) end('failed');
			else if ('said' in data) answered?.(data.said);
			else if (this.#looking && 'percent' in this.#looking) this.#looking = data;
		});
		this.#looking = looker.isReady ? { done: 0, of: asked.length, left: null } : { percent: 0 };
		let done = 0;
		const took: number[] = [];
		const answerTo = (ask: PictureAsk): Promise<Said> =>
			new Promise((resolve) => {
				answered = resolve;
				looker.ask(ask);
			});
		const all = async (): Promise<'done'> => {
			if (first) {
				const { words } = first;
				first.said(await answerTo({ id: -1, words, isAlone: asked.length === 0 }));
				if (!this.#stop) return 'done';
				if (asked.length > 0) this.#looking = { done: 0, of: asked.length, left: null };
			}
			for (const [id, picture] of asked.entries()) {
				const since = performance.now();
				// oxlint-disable-next-line no-await-in-loop -- one scan in memory at a time
				const own = await cut(picture);
				if (own) {
					// oxlint-disable-next-line no-await-in-loop
					const what = await answerTo({ id, picture: own });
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
		looker.end();
		this.#looking = null;
		this.#failed = how === 'failed';
		return done;
	}
}
