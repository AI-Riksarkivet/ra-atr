/** The text of a line in the list beside the page: the field that it is corrected in, and the cells of a table's row. */
import {
	cellOfWords,
	tableRows,
	wordRanges,
	wordsAt,
	type Piece,
	type Range,
} from '@ra-atr/document';
import type { ImageDocument, Line } from '#lib/types.ts';

/** Which of a text's words a person is at who has this much of it selected; null for none, and for more than one. */
function wordAt(text: string, [from, to]: Range): number | null {
	const words = wordsAt(text);
	if (words.length === 0) return null;
	// Behind a word one is at it still: that is where it is being written.
	if (from === to)
		return Math.max(
			0,
			words.findLastIndex(([start]) => start <= from),
		);
	const first = words.findIndex(([, end]) => end > from);
	return first === words.findLastIndex(([start]) => start < to) ? first : null;
}

/** The words that were read in a line, or in one of its cells, by their places. */
function wordsReadIn(line: Pick<Line, 'text' | 'words'>, cell: number | null): number[] {
	const cells = cellOfWords(line.text);
	return wordRanges(line).flatMap((_, i) => (cell === null || cells[i] === cell ? i : []));
}

/**
 * Which of the words that were read in a line a person is at, who has this much selected in its field, or in the field of
 * its `cell`. Null where the field has more words than were read there, or fewer: nobody knows then which is which.
 */
export function wordReadAt(
	line: Pick<Line, 'text' | 'words'>,
	cell: number | null,
	value: string,
	selected: Range,
): number | null {
	const read = wordsReadIn(line, cell);
	const at = wordsAt(value).length === read.length ? wordAt(value, selected) : null;
	return at === null ? null : read[at]!;
}

/** Where one of the words that were read in a line stands in its field, or in the field of its `cell`, as `wordReadAt` has it. */
export function rangeOfWord(
	line: Pick<Line, 'text' | 'words'>,
	cell: number | null,
	value: string,
	word: number,
): Range | null {
	const read = wordsReadIn(line, cell);
	const words = wordsAt(value);
	return words.length === read.length ? (words[read.indexOf(word)] ?? null) : null;
}

/** A table, as its rows are drawn. */
export interface Table {
	/** How wide its columns are, for `grid-template-columns`. */
	columns: string;
	/** How many cells each row has. */
	cells: number;
}

/** The table that these lines are the rows of; null where they are none. */
export function tableOf(texts: readonly string[]): Table | null {
	const rows = tableRows(texts);
	return rows && { columns: columnsOf(rows), cells: rows[0].length };
}

/** How the rows of a table fit together, by their numbers of cells. */
export interface Fit {
	/** The most frequent number of them. */
	usual: number;
	/** More than half of the rows have so many. */
	isOfMost: boolean;
	least: number;
	most: number;
	/** The rows with more cells or fewer, by their ids; none that a person has found right. */
	odd: ReadonlySet<number>;
	/** There are too many of them for the table to be trusted: a model that has lost its place in one writes such rows. */
	isInDoubt: boolean;
}

/** One odd row in so many may stand in a table that is read well. */
const FEW = 4;

/** `rows`: the lines of the table. One that is a single text, as a heading over the whole width, is no row of it. */
export function fitOf(rows: readonly Pick<Line, 'id' | 'text' | 'checked'>[]): Fit {
	const widths = rows
		.map((line) => ({ line, cells: line.text.split('\t').length }))
		.filter(({ cells }) => cells > 1);
	const numbers = widths.map(({ cells }) => cells).toSorted((a, b) => a - b);
	const middle = numbers[Math.floor(numbers.length / 2)] ?? 1;
	const times = Map.groupBy(numbers, (cells) => cells);
	// Of two that are as frequent the one nearer to the middle: a model that has lost its place writes a row without end.
	const [usual, those] = [...times].toSorted(
		([a, one], [b, other]) =>
			other.length - one.length || Math.abs(a - middle) - Math.abs(b - middle),
	)[0] ?? [1, []];
	const odd = widths.filter(({ line, cells }) => cells !== usual && !line.checked);
	return {
		usual,
		isOfMost: those.length * 2 > numbers.length,
		least: numbers[0] ?? 1,
		most: numbers.at(-1) ?? 1,
		odd: new Set(odd.map(({ line }) => line.id)),
		isInDoubt: widths.length > 2 && odd.length * FEW > widths.length,
	};
}

