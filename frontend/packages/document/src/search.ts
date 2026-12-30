/** What is searched for in the text of a page: where it stands in its lines, and where these stand on the page. */
import { canBeAlike, likenesses, type Likeness } from './alike.ts';
import { isTable } from './blocks.ts';
import { isSeen, placeOfLine, type Line, type LineGroup, type Page, type Rect } from './page.ts';
import { lettersOf, spelled, WORD, writtenAt } from './spelling.ts';

/** A stretch of a text: [from, to). */
export type Range = readonly [from: number, to: number];

/** One of the things that a query asks for. */
interface Sought {
	/** In small letters, as it was typed. */
	text: string;
	/** For comparing across spellings; '' where only this one is asked for, or it comes down to next to nothing. */
	plain: string;
	/** What is like each of its words, where similar ones are asked for too. */
	like: readonly Likeness[];
}

/** Several things are asked for at once where this stands between them. */
const OR = '|';
/** Only in this spelling. */
const QUOTED = /^["“”„«»]([^]+)["“”„«»]$/;
/** Similar words too: the archive's own search has the same sign for it, there with a number. */
const LOOSE = /~\d*$/;
const tightened = (part: string): string => part.replace(LOOSE, '').trimEnd();
/** A "ch" comes down to a "k", which is nearly everywhere. */
const LEAST = 2;

/**
 * A passage as it stands in a run, where somebody has copied it out of a text with the ends of its lines: it has none of
 * them there. Whether a word goes on behind a hyphen is not to be seen in small letters: it is looked for both ways.
 */
function inARun(passage: string): string[] {
	const joined = passage.replaceAll(/¬\s*/g, '').replaceAll(/\s+/g, ' ');
	const whole = joined.replaceAll(/(?<=\p{L})[-=] (?=\p{L})/gu, '');
	return [...new Set([joined, whole])].filter(Boolean);
}

const partsOf = (query: string): string[] => query.split(OR).map((each) => each.trim());

const parsed = (query: string): Sought[] =>
	partsOf(query.toLocaleLowerCase()).flatMap((part) => {
		const isLoose = LOOSE.test(part);
		const bare = tightened(part);
		const quoted = QUOTED.exec(bare)?.[1]?.trim();
		return inARun(quoted ?? bare).map((text) => {
			if (quoted !== undefined && !isLoose) return { text, plain: '', like: [] };
			const plain = spelled(text);
			return {
				text,
				plain: plain.length < LEAST ? '' : plain,
				like: isLoose ? likenesses(text) : [],
			};
		});
	});

/** A volume asks all of its pages for the same. */
let last: { query: string; sought: readonly Sought[] } = { query: '', sought: [] };

function soughtIn(query: string): readonly Sought[] {
	if (query !== last.query) last = { query, sought: parsed(query) };
	return last.sought;
}

/**
 * Whether a query asks for similar words too, and the query that asks for the same the other way; null where none of its
 * words can have any.
 */
export function similarIn(query: string): { isAsked: boolean; otherwise: string } | null {
	const parts = partsOf(query)
		.filter(Boolean)
		.map((part) => {
			const bare = tightened(part);
			return { bare, isLoose: bare !== part, canBe: !QUOTED.test(part) && canBeAlike(bare) };
		});
	const open = parts.filter(({ canBe }) => canBe);
	if (open.length === 0) return null;
	const isAsked = open.every(({ isLoose }) => isLoose);
	return {
		isAsked,
		otherwise: parts
			.map(({ bare, canBe }) => (canBe && !isAsked ? `${bare}~` : bare))
			.join(` ${OR} `),
	};
}

/** The thing that a query asks for, as it was typed, that was found as `written`; the first one where none is just that. */
export function typedFor(query: string, written: string): string {
	const typed = partsOf(query)
		.filter(Boolean)
		.map((part) => {
			const bare = tightened(part);
			return QUOTED.exec(bare)?.[1]?.trim() ?? bare;
		});
	const low = written.toLocaleLowerCase();
	return typed.find((each) => each.toLocaleLowerCase() === low) ?? typed[0] ?? '';
}

function* everyPlace(of: string, text: string): Generator<Range> {
	for (let at = text.indexOf(of); at >= 0; at = text.indexOf(of, at + of.length))
		yield [at, at + of.length];
}

