/** A search through every volume that is open, or one of them: the pages that fit best come first. */
import {
	findsIn,
	foundLines,
	linesThatFit,
	PageText,
	questionOf,
	Ranking,
	readyPage,
	type FoundLine,
	type ReadyPage,
} from '@ra-atr/document';
import { amountOf } from '#lib/amounts.ts';
import { t } from '#lib/i18n.svelte.ts';
import { library, titleOf, type Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';

/** A page that fits, and what of it. */
export interface FoundPage {
	page: ImageDocument;
	volume: Volume;
	/** The lines that say why, the one with the most of what was asked for first: looked up when the page is shown. */
	lines: () => readonly FoundLine[];
	/** For the search on the page itself, which goes on from here. */
	words: string;
}

export interface Found {
	query: string;
	pages: readonly FoundPage[];
	/** Those that are called so. */
	volumes: readonly Volume[];
}

/** With one of these a person says just what they want: only that spelling, one of several, similar words too. */
const EXACT = /["“”„«»|~]/;
/** The window stands still for no longer than this at a time, in milliseconds. */
const HOLD = 12;
/** So many lines of a page are shown. */
const LINES = 3;
/** So many words are looked for on the page that is opened. */
const WORDS = 6;

/** A person who waits for so long is told what for, in milliseconds. */
const LONG = 400;

/** Lets the window do what waits. */
const rest = (): Promise<void> =>
	'scheduler' in globalThis && 'yield' in scheduler
		? scheduler.yield()
		: new Promise((done) => setTimeout(done));

/** The pages as they were made ready last, with the count of their changes at that time. */
const ready = new WeakMap<ImageDocument, { changes: number; text: ReadyPage }>();

function readied(page: ImageDocument): ReadyPage {
	const changes = library.changesOf(page);
	const known = ready.get(page);
	if (known?.changes === changes) return known.text;
	const text = readyPage(page);
	ready.set(page, { changes, text });
	return text;
}

/** What is marked in these lines, as it is typed into the search of a page. */
const markedIn = (lines: readonly FoundLine[]): string =>
	[
		...new Set(
			lines.flatMap(({ text, ranges }) => ranges.map(([from, to]) => text.slice(from, to))),
		),
	]
		.slice(0, WORDS)
		.join(' | ');

/** `23 pages in 4 volumes, the best first`. */
export function amountFound({ query, pages, volumes }: Found): string {
	if (pages.length === 0)
		return volumes.length > 0
			? amountOf('volumes.count', volumes.length)
			: t('search.all.none', { query });
	const inThem = new Set(pages.map(({ volume }) => volume)).size;
	const said = t('search.all.found', {
		pages: amountOf('pages', pages.length),
		volumes: amountOf('volumes.count', inThem),
	});
	return pages.length > 1 ? `${said}, ${t('search.all.first')}` : said;
}

class Find {
	/** It stays while the person looks at what was found, and comes back. */
	query = $state('');
	/** The volume that alone is searched; null for all of them. */
	within = $state<string | null>(null);
	/** Of the last search that came to its end; null where nothing is asked for. */
	found = $state.raw<Found | null>(null);
	/** It takes long. */
	isLong = $state(false);
	#last = 0;

	/** Says after each piece of work whether the one that began it is still wanted, once the window had its turn. */
	#turns(): () => Promise<boolean> {
		const mine = ++this.#last;
		let since = performance.now();
		return async () => {
			if (performance.now() - since > HOLD) {
				await rest();
				since = performance.now();
			}
			return mine === this.#last;
		};
	}

	/** Makes the pages ready while the person types their first question. */
	async prepare(): Promise<void> {
		const goesOn = this.#turns();
		for (const { pages } of library.volumes)
			for (const page of pages) {
				if (page.lines.length > 0) readied(page);
				if (!(await goesOn())) return;
			}
	}

	/** Looks for what is typed. A search that is under way gives way to it. */
	async look(): Promise<void> {
		const query = this.query.trim();
		if (query === '') {
			this.found = null;
			this.isLong = false;
			return this.prepare();
		}
		const goesOn = this.#turns();
		const wait = setTimeout(() => (this.isLong = true), LONG);
		const found = await this.#search(query, goesOn);
		clearTimeout(wait);
		// Where another has taken its place, that one says how it goes.
		if (!found) return;
		this.isLong = false;
		this.found = found;
	}

	/** Null where it is wanted no longer. */
	async #search(query: string, goesOn: () => Promise<boolean>): Promise<Found | null> {
		const isExact = EXACT.test(query);
		const question = questionOf(query);
		const ranking = new Ranking(question);
		const searched: { page: ImageDocument; volume: Volume }[] = [];
		const volumes = library.volumes.filter(({ id }) => id === this.within);
		// The one that was chosen may have been closed.
		const among = volumes.length > 0 ? volumes : library.volumes;
		for (const volume of among)
			for (const page of volume.pages) {
				if (page.lines.length === 0) continue;
				if (isExact ? new PageText(page).has(query) : true) {
					ranking.add(readied(page));
					searched.push({ page, volume });
				}
				if (!(await goesOn())) return null;
			}
		const pages: FoundPage[] = [];
		if (isExact)
			for (const { page, volume } of searched) {
				const lines = () => foundLines(page, findsIn(page, query)).slice(0, LINES);
				pages.push({ page, volume, lines, words: query });
				if (!(await goesOn())) return null;
			}
		else {
			const telling = ranking.telling(question);
			for (const { page: at, lines: ids } of ranking.fits()) {
				const { page, volume } = searched[at];
				const best = linesThatFit(page, ids, telling);
				if (best.length > 0) {
					const lines = () => {
						// What else of it stands on the page.
						const others = page.lines.flatMap(({ id }) => (ids.includes(id) ? [] : id));
						const more = best.length < LINES ? linesThatFit(page, others, telling) : [];
						return [...best, ...more].slice(0, LINES);
					};
					pages.push({ page, volume, lines, words: markedIn(best) });
				}
				if (!(await goesOn())) return null;
			}
		}
		const low = query.toLocaleLowerCase();
		const isCalledSo = (volume: Volume): boolean =>
			[titleOf(volume), volume.reference].some((name) => name?.toLocaleLowerCase().includes(low));
		return { query, pages, volumes: among.filter(isCalledSo) };
	}
}

export const find = new Find();