/**
 * By table of the page: how its rows fit together. Of one that a model is still writing that says nothing, and what was
 * taken from a file no model has read.
 */
export function fitsOn({
	made,
	reads = [],
	groups,
	lines,
}: Pick<ImageDocument, 'made' | 'reads' | 'groups' | 'lines'>): Map<string, Fit> {
	if (made?.file !== undefined) return new Map();
	const underWay = new Set(
		reads.filter(({ status }) => status === 'reading').flatMap(({ groupIds }) => groupIds),
	);
	const byId = new Map(lines.map((line) => [line.id, line]));
	return new Map(
		groups.flatMap(({ id, lineIds }) => {
			const rows = lineIds.flatMap((line) => byId.get(line) ?? []);
			const isTable = !underWay.has(id) && rows.some(({ text }) => text.includes('\t'));
			return isTable ? [[id, fitOf(rows)] as const] : [];
		}),
	);
}

/** The text of each of a row's `count` cells, to be corrected. */
export const cellTexts = (text: string, count: number): string[] => {
	const cells = text.split('\t');
	return [...cells, ...Array<string>(Math.max(0, count - cells.length)).fill('')];
};

/** What was written in a cell: one stretch of text, whatever was pasted into it. */
export const cellText = (written: string): string => written.trim().replace(/\s+/g, ' ');

/** The text of the row that these are the cells of. Empty ones are not written behind a row that had only `had` cells. */
export function rowText(cells: readonly string[], had: number): string {
	const texts = cells.map(cellText);
	const last = texts.findLastIndex((text) => text !== '');
	return texts.slice(0, Math.max(had, last + 1)).join('\t');
}

/** What was written for a line that is no table's row: a tab in it would make a table of its block, and a line is one. */
export const lineText = (written: string): string => written.replace(/\r\n|[\t\r\n]/g, ' ');

/** The widest word that a cell makes room for, in figures: a wider one is broken. */
const WHOLE_WORD = 16;
/** A cell makes room for its text to be written in so many lines, up to a width in characters. */
const FEW_LINES = 2;
const WIDE = 20;
/** The most that a column asks for of the room that is left: one long remark among short figures does not get it all. */
const SHARE = 40;

/** How wide letters are in the app's font, bold ones too: so many figures at most. The first that fits holds. */
const WIDTHS: readonly [RegExp, number][] = [
	[/[mwMWæÆ@%½—]/, 1.6],
	[/[fijlrtI.,:;'’()/-]/, 0.75],
	[/\p{Lu}/u, 1.2],
	[/./s, 1],
];
const known = new Map<string, number>();

/** How many figures a word is as wide as, at most. */
function wide(word: string): number {
	let sum = 0;
	for (const letter of word) {
		const width = known.get(letter) ?? WIDTHS.find(([which]) => which.test(letter))![1];
		known.set(letter, width);
		sum += width;
	}
	return sum;
}

/** The figures that a cell has to be wide, at least. */
function leastOf(text: string): number {
	const word = Math.ceil(Math.max(...text.split(/\s/).map(wide)));
	const fewLines = Math.ceil(text.length / FEW_LINES);
	return Math.max(3, Math.min(word, WHOLE_WORD), Math.min(fewLines, WIDE));
}

/** The width of so many figures, with what a cell has round them (`px-2` and its line). */
const widthOf = (figures: number): string => `calc(${figures}ch + 1rem + 1px)`;

/** The least width of a cell that stands by itself. */
export const leastWidth = (cell: readonly Piece[]): string =>
	widthOf(leastOf(cell.map(({ text }) => text).join('')));

/**
 * Columns for a table's rows: each as wide as what stands in it asks for, and wide enough for each of its cells. A table
 * for which there is not enough room is wider than its list, which moves it sideways.
 */
function columnsOf(rows: readonly (readonly string[])[]): string {
	return rows[0]
		.map((_, column) => {
			const cells = rows.map((row) => row[column]);
			const longest = Math.max(3, ...cells.map(({ length }) => length));
			const least = Math.max(...cells.map(leastOf));
			return `minmax(${widthOf(least)}, ${Math.min(longest, SHARE)}fr)`;
		})
		.join(' ');
}
