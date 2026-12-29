/** A line of text cut into the pieces it is shown in: its words, what was found in it, and what another text has otherwise. */
import { UNSURE_WORD } from './certainty.ts';
import type { Apart } from './compare/compare.ts';
import { isSeen, type Line } from './page.ts';
import { wordRanges, type Range } from './search.ts';
import { taggedIn, type Tag } from './tags.ts';

export interface Piece {
	text: string;
	/** The word it is, or a part of, by its place in the line's `words`. */
	word?: number;
	/** The word stands in a known place on the page. */
	placed?: boolean;
	/** How sure the model was of the word, where that is little: 0 to 1. */
	unsure?: number;
	/** It lies in this one of the ranges that were given. */
	found?: number;
	/** A person has said what it names: the kind of the tag. */
	tag?: string;
	/** A model takes it for a name of this kind, and nobody has said yet whether it is one. */
	suggested?: string;
	/** It is of a word that the other text has otherwise; `letters`: these letters of it are others there. */
	apart?: 'word' | 'letters';
}

/**
 * The line in pieces: the words that can be shown on the page or were doubted, `found`, and what another text has
 * otherwise (`apart`), over the rest. What a person has written or seen is in no doubt.
 */
export function piecesOf(
	line: Pick<Line, 'text' | 'read' | 'words' | 'placed' | 'edited' | 'partly' | 'checked' | 'tags'>,
	found: readonly Range[] = [],
	apart: readonly Apart[] = [],
	suggested: readonly Tag[] = [],
): Piece[] {
	const isSure = isSeen(line);
	const words = wordRanges(line).flatMap((range, word) => {
		const { bbox, certainty = 1 } = line.words![word]!;
		const about = {
			word,
			...(line.placed && bbox.w > 0 && { placed: true }),
			...(!isSure && certainty < UNSURE_WORD && { unsure: certainty }),
		};
		return about.placed || about.unsure !== undefined ? [{ range, about }] : [];
	});
	const tagged = taggedIn(line);
	const maybe = taggedIn({ text: line.text, tags: suggested });
	const marked = [...found, ...[...words, ...tagged, ...maybe].map(({ range }) => range)];
	for (const { range, letters } of apart) marked.push(range, ...letters);
	const cuts = [...new Set([0, line.text.length, ...marked.flat()])].sort((a, b) => a - b);
	return cuts.slice(1).map((to, i) => {
		const within = ([from, end]: Range) => from <= cuts[i]! && to <= end;
		const at = found.findIndex(within);
		const tag = tagged.find(({ range }) => within(range))?.kind;
		const name = maybe.find(({ range }) => within(range))?.kind;
		const word = apart.find(({ range }) => within(range));
		return {
			text: line.text.slice(cuts[i], to),
			...words.find(({ range }) => within(range))?.about,
			...(at >= 0 && { found: at }),
			...(tag && { tag }),
			...(name && { suggested: name }),
			...(word && { apart: word.letters.some(within) ? 'letters' : 'word' }),
		};
	});
}

/** What stands in each of a row's `count` cells: the last ones of a short row are empty. */
export function cellsOf(pieces: readonly Piece[], count = 0): Piece[][] {
	const cells: Piece[][] = [[]];
	for (const piece of pieces)
		piece.text.split('\t').forEach((text, i) => {
			if (i > 0) cells.push([]);
			if (text) cells.at(-1)!.push({ ...piece, text });
		});
	while (cells.length < count) cells.push([]);
	return cells;
}