/** In their order; of two that overlap, the one that begins first, or else the longer. */
function apart(ranges: readonly Range[]): Range[] {
	let end = 0;
	return ranges
		.toSorted(([from, to], [other, otherTo]) => from - other || otherTo - to)
		.filter(([from, to]) => from >= end && (end = to));
}

interface Place {
	range: Range;
	/** As it was typed, in another spelling, or only in a similar word. */
	how: 'typed' | 'respelled' | 'similar';
}

/**
 * A text in small letters as it is searched. A volume has a thousand pages, and at every letter that is typed each of
 * them is looked at: what takes long is made when it is first needed.
 */
class Searched {
	readonly #low: string;
	#spelled: string | undefined;
	#letters: readonly number[] | undefined;
	#words: readonly { word: string; range: Range }[] | undefined;

	constructor(low: string) {
		this.#low = low;
	}

	/** As its words are compared across spellings. */
	get #across(): string {
		return (this.#spelled ??= spelled(this.#low));
	}

	/** Whether any of them stands there, in whatever spelling. Similar words are not asked about. */
	has(sought: readonly Sought[]): boolean {
		return sought.some(
			({ text, plain }) =>
				this.#low.includes(text) || (plain !== '' && this.#across.includes(plain)),
		);
	}

	/** Every place of any of them, in their order. The nearer to what was typed goes before what overlaps it. */
	places(sought: readonly Sought[]): Place[] {
		const places: Place[] = [];
		const add = (how: Place['how'], ranges: readonly Range[]): void => {
			const free = ranges.filter(
				([from, to]) => !places.some(({ range: [start, end] }) => start < to && from < end),
			);
			places.push(...apart(free).map((range) => ({ range, how })));
		};
		add(
			'typed',
			sought.flatMap(({ text }) => [...everyPlace(text, this.#low)]),
		);
		add(
			'respelled',
			sought.flatMap(({ plain }) => (plain === '' ? [] : this.#respelled(plain))),
		);
		add(
			'similar',
			sought.flatMap(({ like }) => (like.length === 0 ? [] : this.#similar(like))),
		);
		return places.toSorted((one, other) => one.range[0] - other.range[0]);
	}

	#respelled(plain: string): Range[] {
		return Array.from(everyPlace(plain, this.#across), ([from, to]) =>
			writtenAt((this.#letters ??= lettersOf(this.#low)), from, to),
		);
	}

	/** Every stretch of words that are like those, one by one. */
	#similar(like: readonly Likeness[]): Range[] {
		const words = (this.#words ??= Array.from(this.#low.matchAll(WORD), ({ 0: word, index }) => ({
			word,
			range: [index, index + word.length] as const,
		})));
		return words.flatMap(({ range: [from] }, i) => {
			const own = words.slice(i, i + like.length);
			const isLike = own.length === like.length && own.every(({ word }, k) => like[k]!(word));
			return isLike ? [[from, own.at(-1)!.range[1]] as const] : [];
		});
	}
}

/**
 * Every place of `query` in the text, whatever the case of its letters, and in old spellings too. "a | b" asks for either,
 * one in quotation marks only for that spelling, and "a~" for similar words as well.
 */
export function rangesOf(text: string, query: string): Range[] {
	const run = runOf([text]);
	return new Searched(run.text)
		.places(soughtIn(query))
		.flatMap(({ range }) => inLines(run, range).map(([, own]) => own));
}

/** Where each word of a text stands in it. */
export const wordsAt = (text: string): Range[] =>
	Array.from(text.matchAll(/\S+/g), ({ 0: word, index }): Range => [index, index + word.length]);

/** Where each word of the line stands in its text; none where the line does not know its words. */
export function wordRanges({ text, words = [] }: Pick<Line, 'text' | 'words'>): Range[] {
	const ranges = wordsAt(text);
	return ranges.length === words.length ? ranges : [];
}

/** The words of the line that a stretch of its text lies in, by their places in it. */
export const wordsWithin = (line: Pick<Line, 'text' | 'words'>, [from, to]: Range): number[] =>
	wordRanges(line).flatMap(([start, end], i) => (start < to && from < end ? i : []));

/** Something in a line's text that is stepped to. */
export interface Find {
	group: string;
	line: number;
	range: Range;
	/** The words it lies in, by their places in the line. */
	words: number[];
	/** Where it goes on, for a passage that is longer than its line. */
	on?: readonly Find[];
	/** It does not stand there as it was typed, but in another spelling, or it is only a similar word. */
	how?: 'respelled' | 'similar';
}

/** A find, and what it is to the word that it stands in. */
export interface FoundWord extends Find {
	/** It is no part of a longer word. */
	isWhole: boolean;
	/** It goes over the end of a line, or the word that it is a part of does. */
	isCut: boolean;
}

/** All the places that a find lies in: one in each of its lines. */
export const partsOfFind = (find: Find): readonly Find[] => [find, ...(find.on ?? [])];

/** A word goes on in the next line: behind this mark always, and behind the others where small letters follow. */
const BROKEN = '¬';
const MAY_BE_BROKEN = /\p{L}[-=]$/u;
const SMALL = /^\p{Ll}/u;
/** What is left of a line behind a word that goes on in the next, or in what comes after its block. */
const AT_ITS_END = /^[-=¬]\s*$/;
const OF_WORDS = /[\p{L}\p{M}\p{N}]/u;

/** A stretch of a line that stands in a run just as it does there. */
export interface Stretch {
	/** Where it begins in the run. */
	at: number;
	line: number;
	/** And in its line. */
	from: number;
	length: number;
}

/** The text of some lines as it is read: on from each line to the next, with a word that is broken between two as one. */
export interface Run {
	/** In small letters, and with a single blank for whatever parts two words. */
	text: string;
	stretches: Stretch[];
}

/**
 * Where the mark stands at the end of a line, behind which the text goes on in the `next` one without a blank; -1 where
 * there is none. The mark can also stand by itself, behind a whole word.
 */
export function markOfCut(text: string, next = ''): number {
	const end = text.trimEnd();
	const goesOn = end.endsWith(BROKEN) || (MAY_BE_BROKEN.test(end) && SMALL.test(next.trimStart()));
	return goesOn ? end.length - 1 : -1;
}

/** Words with one blank between each two. */
const EVEN = /\S+(?:\s\S+)*/g;

export function runOf(lines: readonly string[]): Run {
	const run: Run = { text: '', stretches: [] };
	for (const [line, text] of lines.entries()) {
		const end = text.trimEnd();
		const goesOn = markOfCut(text, lines[line + 1]) >= 0;
		const low = end.toLocaleLowerCase();
		// A letter whose small form is longer (İ) would move the places.
		const letters = low.length === end.length ? low : end;
		const own = goesOn ? letters.slice(0, -1) : letters;
		for (const [i, { 0: words, index }] of [...own.matchAll(EVEN)].entries()) {
			if (i > 0) run.text += ' ';
			run.stretches.push({ at: run.text.length, line, from: index, length: words.length });
			run.text += words.replaceAll(/\s/g, ' ');
		}
		// The mark can stand by itself, behind a whole word.
		if (!goesOn || own !== own.trimEnd()) run.text += ' ';
	}
	return run;
}

/** Lines that go on from one to the next, and their text as it is searched. */
interface Passage {
	group: string;
	lines: readonly Line[];
	run: Run;
	searched: Searched;
}

/** The text of a page, made ready to be searched: once for all that a person types. */
export class PageText {
	readonly #passages: readonly Passage[];

	constructor({ lines, groups }: Pick<Page, 'lines' | 'groups'>) {
		const byId = new Map(lines.map((line) => [line.id, line]));
		this.#passages = groups.flatMap((group) => {
			const own = group.lineIds.flatMap((id) => byId.get(id) ?? []);
			// The rows of a table do not go on in the next.
			const passages = isTable(group) ? own.map((row) => [row]) : [own];
			return passages.map((lines) => {
				const run = runOf(lines.map(({ text }) => text));
				return { group: group.id, lines, run, searched: new Searched(run.text) };
			});
		});
	}

	/** Whether `query` stands on the page. */
	has(query: string): boolean {
		const sought = soughtIn(query);
		return (
			this.#passages.some(({ searched }) => searched.has(sought)) ||
			(sought.some(({ like }) => like.length > 0) && this.finds(query).length > 0)
		);
	}

	/** Every place of `query`, in reading order; none for ''. A passage may go over the ends of its lines. */
	finds(query: string): Find[] {
		return this.#places(query).map(({ find }) => find);
	}

	/** The same, each with what it is to the word that it stands in. */
	words(query: string): FoundWord[] {
		return this.#places(query).map(({ find, passage: { lines, run }, range: [from, to] }) => {
			let [start, end] = [from, to];
			while (OF_WORDS.test(run.text.charAt(start - 1))) start--;
			while (OF_WORDS.test(run.text.charAt(end))) end++;
			const its = inLines(run, [start, end]);
			const [line, range] = its.at(-1)!;
			return {
				...find,
				isWhole: start === from && end === to,
				isCut: its.length > 1 || AT_ITS_END.test(lines[line]!.text.slice(range[1])),
			};
		});
	}

	#places(query: string): { find: Find; passage: Passage; range: Range }[] {
		const sought = soughtIn(query);
		return this.#passages.flatMap((passage) => {
			const { group, lines, run, searched } = passage;
			return searched.places(sought).flatMap(({ range, how }) => {
				const parts = inLines(run, range).map(([i, range]) => {
					const line = lines[i]!;
					return { line, range, words: wordsWithin(line, range) };
				});
				if (how === 'similar' && !parts.some(mayBeMisread)) return [];
				const [first, ...on] = parts.map(({ line, ...at }): Find => ({
					group,
					line: line.id,
					...at,
				}));
				const find = { ...first!, on, ...(how !== 'typed' && { how }) };
				return { find, passage, range };
			});
		});
	}
}

