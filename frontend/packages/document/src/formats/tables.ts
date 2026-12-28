/** The tables alone, each cell in a column of its own, as a spreadsheet takes them. */
import { blockRows, isRead, writtenBlocks } from '../blocks.ts';
import type { Line, Page } from '../page.ts';
import { csvOf, type Value } from './data.ts';

/** Only a table's row has a tab in it. */
const isRow = (line: Line): boolean => line.text.includes('\t');

/** A row that is empty counts here: the rows after it have the numbers then that they have on the page. */
const isOfTable = (line: Line | undefined): line is Line =>
	line !== undefined && (isRow(line) ? line.complete : isRead(line));

/** The tables of a page as they stand on it, every row of one as long as its longest. */
export const tablesOf = (page: Page): string[][][] =>
	writtenBlocks(page, isOfTable)
		.map(blockRows)
		.filter((rows) => rows !== null);

export const hasTables = (page: Page): boolean =>
	page.lines.some((line) => isRead(line) && isRow(line));

/** The page's tables as they stand on it, and nothing else; an empty row between two. */
export const writeTables = (page: Page): string =>
	csvOf(tablesOf(page).flatMap((rows, i) => (i === 0 ? rows : [[], ...rows])));

/** The tables of several pages as one, below the names of its columns. Before a row's cells stands where it is from. */
export function tablesInRows(pages: readonly Page[]): Value[][] {
	const rows = pages.flatMap((page) =>
		tablesOf(page).flatMap((table, t) =>
			table.map((cells, r) => ({
				from: [page.pageNumber, page.part?.side, page.name, t + 1, r + 1],
				cells,
			})),
		),
	);
	const widest = rows.reduce((most, { cells }) => Math.max(most, cells.length), 0);
	const columns = Array.from({ length: widest }, (_, i) => i);
	return [
		['page', 'side', 'name', 'table', 'row', ...columns.map((i) => `column ${i + 1}`)],
		...rows.map(({ from, cells }) => [...from, ...columns.map((i) => cells[i])]),
	];
}

export const joinTables = (pages: readonly Page[]): string => csvOf(tablesInRows(pages));
