/** How a person left a volume's gallery, so that they find it the same when they come back from a page. */
import { SvelteSet } from 'svelte/reactivity';
import type { Outcome } from '#lib/engine/outcome.svelte.ts';
import type { Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { OPEN, type Range } from '#lib/ui/range-filter/range.ts';
import type { Measures } from './TextRanges.svelte';

class GalleryState {
	/** The pages shown, by what their reading has come to; all of them when none is named. */
	show = $state.raw<readonly Outcome[]>([]);
	query = $state('');
	/** And by how sure the model was of them, and how much text they have. */
	ranges = $state.raw<Measures<Range>>({ certainty: OPEN, length: OPEN });
	/** And by the kinds of block that are on them, any of these. */
	kinds = $state.raw<readonly string[]>([]);
	filterOpen = $state(false);
	/** Pages picked to be read or exported together, by their ids. */
	readonly picked = new SvelteSet<string>();
	/** Of these the ones that were the whole of their scan when they were picked. */
	readonly #whole = new Set<string>();
	/** The last one picked, from which Shift picks a row of them. */
	from: string | null = null;

	pick(pages: readonly Pick<ImageDocument, 'id' | 'part'>[]): void {
		for (const { id, part } of pages) {
			this.picked.add(id);
			if (!part?.side) this.#whole.add(id);
		}
	}

	/** Those of the volume's pages that are picked. */
	pickedOf<Page extends Pick<ImageDocument, 'id'>>(pages: readonly Page[]): Page[] {
		return pages.filter(({ id }) => this.picked.has(id));
	}

	/** How many of them a search or a filter hides, which leaves only the `shown` ones. They stay picked. */
	hidden(pages: readonly Pick<ImageDocument, 'id'>[], shown: typeof pages): number {
		return this.pickedOf(pages).length - this.pickedOf(shown).length;
	}

	/** A scan was cut into these pages, at any time: where it was picked before, both of them are now. */
	wasCut(first: Pick<ImageDocument, 'id'>, right: Pick<ImageDocument, 'id'>): void {
		if (this.#whole.delete(first.id) && this.picked.has(first.id)) this.picked.add(right.id);
	}

	/** Takes back what the filter asks for. */
	clearFilter(): void {
		this.ranges = { certainty: OPEN, length: OPEN };
		this.kinds = [];
	}

	/** Shows all of the pages again. */
	showAll(): void {
		this.show = [];
		this.query = '';
		this.clearFilter();
	}
}

/** A volume that is opened again has another one. */
const galleries = new WeakMap<Volume, GalleryState>();

export function galleryOf(volume: Volume): GalleryState {
	const known = galleries.get(volume);
	if (known) return known;
	const fresh = new GalleryState();
	galleries.set(volume, fresh);
	return fresh;
}
