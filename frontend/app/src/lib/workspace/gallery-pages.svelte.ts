/** What is on the pages of a volume, counted for the gallery's filter, and the pages that are asked for with it. */
import { t } from '#lib/i18n.svelte.ts';
import type { Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { holds, isOpen } from '#lib/ui/range-filter/index.ts';
import { PAGE_ORDERS } from './gallery-sort.ts';
import { galleryOf, RESULTS } from './gallery-state.svelte.ts';
import { NOTE, PageFacts } from './page-facts.svelte.ts';
import { TONES } from './PageMark.svelte';

/** What a range can be set for. */
type Ranged = keyof ReturnType<typeof galleryOf>['ranges'];

export class GalleryPages {
	readonly #volumeNow: () => Volume;
	readonly #gallery = $derived.by(() => galleryOf(this.#volumeNow()));
	/** The word that is searched for. */
	readonly wanted = $derived.by(() => this.#gallery.query.trim());
	/** They stay when other pages come and go: they come in their hundreds while a folder's scans are cut. */
	readonly #known = new WeakMap<ImageDocument, PageFacts>();
	readonly facts = $derived.by(() => this.#volumeNow().pages.map((page) => this.#factsOf(page)));
	readonly states = $derived.by(() =>
		RESULTS.map((value) => ({
			value,
			label: t(`page.status.${value}`),
			count: this.facts.filter(({ result }) => result === value).length,
			tone: TONES[value],
		})).filter(({ value, count }) => count > 0 || this.#gallery.show.includes(value)),
	);
	/** On how many pages there is a block of each kind. */
	readonly kinds = $derived.by(() => {
		const on = new Map<string, number>();
		for (const each of this.facts)
			for (const kind of each.kinds) on.set(kind, (on.get(kind) ?? 0) + 1);
		return on;
	});
	/** By notes in the margin only where there are any. */
	readonly orders = $derived.by(() =>
		PAGE_ORDERS.filter(
			(by) => by !== 'notes' || this.#gallery.sort.by === by || this.kinds.has(NOTE),
		),
	);
	/** On how many pages there is a tag of each kind, or one is suggested. */
	readonly tags = $derived.by(() => {
		const on = new Map<string, number>();
		for (const each of this.facts)
			for (const kind of each.tags.keys()) on.set(kind, (on.get(kind) ?? 0) + 1);
		return on;
	});
	/** On how many pages there is a table that is to be checked. */
	readonly toCheck = $derived.by(
		() => this.facts.filter(({ doubtfulTable }) => doubtfulTable).length,
	);
	/** The pages that are asked for by what their reading has come to, by what is on them, and by the search. */
	readonly found = $derived.by(() =>
		this.facts.filter(
			(each) =>
				(this.#gallery.show.length === 0 ||
					this.#gallery.show.some((result) => result === each.result)) &&
				(this.#gallery.kinds.length === 0 ||
					this.#gallery.kinds.some((kind) => each.kinds.has(kind))) &&
				(this.#gallery.tags.length === 0 ||
					this.#gallery.tags.some((kind) => each.tags.has(kind))) &&
				(!this.#gallery.toCheck || each.doubtfulTable !== null) &&
				(!this.wanted ||
					String(each.pageNumber) === this.wanted ||
					each.isCalled(this.wanted) ||
					each.text.has(this.wanted)),
		),
	);
	/** Each of those that the other ranges let through. */
	readonly spread = $derived.by(() => ({
		certainty: this.#figures(this.within('certainty'), 'certainty'),
		unsure: this.#figures(this.within('unsure'), 'unsure'),
		length: this.#figures(this.within('length'), 'length'),
		regions: this.#figures(this.within('regions'), 'regions'),
	}));
	readonly whole = $derived.by(() => ({
		certainty: this.#figures(this.facts, 'certainty'),
		unsure: this.#figures(this.facts, 'unsure'),
		length: this.#figures(this.facts, 'length'),
		regions: this.#figures(this.facts, 'regions'),
	}));
	/** Why no page says how sure the model was. */
	readonly missing = $derived.by(() => {
		if (this.facts.some(({ certainty }) => certainty !== null)) return null;
		return this.facts.some(({ length }) => length !== null) ? 'notSent' : 'unread';
	});

	constructor(volume: () => Volume) {
		this.#volumeNow = volume;
	}

	/**
	 * Those that the ranges let through, whatever is asked of `but`. Unless a range is set, what it is about is not worked
	 * out for the whole volume.
	 */
	within(but?: Ranged): PageFacts[] {
		const set = (['certainty', 'unsure', 'length', 'regions'] as const).filter(
			(what) => what !== but && !isOpen(this.#gallery.ranges[what]),
		);
		return this.found.filter((each) =>
			set.every((what) => holds(this.#gallery.ranges[what], each[what])),
		);
	}

	/** What is known of these pages in this respect. */
	#figures(of: readonly PageFacts[], what: Ranged): number[] {
		return of.flatMap((each) => each[what] ?? []);
	}

	#factsOf(page: ImageDocument): PageFacts {
		const facts = this.#known.get(page) ?? new PageFacts(page);
		this.#known.set(page, facts);
		return facts;
	}
}