/** A word that the model was so sure of is another one, and not the similar one misread. */
const SURE = 0.95;

/** Nobody has seen to the line yet, and the model was not sure of a word in it, or does not say. */
function mayBeMisread({ line, words }: { line: Line; words: readonly number[] }): boolean {
	if (isSeen(line)) return false;
	// In a table's row that a person has corrected a cell of, nothing is said of the words that are theirs.
	const unsaid = line.edited ? 1 : 0;
	return (
		words.length === 0 || words.some((word) => (line.words![word]!.certainty ?? unsaid) < SURE)
	);
}

/** Every place of `query` on a page that is searched for this once. */
export const findsIn = (page: Pick<Page, 'lines' | 'groups'>, query: string): Find[] =>
	new PageText(page).finds(query);

/** The stretch of each line that a stretch of the run lies in. */
export function inLines({ stretches }: Run, [from, to]: Range): [line: number, range: Range][] {
	const parts: [line: number, range: Range][] = [];
	for (const { at, line, from: start, length } of stretches) {
		if (at >= to || at + length <= from) continue;
		const range: Range = [start + Math.max(0, from - at), start + Math.min(length, to - at)];
		const last = parts.at(-1);
		if (last?.[0] === line) last[1] = [last[1][0], range[1]];
		else parts.push([line, range]);
	}
	return parts;
}

