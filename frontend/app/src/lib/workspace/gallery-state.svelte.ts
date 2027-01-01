/** How a person left a volume's gallery, so that they find it the same when they come back from a page. */
import type { Outcome } from '#lib/engine/outcome.svelte.ts';
import { keep, recallJson, thisVisit, wordsFrom } from '#lib/kept.ts';
import type { Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { OPEN, rangeFrom, type Range } from '#lib/ui/range-filter/range.ts';
import { BY_NUMBER, PAGE_ORDERS } from './gallery-sort.ts';
import type { Measures } from './TextRanges.svelte';

/** Pages of any certainty and length, with any number of unsure lines and regions. */
const ANY: Required<Measures<Range>> = {
	certainty: OPEN,
	unsure: OPEN,
	length: OPEN,
	regions: OPEN,
};

/** What the pages can be sorted out by: what their reading has come to. */
export const RESULTS: readonly Outcome[] = [
	'unread',
	'cover',
	'empty',
	'read',
	'checked',
	'partly',
	'failed',
	'noPicture',
];

/** Where the gallery that was looked at last is kept, for when the page is loaded again. */
const KEY = 'ra-atr-gallery';

export class GalleryState {
	/** The pages shown, by what their reading has come to; all of them when none is named. */
	show = $state.raw<readonly Outcome[]>([]);
	query = $state('');
	/** And by how sure the model was of them, how much text they have, and how many unsure lines and regions. */
	ranges = $state.raw(ANY);
	/** And by the kinds of block that are on them, any of these. */
	kinds = $state.raw<readonly string[]>([]);
	/** And by what is named on them, any of these kinds of tag. */
	tags = $state.raw<readonly string[]>([]);
	/** And only those with a table that is to be checked. */
	toCheck = $state(false);
	/** The order that they are in. */
	sort = $state.raw(BY_NUMBER);
	/**
	 * The pages as they were shown when one of them was opened, by their ids, and whether each was the whole of its scan
	 * then; null where they were all there by their numbers (`round.ts`).
	 */
	round = $state.raw<ReadonlyMap<string, { isWhole: boolean }> | null>(null);
	/** Its pages side by side, or the pictures that are on them. */
	shows = $state<'pages' | 'pictures'>('pages');
	/** Of the pictures only those of these kinds; all where none is named. */
	pictureKinds = $state.raw<readonly string[]>([]);
	/** What is done with the tags of many pages stands open. */
	tagsOpen = $state(false);
	#picked = $state.raw<ReadonlySet<string>>(new Set());
	/** Of these the ones that were the whole of their scan when they were picked. */
	readonly #whole = new Set<string>();
	/** The last one picked, from which Shift picks a row of them. */
	from: string | null = null;

	/** `kept`: what `keep` has kept of the gallery before the page was loaded again. */
	constructor(kept?: unknown) {
		if (!kept) return;
		const { query, show, ranges, kinds, tags, toCheck, sort, shows } = Object(kept);
		if (typeof query === 'string') this.query = query;
		this.show = RESULTS.filter((result) => wordsFrom(show).includes(result));
		const { certainty, unsure, length, regions } = Object(ranges);
		this.ranges = {
			certainty: rangeFrom(certainty),
			unsure: rangeFrom(unsure),
			length: rangeFrom(length),
			regions: rangeFrom(regions),
		};
		this.kinds = wordsFrom(kinds);
		this.tags = wordsFrom(tags);
		this.toCheck = toCheck === true;
		if (shows === 'pictures') this.shows = shows;
		const by = PAGE_ORDERS.find((order) => order === Object(sort).by);
		if (by) this.sort = { by, down: Object(sort).down === true };
	}

	/** How the pages are searched, filtered and sorted is there again when the page is loaded again. */
	keep({ id }: Pick<Volume, 'id'>): void {
		const { query, show, ranges, kinds, tags, toCheck, sort, shows } = this;
		const all = { id, query, show, ranges, kinds, tags, toCheck, sort, shows };
		keep(KEY, JSON.stringify(all), thisVisit);
	}

	/** Pages picked to be read or exported together, by their ids. It is another set after each change. */
	get picked(): ReadonlySet<string> {
		return this.#picked;
	}

	pick(pages: readonly Pick<ImageDocument, 'id' | 'part'>[]): void {
		this.#picked = new Set([...this.#picked, ...pages.map(({ id }) => id)]);
		for (const { id, part } of pages) if (!part?.side) this.#whole.add(id);
	}

	/** Those pages are not picked any more; none is where no page is named. */
	letGo(pages?: readonly Pick<ImageDocument, 'id'>[]): void {
		const gone = new Set(pages?.map(({ id }) => id));
		this.#picked = new Set(pages && [...this.#picked].filter((id) => !gone.has(id)));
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
	wasCut(first: Pick<ImageDocument, 'id'>, right: Pick<ImageDocument, 'id' | 'part'>): void {
		if (this.#whole.delete(first.id) && this.#picked.has(first.id)) this.pick([right]);
	}

	/** Takes back what the filter asks for. */
	clearFilter(): void {
		this.show = [];
		this.ranges = ANY;
		this.kinds = [];
		this.tags = [];
		this.toCheck = false;
	}

	/** Shows all of the pages again. */
	showAll(): void {
		this.query = '';
		this.clearFilter();
	}
}

/** A volume that is opened again has another one. */
const galleries = new WeakMap<Volume, GalleryState>();
/** The gallery that was looked at when the page was loaded again; empty once it is back, and unset until it is looked for. */
let left: { id?: unknown } | undefined;

export function galleryOf(volume: Volume): GalleryState {
	const known = galleries.get(volume);
	if (known) return known;
	left ??= Object(recallJson(KEY, thisVisit)) as { id?: unknown };
	const isBack = left.id === volume.id;
	const fresh = new GalleryState(isBack ? left : undefined);
	if (isBack) left = {};
	galleries.set(volume, fresh);
	return fresh;
}
