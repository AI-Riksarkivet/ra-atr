/** What of a page's text is shown: blocks of some kinds, and of their lines those that a person asks for. */
import {
	certaintyOf,
	classKey,
	isSeen,
	UNSURE_LINE,
	UNSURE_WORD,
	wordRanges,
	type Range,
} from '@ra-atr/document';
import type { ImageDocument, Line, LineGroup, LineWord } from '#lib/types.ts';
import { holds, isOpen, OPEN, type Range as Between } from '#lib/ui/range-filter/range.ts';

/**
 * What a line asks of the person who goes through a page: the model doubted it, they changed it, they have seen to all of it, it is
 * not read. */
export type LineState = 'unsure' | 'corrected' | 'checked' | 'unread';

export interface TextFilter {
	/** Blocks of these kinds (`classKey`); of every kind, where none is named. */
	readonly kinds: readonly string[];
	/** Lines in one of these states; in any, where none is named. */
	readonly states: readonly LineState[];
	/** How sure the model was of a line (`certaintyOf`). */
	readonly certainty: Between;
	/** How long it is (`lengthOf`). */
	readonly length: Between;
}

export const ALL_TEXT: TextFilter = { kinds: [], states: [], certainty: OPEN, length: OPEN };

/** What the model doubted in a line: words, or all of it where it says no more than that; nothing a person has seen. */
export function doubtsIn(line: Line): Range[] {
	const { words = [], confidence, complete } = line;
	if (!complete || isSeen(line)) return [];
	if (words.some(({ certainty }) => certainty !== undefined)) {
		// Of most lines there is none: then nobody needs to know where the words stand in the text.
		const isDoubted = ({ certainty = 1 }: LineWord): boolean => certainty < UNSURE_WORD;
		return words.some(isDoubted) ? wordRanges(line).filter((_, i) => isDoubted(words[i])) : [];
	}
	return confidence > 0 && confidence < UNSURE_LINE ? [[0, line.text.length]] : [];
}

/** All that is so of a line: in a table's row a person may have corrected one cell, and the model doubted another. */
function statesOf(line: Line): LineState[] {
	if (!line.complete) return ['unread'];
	const isUnsure = doubtsIn(line).length > 0;
	return [
		...(isUnsure ? ['unsure' as const] : []),
		...(line.edited ? ['corrected' as const] : []),
		...(isSeen(line) && line.text.trim() !== '' ? ['checked' as const] : []),
	];
}

/** The state that a person is told first. That a line is right as it is needs no telling. */
export const stateOf = (line: Line): Exclude<LineState, 'checked'> | null =>
	statesOf(line).find((state) => state !== 'checked') ?? null;

export const isIn = (line: Line, state: LineState): boolean => statesOf(line).includes(state);

/** A line's length in characters; null for one that is not read. */
export const lengthOf = ({ complete, text }: Line): number | null =>
	complete ? text.length : null;

/** Whether the filter asks for some of the lines, whatever block they are in. */
export const asksForLines = ({ states, certainty, length }: TextFilter): boolean =>
	states.length > 0 || !isOpen(certainty) || !isOpen(length);

/** How many things the filter asks for. */
export const askedFor = ({ kinds, states, certainty, length }: TextFilter): number =>
	kinds.length + states.length + [certainty, length].filter((range) => !isOpen(range)).length;

export const isOfKind = (
	{ blockClass }: Pick<LineGroup, 'blockClass'>,
	{ kinds }: Pick<TextFilter, 'kinds'>,
): boolean => kinds.length === 0 || kinds.includes(classKey(blockClass));

/** Whether a line is one of those that are asked for; `but`: whatever is asked of this. */
export const passes = (
	line: Line,
	{ states, certainty, length }: TextFilter,
	but?: 'certainty' | 'length',
): boolean =>
	(states.length === 0 || states.some((state) => isIn(line, state))) &&
	(but === 'certainty' || holds(certainty, certaintyOf(line))) &&
	(but === 'length' || holds(length, lengthOf(line)));

/** How many of a page's lines the model was unsure of that nobody has seen to since, of those that are asked for. */
export function unsureOn(
	{ groups, lines }: Pick<ImageDocument, 'groups' | 'lines'>,
	only: TextFilter = ALL_TEXT,
): number {
	const unsure = lines.filter((line) => stateOf(line) === 'unsure' && passes(line, only));
	if (unsure.length === 0) return 0;
	const ofKind = groups.filter((group) => isOfKind(group, only));
	const asked = new Set(ofKind.flatMap(({ lineIds }) => lineIds));
	return unsure.filter(({ id }) => asked.has(id)).length;
}