/** A line in which something was found, from a word or two before the first of it on: a tile has little room. */
export interface FoundLine {
	id: number;
	text: string;
	/** What was found in this text. */
	ranges: readonly Range[];
	/** Where that stands on the page. */
	places: Rect[];
}

/** The lines of the page that some finds lie in, in their order. */
export function foundLines(
	{ lines, groups }: Pick<Page, 'lines' | 'groups'>,
	finds: readonly Find[],
): FoundLine[] {
	const byLine = Map.groupBy(finds.flatMap(partsOfFind), ({ line }) => line);
	return Array.from(byLine, ([id, parts]) => {
		const line = lines.find((line) => line.id === id)!;
		const group = groups.find(({ id }) => id === parts[0]!.group)!;
		const near = fromNear(
			line.text,
			parts.map(({ range }) => range),
		);
		return { id, ...near, places: placesIn(line, group, parts) };
	});
}

const AHEAD = 12;

/** The text from a little before the first of these on: from no more than so many letters `ahead`. */
export function fromNear(
	text: string,
	ranges: readonly Range[],
	ahead = AHEAD,
): Pick<FoundLine, 'text' | 'ranges'> {
	const [first] = ranges[0]!;
	if (first <= ahead) return { text, ranges };
	const space = text.indexOf(' ', first - ahead);
	const cut = space >= 0 && space < first ? space + 1 : first;
	return {
		text: `…${text.slice(cut)}`,
		ranges: ranges.map(([from, to]): Range => [from - cut + 1, to - cut + 1]),
	};
}

/** As near as they are known: the words that it lies in, else the line, else the block. */
function placesIn(line: Line, group: LineGroup, parts: readonly Find[]): Rect[] {
	// A word can have what is searched for in it twice.
	const words = new Set(parts.flatMap(({ words }) => words));
	const boxes = [...words].map((word) => line.words![word]!.bbox).filter(({ w }) => w > 0);
	if (boxes.length > 0) return boxes;
	const place = placeOfLine(line, group) ?? group.rect;
	return place ? [place] : [];
}
