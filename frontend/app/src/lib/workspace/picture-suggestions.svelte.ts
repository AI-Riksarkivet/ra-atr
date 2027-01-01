/**
 * What a model takes the pictures on the pages for. A suggestion is no kind: nothing of it stands in a file before a
 * person has said yes. It looks only when it is asked to, and leaves the memory when it has looked.
 */
import { SvelteMap } from 'svelte/reactivity';
import { edits, type Kinded } from '#lib/library/edits.svelte.ts';
import { note, overhear } from '#lib/log/note.ts';
import type { ImageDocument } from '#lib/types.ts';
import { inWorker, PictureLook, type Cut, type Looking } from './picture-look.svelte.ts';
import { keyOf, type VolumePicture } from './volume-pictures.ts';

/** A person has not said what it shows, and nor has the model that read the page. */
const isOpen = ({ kind, group }: VolumePicture): boolean => kind === 'picture' && !group.kindByHand;

const startWorker = (): Worker =>
	overhear(
		new Worker(new URL('../../worker-picture-kinds.ts', import.meta.url), { type: 'module' }),
		'picture kinds',
	);

export class PictureSuggestions {
	/** The kind of block; null where the model was not sure, or a person has said no. */
	readonly #said = new SvelteMap<string, string | null>();
	readonly #look = new PictureLook<string | null>();
	readonly #start: () => Worker;

	constructor(start = startWorker) {
		this.#start = start;
	}

	get looking(): Looking | null {
		return this.#look.looking;
	}
	/** The model could not be had the last time. */
	get failed(): boolean {
		return this.#look.failed;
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
		this.#look.stop();
	}

	async look(pictures: readonly VolumePicture[], cut: Cut): Promise<void> {
		const asked = this.left(pictures);
		if (this.looking || asked.length === 0) return;
		const began = performance.now();
		const places = await this.#look.at(
			inWorker<string | null>(this.#start),
			asked,
			cut,
			(picture, kind) => this.#said.set(keyOf(picture), kind),
		);
		note('info', 'picture.kinds', 'A model looked at what pictures show', {
			facts: { places },
			took: performance.now() - began,
		});
	}
}

export const pictureSuggestions = new PictureSuggestions();
