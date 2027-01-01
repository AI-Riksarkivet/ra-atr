/**
 * What a model takes the pictures on the pages for. A suggestion is no kind: nothing of it stands in a file before a
 * person has said yes. It looks only when it is asked to, and leaves the memory when it has looked.
 */
import { SvelteMap } from 'svelte/reactivity';
import { edits, type Kinded } from '#lib/library/edits.svelte.ts';
import { note, overhear } from '#lib/log/note.ts';
import type { ImageDocument } from '#lib/types.ts';
import type { PictureAnswer, PictureAsk } from '../../worker-picture-kinds.ts';
import type { VolumePicture } from './volume-pictures.ts';

/** Another part of the scan is another picture. */
const keyOf = ({ id, page, rect }: VolumePicture): string => JSON.stringify([id, rect, page.part]);

/** A person has not said what it shows, and nor has the model that read the page. */
const isOpen = ({ kind, group }: VolumePicture): boolean => kind === 'picture' && !group.kindByHand;

/** How it stands: so much of the model is here, or so many of the pictures have been looked at. */
export type Looking = { percent: number } | { done: number; of: number };

const startWorker = (): Worker =>
	overhear(
		new Worker(new URL('../../worker-picture-kinds.ts', import.meta.url), { type: 'module' }),
		'picture kinds',
	);

export class PictureSuggestions {
	/** The kind of block; null where the model was not sure, or a person has said no. */
	readonly #said = new SvelteMap<string, string | null>();
	readonly #start: () => Worker;
	#looking = $state.raw<Looking | null>(null);
	#failed = $state(false);
	#stop: (() => void) | null = null;

	constructor(start = startWorker) {
		this.#start = start;
	}

	get looking(): Looking | null {
		return this.#looking;
	}
	/** The model could not be had the last time. */
	get failed(): boolean {
		return this.#failed;
	}

	of(picture: VolumePicture): string | null {
		return isOpen(picture) ? (this.#said.get(keyOf(picture)) ?? null) : null;
	}

	/** Those of them that it can be asked about, and has not been. */
	left(pictures: readonly VolumePicture[]): VolumePicture[] {
		return pictures.filter((picture) => isOpen(picture) && !this.#said.has(keyOf(picture)));
	}

	refuse(picture: VolumePicture): void {
		this.#said.set(keyOf(picture), null);
	}

	/** Take all of these for what they are suggested to be: one step to take back. */
	accept(volumeId: string, pictures: readonly VolumePicture[]): void {
		const byPage = new Map<ImageDocument, Kinded[]>();
		for (const picture of pictures) {
			const blockClass = this.of(picture);
			if (!blockClass) continue;
			const { page, group } = picture;
			byPage.set(page, [...(byPage.get(page) ?? []), { group: group.id, blockClass }]);
		}
		edits.setKinds(volumeId, byPage);
	}

	stop(): void {
		this.#stop?.();
	}

	/** `cut`: the picture of one; null where its scan cannot be had, and then it can be asked about again. */
	async look(
		pictures: readonly VolumePicture[],
		cut: (picture: VolumePicture) => Promise<Blob | null>,
	): Promise<void> {
		const asked = this.left(pictures);
		if (this.#looking || asked.length === 0) return;
		const began = performance.now();
		this.#failed = false;
		this.#looking = { percent: 0 };
		const worker = this.#start();
		let answered: ((kind: string | null) => void) | undefined;
		const ended = new Promise<'stopped' | 'failed'>((resolve) => {
			this.#stop = () => resolve('stopped');
			worker.onerror = () => resolve('failed');
			worker.onmessage = ({ data }: MessageEvent<PictureAnswer>) => {
				if ('failed' in data) resolve('failed');
				else if ('kind' in data) answered?.(data.kind);
				else if (this.#looking && 'percent' in this.#looking) this.#looking = data;
			};
		});
		let done = 0;
		const all = async (): Promise<'done'> => {
			for (const [id, picture] of asked.entries()) {
				// oxlint-disable-next-line no-await-in-loop -- one scan in memory at a time
				const own = await cut(picture);
				if (own) {
					// oxlint-disable-next-line no-await-in-loop
					const kind = await new Promise<string | null>((resolve) => {
						answered = resolve;
						worker.postMessage({ id, picture: own } satisfies PictureAsk);
					});
					this.#said.set(keyOf(picture), kind);
				}
				if (!this.#stop) break;
				this.#looking = { done: ++done, of: asked.length };
			}
			return 'done';
		};
		const how = await Promise.race([all(), ended]);
		this.#stop = null;
		worker.terminate();
		this.#looking = null;
		this.#failed = how === 'failed';
		note('info', 'picture.kinds', 'A model looked at what pictures show', {
			facts: { places: done },
			took: performance.now() - began,
		});
	}
}

export const pictureSuggestions = new PictureSuggestions();
