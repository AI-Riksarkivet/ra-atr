/**
 * Which pictures of a volume are like one of them. A model makes a row of numbers of each, once: they are kept with the
 * volume's text in this browser. It looks only when a person asks.
 */
import { likeness } from '@ra-atr/reading';
import { library } from '#lib/library/library.svelte.ts';
import { note, overhear } from '#lib/log/note.ts';
import type { ImageDocument } from '#lib/types.ts';
import type { Row } from '../../worker-picture-meaning.ts';
import { PictureLook, type Cut, type Looking } from './picture-look.svelte.ts';
import { keyOf, type VolumePicture } from './volume-pictures.ts';

const startWorker = (): Worker =>
	overhear(
		new Worker(new URL('../../worker-picture-meaning.ts', import.meta.url), { type: 'module' }),
		'picture meaning',
	);

export class PictureLikeness {
	readonly #look: PictureLook<Row>;
	readonly #rows = new Map<string, Row>();
	#asked = $state.raw<VolumePicture | null>(null);
	/** How like the one that was asked for each is; null before that is known. */
	#like = $state.raw<ReadonlyMap<string, number> | null>(null);
	#isBusy = false;
	#isStopped = false;
	/** The scan of the one that was asked for could not be had. */
	#isUnseen = $state(false);

	constructor(start = startWorker) {
		this.#look = new PictureLook(start);
	}

	get looking(): Looking | null {
		return this.#look.looking;
	}
	get failed(): boolean {
		return this.#look.failed;
	}
	get isUnseen(): boolean {
		return this.#isUnseen;
	}
	/** Not yet while it finds out what it has seen before. */
	get hasNews(): boolean {
		return this.isSorted || this.looking !== null || this.failed || this.isUnseen;
	}
	/** They are in the order of their likeness now. */
	get isSorted(): boolean {
		return this.#like !== null;
	}

	/** The one that was asked for, if it is one of these: what it shows may have been said anew since. */
	askedAmong(pictures: readonly VolumePicture[]): VolumePicture | undefined {
		const id = this.#asked?.id;
		return id === undefined ? undefined : pictures.find((picture) => picture.id === id);
	}

	/** The one that was asked for first, then those most like it, and last those that have not been looked at. */
	sorted(pictures: readonly VolumePicture[]): readonly VolumePicture[] {
		const like = this.#like;
		const first = this.askedAmong(pictures);
		if (!like || !first) return pictures;
		const at = (picture: VolumePicture): number =>
			picture === first ? 2 : (like.get(keyOf(picture)) ?? -2);
		return pictures.toSorted((a, b) => at(b) - at(a));
	}

	stop(): void {
		this.#isStopped = true;
		this.#look.stop();
	}

	/** In the order of their pages again. */
	clear(): void {
		this.#asked = null;
		this.#like = null;
		this.#isUnseen = false;
		this.#look.forgive();
		this.stop();
	}

	/** While it looks, the one that is asked for takes the place of the one before. */
	async find(asked: VolumePicture, pictures: readonly VolumePicture[], cut: Cut): Promise<void> {
		const isBusy = this.#isBusy;
		this.#asked = asked;
		this.#isUnseen = false;
		if (isBusy) return;
		this.#isBusy = true;
		this.#isStopped = false;
		try {
			await this.#see(asked, pictures, cut);
		} finally {
			this.#isBusy = false;
		}
		this.#sort(pictures);
	}

	#sort(pictures: readonly VolumePicture[]): void {
		const asked = this.#asked;
		if (!asked) return;
		const own = this.#rows.get(keyOf(asked));
		if (!own && this.#isStopped) return this.clear();
		this.#isUnseen = !own && !this.failed;
		if (!own) return;
		this.#like = new Map(
			pictures.flatMap((picture) => {
				const row = this.#rows.get(keyOf(picture));
				return row ? [[keyOf(picture), likeness(own, row)] as const] : [];
			}),
		);
	}

	async #see(asked: VolumePicture, pictures: readonly VolumePicture[], cut: Cut): Promise<void> {
		const isMissing = (picture: VolumePicture): boolean => !this.#rows.has(keyOf(picture));
		const pages = new Set(pictures.filter(isMissing).map(({ page }) => page));
		const kept = await Promise.all([...pages].map((page) => library.meaningOf(page, 'pictures')));
		for (const { text, row } of kept.flat()) this.#rows.set(text, row);
		// A stop leaves something to see: the one that was asked for is looked at first.
		const missing = [asked, ...pictures.filter(({ id }) => id !== asked.id)].filter(isMissing);
		if (missing.length === 0 || !this.#asked) return;
		const began = performance.now();
		const places = await this.#look.at(missing, cut, (picture, row) => {
			this.#rows.set(keyOf(picture), row);
			this.#keep(picture.page, pictures);
		});
		note('info', 'picture.like', 'A model looked at how like pictures are', {
			facts: { places },
			took: performance.now() - began,
		});
	}

	/** All of a page's together, as they are now: nothing stays of a picture that is gone. */
	#keep(page: ImageDocument, pictures: readonly VolumePicture[]): void {
		const own = pictures.filter((picture) => picture.page === page).map(keyOf);
		const rows = own.flatMap((text) => {
			const row = this.#rows.get(text);
			return row ? [{ text, row }] : [];
		});
		library.keepMeaning(page, rows, 'pictures');
	}
}

export const pictureLikeness = new PictureLikeness();
