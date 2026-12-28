/**
 * A model that has run away: from some point on it says the same again and again, up to the most it may write. A line
 * with a row of dots to a sum sets off MiniCPM-OCR that way, and handwriting that it cannot read many a model for pages.
 * What it repeats is on the page once, if at all.
 *
 * Only a text that did not end by itself is to be cut: a clerk may well write "dito dito dito".
 */
import { MOST_CELLS } from './tables.ts';

/** The longest piece that is looked for, in characters, and the fewest that all its copies together have. */
const LONGEST = 1000;
const LEAST = 10;
/** So many copies at the end of a text that was cut short are a loop. */
const COPIES = 3;
/** So many tell one while a line is still written: more than it has, and early enough to save the waiting. */
const RUN_AWAY = 11;
/**
 * And on a page so many, with so many characters together. A table may well have forty rows alike, and more where they
 * are empty, so of marks and figures alone it takes more.
 */
const PAGE_COPIES = 6;
const PAGE_LETTERS = 3000;
const PAGE_MARKS = 8000;

/** Where the first copy of what the text ends in begins and ends, or null: it does not end in so many copies. */
function firstCopy(
	text: string,
	copies: number,
	least = LEAST,
): { from: number; to: number } | null {
	/** The pieces that the text ends in several copies of, but too few, and how long these are together. */
	const known: { size: number; length: number }[] = [];
	for (let size = 1; size <= Math.min(LONGEST, text.length / copies); size++) {
		// Two or three of such a piece begin again just where it does. A long run of blanks would be gone through anew for
		// each number of them.
		if (known.some((one) => size % one.size === 0 && size < one.length)) continue;
		let from = text.length - size;
		while (text[from - 1] === text[from - 1 + size]) from--;
		const length = text.length - from;
		if (length >= Math.max(least, size * copies)) return { from, to: from + size };
		if (length >= 2 * size) known.push({ size, length });
	}
	return null;
}

/** Whether the model that is writing this line has run away. */
export const hasRunAway = (text: string): boolean => firstCopy(text, RUN_AWAY) !== null;

/**
 * How many cells the row has that is being written, in whichever way the model writes tables. In JSON a line ends with the
 * two signs `\\n`.
 */
function cellsBegun(text: string): number {
	const after = (marks: readonly string[], cell: RegExp): number => {
		const from = Math.max(0, ...marks.map((mark) => text.lastIndexOf(mark)));
		return text.slice(from).match(cell)?.length ?? 0;
	};
	const table = text.lastIndexOf('\\begin{tabular');
	// Anywhere else `&` is a word.
	const isInTable = table >= 0 && !text.includes('\\end{tabular', table);
	return Math.max(
		isInTable ? after(['\\begin{tabular', '\\\\'], /&/g) : 0,
		after(['<tr'], /<t[dh]\b/g),
		after(['<nl>'], /<(?:[felux]cel|[cr]hed)>/g),
		// A bar stands before the first cell, too. Those of a mark such as `<|Text|>` are none.
		after(['\n', '\\n'], /(?<!<)\|(?!>)/g) - 1,
	);
}

/** Whether the model that is writing this page has. */
export function hasRunAwayOnPage(text: string): boolean {
	// Its cells need not be alike: it has lost its place in the table.
	if (cellsBegun(text) > MOST_CELLS) return true;
	const copy = firstCopy(text, PAGE_COPIES, PAGE_LETTERS);
	if (!copy) return false;
	const says = text.slice(copy.from, copy.to).replace(/^[^<>]*>|<[^<>]*>?/g, '');
	return /\p{L}{2}/u.test(says) || firstCopy(text, PAGE_COPIES, PAGE_MARKS) !== null;
}

/** How much of a text that was cut short is to be kept: all of it, or up to the end of a loop's first copy. */
export function keptOf(text: string): number {
	const first = firstCopy(text.trimEnd(), COPIES);
	if (!first) return text.length;
	// "Johan an an an": the end of a name is no copy of the word that is repeated.
	const inside = /\S$/.test(text.slice(0, first.from));
	const space = text.slice(first.from, first.to).search(/\s/);
	return first.to + (inside ? Math.max(space, 0) : 0);
}
