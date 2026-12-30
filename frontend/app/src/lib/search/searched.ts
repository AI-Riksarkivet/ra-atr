/** What a filter leaves of a page for the search through all volumes, and how much there is to ask for. */
import {
	classKey,
	foundLines,
	taggedIn,
	wordsWithin,
	type Find,
	type FoundLine,
	type Range,
} from '@ra-atr/document';
import type { ImageDocument, Line } from '#lib/types.ts';
import { doubtsIn, isIn, isOfKind } from '#lib/workspace/text-filter.ts';

export type Part = Pick<ImageDocument, 'lines' | 'groups'>;

/** What of the pages is searched. */
export interface Only {
	/** Regions of these kinds (`classKey`); of every kind, where none is named. */
	readonly kinds: readonly string[];
	/** Lines in one of these states; in any, where none is named. */
	readonly states: readonly Sought[];
	/** Lines with words that are tagged as one of these; tagged or not, where none is named. */
	readonly tags: readonly string[];
}

/** What a line can be asked for by: one that is not read says nothing that could be found. */
export type Sought = 'unsure' | 'corrected';

/** How much there is of each in what is searched, whatever is asked for. */
export interface Tally {
	readonly kinds: ReadonlyMap<string, number>;
	readonly states: Readonly<Record<Sought, number>>;
	/** Of each kind of tag the words that have it. */
	readonly tags: ReadonlyMap<string, number>;
}

export const EVERYTHING: Only = { kinds: [], states: [], tags: [] };

/** Something of the pages is asked for, and not all that stands on them. */
export const isNarrow = ({ kinds, states, tags }: Only): boolean =>
	kinds.length + states.length + tags.length > 0;

/** The regions and lines of a page that are asked for. */
export function partOf(page: Part, only: Only): Part {
	const groups = page.groups.filter((group) => isOfKind(group, only));
	const ofKind = new Set(groups.flatMap(({ lineIds }) => lineIds));
	const isAsked = (line: Part['lines'][number]): boolean =>
		ofKind.has(line.id) &&
		(only.states.length === 0 || only.states.some((state) => isIn(line, state))) &&
		(only.tags.length === 0 || !!line.tags?.some(({ kind }) => only.tags.includes(kind)));
	const lines = page.lines.filter(isAsked);
	const left = new Set(lines.map(({ id }) => id));
	const inThem = groups.map((group) => ({
		...group,
		lineIds: group.lineIds.filter((id) => left.has(id)),
	}));
	return { groups: inThem.filter(({ lineIds }) => lineIds.length > 0), lines };
}

export function countOf({ groups, lines }: Part): Tally {
	const kinds = new Map<string, number>();
	for (const { blockClass, lineIds } of groups) {
		const kind = classKey(blockClass);
		if (lineIds.length > 0) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
	}
	const states = { unsure: 0, corrected: 0 };
	const tags = new Map<string, number>();
	for (const line of lines) {
		for (const state of ['unsure', 'corrected'] as const) if (isIn(line, state)) states[state]++;
		for (const { kind } of line.tags ?? []) tags.set(kind, (tags.get(kind) ?? 0) + 1);
	}
	return { kinds, states, tags };
}

/** What in a line is asked for: the words with such a tag, those that the model doubted, or all that a person changed. */
function askedIn(line: Line, { states, tags }: Only): Range[] {
	const tagged = tags.length === 0 ? [] : taggedIn(line).filter(({ kind }) => tags.includes(kind));
	if (tagged.length > 0) return tagged.map(({ range }) => range);
	const doubts = states.includes('unsure') ? doubtsIn(line) : [];
	if (doubts.length > 0) return doubts;
	return states.includes('corrected') && line.edited ? [[0, line.text.length]] : [];
}

/** Where on a page that stands which the filter asks for, for a person who has typed no word. */
export function findsOf({ groups, lines }: Part, only: Only): Find[] {
	const byId = new Map(lines.map((line) => [line.id, line]));
	return groups.flatMap(({ id, lineIds }) =>
		lineIds.flatMap((at) => {
			const line = byId.get(at);
			if (!line) return [];
			const ranges = askedIn(line, only);
			return ranges.map((range) => ({
				group: id,
				line: at,
				range,
				words: wordsWithin(line, range),
			}));
		}),
	);
}

/** The first lines that say why a page is there, where the filter alone was asked. */
export function firstLines(part: Part, only: Only, many: number): FoundLine[] {
	const found = foundLines(part, findsOf(part, only));
	if (found.length > 0) return found.slice(0, many);
	const written = part.lines.filter(({ text }) => text.trim() !== '');
	return written.slice(0, many).map(({ id, text }) => ({ id, text, ranges: [], places: [] }));
}

/** A passage that is about what was asked: its lines, with the words marked that were found in them, and all of it. */
export function passageOn(
	{ groups, lines }: Part,
	ids: readonly number[],
	marked: readonly FoundLine[],
): { lines: () => FoundLine[]; finds: () => Find[] } {
	const byId = new Map(marked.map((line) => [line.id, line]));
	const own = lines.filter(({ id, text }) => ids.includes(id) && text.trim() !== '');
	const group = groups.find(({ lineIds }) => lineIds.includes(own[0]?.id ?? NaN))?.id ?? '';
	return {
		lines: () => own.map(({ id, text }) => byId.get(id) ?? { id, text, ranges: [], places: [] }),
		finds: () =>
			own.map((line) => {
				const range: Range = [0, line.text.length];
				return { group, line: line.id, range, words: wordsWithin(line, range) };
			}),
	};
}
