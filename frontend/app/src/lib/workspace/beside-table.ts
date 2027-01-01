/** How a page and a large table share the window: beside each other, or the page above a table that needs the width. */
import type { Rect } from '@ra-atr/document';

/** The numbers of the rows, and what a cell has round its text and is at the most (`TableGrid.svelte`); CSS pixels. */
const NUMBERS = 54;
const ROUND = 17;
const LEAST_CELL = 32;
const MOST_CELL = 401;
/** A letter at the size of the cells, a little more than most. */
const LETTER = 7.8;
/** The bar that the table scrolls by. */
const SCROLL = 20;

/** Less than this share of the window, and a row of the page cannot be read beside the table. */
const LEAST_PAGE = 0.35;
/** A table of few short columns still has room for its search. */
const LEAST_TABLE = 360;

/** How wide a table is with every row on as few lines as it can have, about; its rows have a tab between two cells. */
export function tableWidth(rows: readonly string[]): number {
	const longest: number[] = [];
	for (const row of rows)
		for (const [i, text] of row.split('\t').entries())
			longest[i] = Math.max(longest[i] ?? 0, text.length);
	const wide = (letters: number): number =>
		Math.min(MOST_CELL, Math.max(LEAST_CELL, letters * LETTER + ROUND));
	return Math.ceil(longest.reduce((sum, letters) => sum + wide(letters), NUMBERS + SCROLL));
}

/** The width that the page has beside a table this wide; null where it has to be above it. */
export function pageBeside(table: number, room: number): number | null {
	const left = room - Math.max(table, LEAST_TABLE);
	return left < LEAST_PAGE * room ? null : left;
}

/**
 * About where the writing of a row lies in a table of which only the whole is known: the rows are taken to be equally
 * high, and the writing to be half as high as its row. By its height it is told how near the page has to be.
 */
export function rowIn({ x, y, w, h }: Rect, row: number, rows: number): Rect {
	const high = h / rows;
	return { x, y: y + (row + 0.25) * high, w, h: high / 2 };
}
