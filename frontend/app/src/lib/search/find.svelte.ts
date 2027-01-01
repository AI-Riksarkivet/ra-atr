/** A search through every volume that is open, or one of them: the pages that fit best come first. */
import {
	findsIn,
	foundLines,
	hasWordOf,
	linesThatFit,
	PageText,
	questionOf,
	Ranking,
	readyPage,
	type Find as Place,
	type Fit,
	type FoundLine,
	type ReadyPage,
} from '@ra-atr/document';
import { amountOf } from '#lib/amounts.ts';
import { t } from '#lib/i18n.svelte.ts';
import { keep, recallJson, thisVisit, wordsFrom } from '#lib/kept.ts';
import { library, titleOf, type Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import type { Row } from '../../worker-meaning.ts';
import { aboutIt, merged, type Alike } from './by-meaning.ts';
import { isOpen, OPEN, rangeFrom, type Range } from '#lib/ui/range-filter/range.ts';
import { askedFor } from '#lib/workspace/text-filter.ts';
import { meaning } from './meaning.svelte.ts';
import {
	countOf,
	EVERYTHING,
	findsOf,
	firstLines,
	isNarrow,
	partOf,
	passageOn,
	SOUGHT,
	type Only,
	type Part,
	type Tally,
} from './searched.ts';
import { inTurns } from './turns.ts';
import { isFrom } from './years.ts';

/** A page that fits, and what of it. */
export interface FoundPage {
	page: ImageDocument;
	volume: Volume;
	/** What of the page was searched. */
	part: Part;
	/** The lines that say why, the one with the most of what was asked for first: looked up when the page is shown. */
	lines: () => readonly FoundLine[];
	/** All places on it that are to be marked. */
	finds: () => readonly Place[];
	/** For the search on the page itself, which goes on from here. */
	words: string;
	/** It is there for what it is about, and may have none of the words. */
	isAbout?: boolean;
	/** None of the words that were asked for stands on it, only some that look like them. */
	isSimilar?: boolean;
}

export interface Found {
	query: string;
	pages: readonly FoundPage[];
	/** Those that are called so. */
	volumes: readonly Volume[];
	/** How many volumes were searched. */
	searched: number;
}

/** With one of these a person says just what they want: only that spelling, one of several, similar words too. */
export const EXACT = /["“”„«»|~]/;
/** Where the search is kept, for when the page is loaded again. */
const KEY = 'ra-atr-search';
/** So many lines of a page are shown. */
const LINES = 3;
/** So many words are looked for on the page that is opened. */
const WORDS = 6;

/** A person who waits for so long is told what for, in milliseconds. */
const LONG = 400;
/** Nobody has typed for so long: a word is done, or thought about. Shorter, and it is searched at every letter of it. */
export const TYPED = 250;
/** Half a word often fits nothing. What was found before stays for so long, in case more of the word comes. */
const UNSURE = 400;

const isEmpty = ({ pages, volumes }: Found): boolean => pages.length + volumes.length === 0;

const pause = (ms: number): Promise<undefined> =>
	new Promise((done) => setTimeout(done, ms, undefined));

interface Readied {
	/** The count of the page's changes at that time. */
	changes: number;
	part: Part;
	text: ReadyPage;
}

/** The pages as they were made ready last: whole, and what a filter leaves of them. */
const whole = new WeakMap<ImageDocument, Readied>();
let filtered = { only: EVERYTHING, pages: new WeakMap<ImageDocument, Readied>() };

function readied(page: ImageDocument, only: Only): Readied {
	const isWhole = !isNarrow(only);
	if (!isWhole && filtered.only !== only) filtered = { only, pages: new WeakMap() };
	const kept = isWhole ? whole : filtered.pages;
	const changes = library.changesOf(page);
	const known = kept.get(page);
	if (known?.changes === changes) return known;
	const part = isWhole ? page : partOf(page, only);
	const made = { changes, part, text: readyPage(part) };
	kept.set(page, made);
	return made;
}

/** How much a page has of each that can be asked for, as it was counted last. */
const tallies = new WeakMap<ImageDocument, { changes: number; tally: Tally }>();

function tallyOf(page: ImageDocument): Tally {
	const changes = library.changesOf(page);
	const known = tallies.get(page);
	if (known?.changes === changes) return known.tally;
	const tally = countOf(page);
	tallies.set(page, { changes, tally });
	return tally;
}

/** Adds up what the pages have. */
class Sum implements Tally {
	readonly kinds = new Map<string, number>();
	readonly states = { unsure: 0, corrected: 0, checked: 0 };
	readonly tags = new Map<string, number>();
	readonly certainty: number[] = [];
	readonly length: number[] = [];

	add({ kinds, states, tags, certainty, length }: Tally): void {
		for (const [kind, n] of kinds) this.kinds.set(kind, (this.kinds.get(kind) ?? 0) + n);
		for (const [kind, n] of tags) this.tags.set(kind, (this.tags.get(kind) ?? 0) + n);
		for (const state of SOUGHT) this.states[state] += states[state];
		for (const sure of certainty) this.certainty.push(sure);
		for (const long of length) this.length.push(long);
	}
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
			: t(query === '' ? 'search.all.none.filter' : 'search.all.none', { query });
	const inThem = new Set(pages.map(({ volume }) => volume)).size;
	const said = t('search.all.found', {
		pages: amountOf('pages', pages.length),
		volumes: amountOf('volumes.count', inThem),
	});
	return pages.length > 1 && query !== '' ? `${said}, ${t('search.all.first')}` : said;
}

class Find {
	/** It stays while the person looks at what was found, and comes back. */
	query = $state('');
	#volumes = $state.raw<readonly string[]>([]);
	/** Volumes from these years. */
	years = $state.raw<Range>(OPEN);
	/** What of the pages alone is searched. */
	only = $state.raw<Only>(EVERYTHING);
	/** The pictures on the pages are searched, and not the text. */
	isForPictures = $state(false);
	/** They are to be like this one, and not what is written. */
	picture = $state.raw<File | null>(null);
	/** Of the pictures only these kinds; none is named: all of them. */
	pictureKinds = $state.raw<readonly string[]>([]);
	/** Of what is searched; null until it is counted. */
	tally = $state.raw<Tally | null>(null);
	/** Of the last search that came to its end; null where nothing is asked for. */
	found = $state.raw<Found | null>(null);
	/** The page among them that the person looks at, by its id. */
	chosen = $state<string | null>(null);
	/** It takes long. */
	isLong = $state(false);
	#last = 0;

	constructor() {
		const { query, volumes, years, only, isForPictures, pictureKinds } = Object(
			recallJson(KEY, thisVisit),
		);
		this.isForPictures = isForPictures === true;
		this.pictureKinds = wordsFrom(pictureKinds);
		if (typeof query === 'string') this.query = query;
		this.#volumes = wordsFrom(volumes);
		this.years = rangeFrom(years);
		const { kinds, states, certainty, length, tags } = Object(only);
		this.only = {
			kinds: wordsFrom(kinds),
			states: SOUGHT.filter((state) => wordsFrom(states).includes(state)),
			certainty: rangeFrom(certainty),
			length: rangeFrom(length),
			tags: wordsFrom(tags),
		};
	}

	/** What is searched for, and where, is there again when the page is loaded again. */
	keep(): void {
		const { query, years, only, isForPictures, pictureKinds } = this;
		// Also those that are not here yet: the volumes come after the page.
		const kept = { query, volumes: this.#volumes, years, only, isForPictures, pictureKinds };
		keep(KEY, JSON.stringify(kept), thisVisit);
	}

	/** The volumes that alone are searched, by their ids; none is named: all of them, also once those have been closed. */
	get volumes(): readonly string[] {
		return this.#volumes.filter((id) => library.volume(id));
	}
	set volumes(ids: readonly string[]) {
		this.#volumes = ids;
	}

	/** The one volume that alone is searched; null where there are several, or all. */
	get within(): string | null {
		const [first = null, second] = this.volumes;
		return second === undefined ? first : null;
	}
	set within(id: string | null) {
		this.#volumes = id === null ? [] : [id];
	}

	/** How many things the filter asks for. */
	get asked(): number {
		const { volumes, years, only } = this;
		const among = volumes.length + (isOpen(years) ? 0 : 1);
		if (this.isForPictures) return among + this.pictureKinds.length;
		return among + askedFor(only) + only.tags.length;
	}

	/** Search everything again. */
	clearFilter(): void {
		this.only = EVERYTHING;
		this.pictureKinds = [];
		this.volumes = [];
		this.years = OPEN;
	}

	/** The volumes that are searched. */
	get among(): readonly Volume[] {
		const { volumes, years } = this;
		return library.volumes.filter(
			(volume) => (volumes.length === 0 || volumes.includes(volume.id)) && isFrom(volume, years),
		);
	}

	/** Says after each piece of work whether the one that began it is still wanted, once the window had its turn. */
	#turns(): () => Promise<boolean> {
		const mine = ++this.#last;
		const turn = inTurns();
		return async () => {
			await turn();
			return mine === this.#last;
		};
	}

	/** Makes the pages ready while the person types their first question. */
	async prepare(): Promise<void> {
		const { only } = this;
		const goesOn = this.#turns();
		const sum = new Sum();
		for (const { pages } of this.among)
			for (const page of pages) {
				if (page.lines.length > 0) {
					readied(page, only);
					sum.add(tallyOf(page));
				}
				if (!(await goesOn())) return;
			}
		this.tally = sum;
	}

	/** Looks for what is typed. A search that is under way gives way to it. */
	async look(): Promise<void> {
		void meaning.makeReady(this.among.flatMap(({ pages }) => pages));
		const query = this.query.trim();
		if (query === '' && this.asked === 0) {
			this.found = null;
			this.isLong = false;
			return this.prepare();
		}
		const goesOn = this.#turns();
		const wait = setTimeout(() => (this.isLong = true), LONG);
		const isByMeaning = query !== '' && !EXACT.test(query) && meaning.isOn;
		const asked = isByMeaning ? meaning.ask(query) : null;
		// The model may have to come into memory first: until then the words are searched alone.
		const soon = asked && (await Promise.race([asked, pause(LONG)]));
		if (await goesOn()) await this.#show(query, soon || null, goesOn, wait);
		clearTimeout(wait);
		const late = soon === undefined ? await asked : null;
		if (late && (await goesOn())) await this.#show(query, late, goesOn, wait);
	}

	async #show(
		query: string,
		row: Row | null,
		goesOn: () => Promise<boolean>,
		wait: ReturnType<typeof setTimeout>,
	): Promise<void> {
		const found = await this.#search(query, row, goesOn);
		// Where another has taken its place, that one says how it goes.
		if (!found) return;
		clearTimeout(wait);
		if (isEmpty(found) && this.found && !isEmpty(this.found)) {
			await pause(UNSURE);
			if (!(await goesOn())) return;
		}
		this.isLong = false;
		// Another question begins with the page that fits it best.
		if (found.query !== this.found?.query) this.chosen = null;
		this.found = found;
	}

	/** `row`: what the question is about, where that is searched too. Null where it is wanted no longer. */
	async #search(
		query: string,
		row: Row | null,
		goesOn: () => Promise<boolean>,
	): Promise<Found | null> {
		const isExact = EXACT.test(query);
		const question = questionOf(query);
		const ranking = new Ranking(question);
		const { only } = this;
		const sum = new Sum();
		const searched: { page: ImageDocument; volume: Volume; part: Part }[] = [];
		const among = this.among;
		for (const volume of among)
			for (const page of volume.pages) {
				if (page.lines.length === 0) continue;
				sum.add(tallyOf(page));
				const { part, text } = readied(page, only);
				if (query === '') {
					if (part.lines.length > 0) searched.push({ page, volume, part });
				} else if (!isExact || new PageText(part).has(query)) {
					ranking.add(text);
					searched.push({ page, volume, part });
				}
				if (!(await goesOn())) return null;
			}
		this.tally = sum;
		// A word that is everywhere says little, also where a filter has left few pages with it.
		const isPart = isNarrow(only) || among.length < library.volumes.length;
		if (query !== '' && !isExact && isPart)
			for (const { pages } of library.volumes)
				for (const page of pages) {
					if (page.lines.length > 0) ranking.know(readied(page, EVERYTHING).text);
					if (!(await goesOn())) return null;
				}
		const pages: FoundPage[] = [];
		if (query === '')
			for (const { page, volume, part } of searched) {
				const lines = () => firstLines(part, only, LINES);
				pages.push({ page, volume, part, lines, finds: () => findsOf(part, only), words: '' });
			}
		else if (isExact)
			for (const { page, volume, part } of searched) {
				const lines = () => foundLines(part, findsIn(part, query)).slice(0, LINES);
				pages.push({ page, volume, part, lines, finds: () => findsIn(part, query), words: query });
				if (!(await goesOn())) return null;
			}
		else {
			const telling = ranking.telling(question);
			// Those with a word that tells something: the others are not there for their words.
			const [worded, similar]: [Fit[], Fit[]] = [[], []];
			const isSimilar = (at: number): boolean =>
				!hasWordOf(readied(searched[at].page, only).text, telling);
			const marked = new Map<number, FoundLine[]>();
			for (const fit of ranking.fits()) {
				const best = linesThatFit(searched[fit.page].part, fit.lines, telling);
				// Of one word the similar ones come last. Of several, a page may have the others as they were typed.
				if (best.length > 0)
					(telling.words.length === 1 && isSimilar(fit.page) ? similar : worded).push(fit);
				marked.set(fit.page, best);
				if (!(await goesOn())) return null;
			}
			const alike: Alike[] = [];
			if (row)
				for (const [at, { page, part }] of searched.entries()) {
					const best = meaning.mostAlike(row, page, part);
					if (best) alike.push({ page: at, ...best });
					if (!(await goesOn())) return null;
				}
			for (const { page: at, lines: ids, isAbout } of merged(
				[...worded, ...similar],
				aboutIt(alike, meaning.model),
			)) {
				const { page, volume, part } = searched[at];
				if (isAbout) {
					const best = linesThatFit(part, ids, telling);
					const inIt = passageOn(part, ids, best);
					const lines = () => inIt.lines().slice(0, LINES);
					pages.push({ page, volume, part, lines, finds: inIt.finds, words: '', isAbout });
				} else {
					const best = marked.get(at)!;
					const lines = () => {
						// What else of it stands on the page.
						const others = part.lines.flatMap(({ id }) => (ids.includes(id) ? [] : id));
						const more = best.length < LINES ? linesThatFit(part, others, telling) : [];
						return [...best, ...more].slice(0, LINES);
					};
					const words = markedIn(best);
					const finds = () => findsIn(part, words);
					pages.push({ page, volume, part, lines, finds, words, isSimilar: isSimilar(at) });
				}
				if (!(await goesOn())) return null;
			}
		}
		const low = query.toLocaleLowerCase();
		const isCalledSo = (volume: Volume): boolean =>
			query !== '' &&
			[titleOf(volume), volume.reference].some((name) => name?.toLocaleLowerCase().includes(low));
		return { query, pages, volumes: among.filter(isCalledSo), searched: among.length };
	}
}

export const find = new Find();
