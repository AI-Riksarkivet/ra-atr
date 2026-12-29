/**
 * What a person has said of words in a line: that they name somebody, a place or a day, or something of a kind of their
 * own. A tag holds whole words, by their place among those of the line: they are the same words however far they stand
 * from its beginning. In a file it says from which letter on it stands, and there without the comma after it.
 */
import { align, type Word } from './compare/align.ts';
import type { Line } from './page.ts';
import type { Range } from './search.ts';

export interface Tag {
	/** One of `TAG_KINDS`, or the name that a person has given to a kind of their own. */
	readonly kind: string;
	/** Its first word, and the one after its last, among the words of the line. */
	readonly from: number;
	readonly to: number;
}

/** The kinds that every edition has. */
export const TAG_KINDS = ['person', 'place', 'date'] as const;

/** What PAGE keeps in the same place, and is none of these. */
const TAKEN = ['readingorder', 'structure', 'textstyle'];

/** The name of a kind as it is kept, and can stand in every file; null where nothing is left of it. */
export function tagKind(name: string): string | null {
	const kind = name
		.normalize('NFC')
		.replace(/[^\p{L}\p{M}\p{N}-]+/gu, ' ')
		.trim()
		.slice(0, 40)
		.trim()
		.toLowerCase();
	return /^\p{L}/u.test(kind) && !TAKEN.includes(kind) ? kind : null;
}

/** Where each word of a text stands in it. */
const rangesIn = (text: string): Range[] =>
	[...text.matchAll(/\S+/g)].map(({ 0: { length }, index }) => [index, index + length]);

/** The place in the text that a tag has: its words, without the signs round them. */
function rangeIn(text: string, words: readonly Range[], { from, to }: Tag): Range | null {
	const [first, last] = [words[from], words[to - 1]];
	if (!first || !last || from >= to) return null;
	const whole = text.slice(first[0], last[1]);
	const before = /^[^\p{L}\p{N}]*/u.exec(whole)![0].length;
	const after = /[^\p{L}\p{M}\p{N}]*$/u.exec(whole)![0].length;
	// Of nothing but signs all is meant.
	return before === whole.length ? [first[0], last[1]] : [first[0] + before, last[1] - after];
}

export interface TaggedText {
	tag: Tag;
	kind: string;
	range: Range;
	text: string;
}

/** The tags of a line as they stand in its text, from its beginning on. */
export function taggedIn({ text, tags = [] }: Pick<Line, 'text' | 'tags'>): TaggedText[] {
	if (tags.length === 0) return [];
	const words = rangesIn(text);
	return tags.flatMap((tag) => {
		const range = rangeIn(text, words, tag);
		return range ? { tag, kind: tag.kind, range, text: text.slice(...range) } : [];
	});
}

/** The words that a range of a text touches, by their places; null where there is none. */
export function wordsTouched(text: string, [from, to]: Range): Range | null {
	const words = rangesIn(text);
	const first = words.findIndex(([, end]) => end > from);
	const last = words.findLastIndex(([start]) => start < to);
	return first >= 0 && first <= last ? [first, last + 1] : null;
}

const inOrder = (tags: readonly Tag[]): Tag[] | undefined =>
	tags.length > 0 ? tags.toSorted((a, b) => a.from - b.from) : undefined;

/**
 * The tags of a line once these words are of that kind, or of none with null. A word has one tag at most: the new one
 * takes the place of all that it touches. Words in two cells of a table are two names.
 */
export function withTag(
	{ text, tags = [] }: Pick<Line, 'text' | 'tags'>,
	[from, to]: Range,
	kind: string | null,
): Tag[] | undefined {
	const others = tags.filter((tag) => tag.to <= from || tag.from >= to);
	if (kind === null) return inOrder(others);
	let at = 0;
	const own = text.split('\t').flatMap((cell): Tag[] => {
		const start = at;
		at += rangesIn(cell).length;
		const within = { kind, from: Math.max(from, start), to: Math.min(to, at) };
		return within.from < within.to ? [within] : [];
	});
	return inOrder([...others, ...own]);
}

/** The tags of a text on the one that a person has written for it: each on the words that stand for its own. */
export function carryTags(
	tags: readonly Tag[] | undefined,
	before: string,
	after: string,
): Tag[] | undefined {
	if (!tags?.length || before === after) return tags && inOrder(tags);
	const wordsOf = (text: string): Word[] =>
		rangesIn(text).map((range) => ({ text: text.slice(...range), line: 0, range }));
	const steps = align(wordsOf(before), wordsOf(after));
	return inOrder(
		tags.flatMap(({ kind, from, to }): Tag[] => {
			const its = steps.filter(({ a, b }) => a[0] < to && a[1] > from && b[0] < b[1]);
			const [first, last] = [its[0], its.at(-1)];
			return first && last ? [{ kind, from: first.b[0], to: last.b[1] }] : [];
		}),
	);
}

/** The tags of these words of a text, on them alone: one that reaches over an end of them is cut there. */
export const cutTags = (tags: readonly Tag[] | undefined, [from, to]: Range): Tag[] | undefined =>
	tags &&
	inOrder(
		tags.flatMap((tag) => {
			const [first, last] = [Math.max(tag.from, from), Math.min(tag.to, to)];
			return first < last ? [{ ...tag, from: first - from, to: last - from }] : [];
		}),
	);

/** The tags of texts that stand one after the other in one. */
export function joinTags(
	parts: readonly { text: string; tags?: readonly Tag[] | undefined }[],
): Tag[] | undefined {
	let at = 0;
	const all = parts.flatMap(({ text, tags = [] }) => {
		const start = at;
		at += rangesIn(text).length;
		return tags.map((tag) => ({ ...tag, from: tag.from + start, to: tag.to + start }));
	});
	return inOrder(all);
}
