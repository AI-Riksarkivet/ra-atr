/** A line of text cut into the pieces it is shown in: its words, and what was found in it. */
import { UNSURE_WORD } from './certainty.ts';
import { isSeen, type Line } from './page.ts';
import { wordRanges, type Range } from './search.ts';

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
}

/**
 * The line in pieces: the words that can be shown on the page or were doubted, and `found`, over the rest. What a
 * person has written or seen is in no doubt.
 */
export function piecesOf(
	line: Pick<Line, 'text' | 'words' | 'placed' | 'edited' | 'checked'>,
	found: readonly Range[] = [],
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
	const ends = [0, line.text.length, ...found.flat(), ...words.flatMap(({ range }) => range)];
	const cuts = [...new Set(ends)].sort((a, b) => a - b);
	return cuts.slice(1).map((to, i) => {
		const within = ([from, end]: Range) => from <= cuts[i]! && to <= end;
		const at = found.findIndex(within);
		return {
			text: line.text.slice(cuts[i], to),
			...words.find(({ range }) => within(range))?.about,
			...(at >= 0 && { found: at }),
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
