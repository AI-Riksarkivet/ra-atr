/**
 * What a person can change in how a table is built, from the cell that is chosen on. A model that leaves a cell out, or
 * writes one too many, has the rest of the row in the wrong columns, and one that misses the end of a row makes one of
 * two. The words of a cell go along with it: what is known of them, and where they stand on the page.
 */
import { joinTags } from '@ra-atr/document';
import { cellsFor, foundRight, hasText, type Cell, type Row } from '#lib/library/table-rows.ts';
import { cellText } from './pieces.ts';
import type { Spot } from './table-steps.ts';

interface Changed {
	rows: readonly Row[];
	/** The cell that is chosen then. */
	at: Spot;
}

export type TableChange =
	/** The chosen cell and those after it. */
	| 'moveRight'
	| 'moveLeft'
	| 'removeCell'
	/** Remove the chosen cell and those after it. */
	| 'cutRow'
	/** Begin a row of its own with the chosen cell. */
	| 'splitRow'
	/** Join the row with the one above: end to end where they are the halves of one, else cell by cell. */
	| 'joinRow'
	| 'rowAbove'
	| 'rowBelow'
	| 'removeRow'
	| 'columnBefore'
	| 'columnAfter'
	| 'removeColumn'
	/** Remove every column that has no text in any row. */
	| 'removeEmptyColumns';

const EMPTY: Cell = { text: '', words: [] };
const isEmpty = (cell: Cell | undefined): boolean => cell?.text.trim() === '';
/** One with a single cell is a heading over the whole width, or a line between two parts of the table. */
const hasColumns = ({ cells }: Row): boolean => cells.length > 1;

/** With empty cells at its end, so that it has that many. */
const atLeast = (cells: readonly Cell[], many: number): readonly Cell[] => [
	...cells,
	...Array<Cell>(Math.max(0, many - cells.length)).fill(EMPTY),
];

const joined = (above: Cell = EMPTY, below: Cell = EMPTY): Cell => {
	const both = [above, below].filter(hasText);
	return {
		text: both.map(({ text }) => text).join(' '),
		words: both.flatMap(({ words }) => words),
		tags: joinTags(both),
		isRight: both.every(({ isRight }) => isRight),
	};
};

/** How many cells the longest row has. */
const mostIn = (rows: readonly Row[]): number =>
	rows.reduce((most, { cells }) => Math.max(most, cells.length), 0);

/**
 * The columns without a text in any row, from 0. A table has two at least: where only one has a text, the first of the
 * empty ones is none of these.
 */
export function emptyColumns(rows: readonly Row[]): number[] {
	const all = mostIn(rows);
	const table = rows.filter(hasColumns);
	const empty = Array.from({ length: all }, (_, i) => i).filter((i) =>
		table.every(({ cells }) => !cells[i] || isEmpty(cells[i])),
	);
	return empty.slice(Math.max(0, empty.length - Math.max(0, all - 2)));
}

/** The table once that is changed at the chosen cell; null where it cannot be, or would change nothing. */
export function withChange(...asked: Parameters<typeof changedAt>): Changed | null {
	const changed = changedAt(...asked);
	if (!changed) return null;
	const { rows, at } = changed;
	// The chosen cell may have been one that this row alone had, or that its row did not have.
	return { rows, at: { ...at, cell: Math.min(at.cell, mostIn(rows) - 1) } };
}

function changedAt(
	rows: readonly Row[],
	{ row, cell }: Spot,
	change: TableChange,
	/** How many cells a row of the table has, as a rule. */
	usual: number,
): Changed | null {
	const chosen = rows[row];
	if (!chosen) return null;
	const { cells } = chosen;
	const has = cell < cells.length;
	const rest = cells.slice(cell);
	/** Without the rest of it the row would be as it is: it has no text there, and no more cells than the others. */
	const isSpare = cells.length <= usual && rest.every(isEmpty);

	/** The chosen row with these cells instead. */
	const withCells = (now: readonly Cell[], to: number): Changed => ({
		rows: rows.with(row, { ...chosen, cells: now }),
		at: { row, cell: to },
	});
	/** It gives up a cell, and has an empty one at its end instead, unless it had more than the others. */
	const without = (one: number, to: number): Changed =>
		withCells(atLeast(cells.toSpliced(one, 1), Math.min(cells.length, usual)), to);
	const withRow = (at: number): Changed => ({
		rows: rows.toSpliced(at, 0, { line: null, cells: atLeast([], usual) }),
		at: { row: at, cell: Math.min(cell, usual - 1) },
	});
	const withColumn = (at: number): Changed => ({
		rows: rows.map((each) =>
			hasColumns(each) && each.cells.length > cell
				? { ...each, cells: each.cells.toSpliced(at, 0, EMPTY) }
				: each,
		),
		at: { row, cell: at },
	});

	switch (change) {
		case 'moveRight': {
			if (rest.every(isEmpty)) return null;
			const moved = cells.toSpliced(cell, 0, EMPTY);
			// What is pushed takes up an empty cell at the end, where the row is as long as the others.
			const isTaken = cells.length >= usual && isEmpty(cells.at(-1));
			return withCells(isTaken ? moved.slice(0, -1) : moved, cell + 1);
		}
		case 'moveLeft':
			return has && isEmpty(cells[cell - 1]) ? without(cell - 1, cell - 1) : null;
		case 'removeCell':
			return has && hasColumns(chosen) && !isSpare ? without(cell, cell) : null;
		case 'cutRow': {
			if (!has || cell === 0 || isSpare) return null;
			const left = atLeast(cells.slice(0, cell), Math.min(cells.length, usual));
			return withCells(left, Math.min(cell, left.length - 1));
		}
		case 'splitRow':
			if (!has || cell === 0) return null;
			return {
				rows: rows.toSpliced(
					row,
					1,
					{ ...chosen, cells: cells.slice(0, cell) },
					{ line: null, cells: rest },
				),
				at: { row: row + 1, cell: 0 },
			};
		case 'joinRow': {
			const above = rows[row - 1];
			if (!above) return null;
			const before = above.cells.length;
			// Both together have no more cells than one row of the table: they are the halves of one.
			const isHalf = before + cells.length <= usual;
			const both = isHalf
				? [...above.cells, ...cells]
				: Array.from({ length: Math.max(before, cells.length) }, (_, i) =>
						joined(above.cells[i], cells[i]),
					);
			return {
				rows: rows.toSpliced(row - 1, 2, { ...above, cells: both, joins: chosen.line }),
				at: { row: row - 1, cell: isHalf ? before + cell : cell },
			};
		}
		case 'rowAbove':
			return withRow(row);
		case 'rowBelow':
			return withRow(row + 1);
		case 'removeRow':
			if (rows.length === 1) return null;
			return { rows: rows.toSpliced(row, 1), at: { row: Math.min(row, rows.length - 2), cell } };
		case 'columnBefore':
			return withColumn(cell);
		case 'columnAfter':
			return withColumn(cell + 1);
		case 'removeColumn': {
			// One column makes no table.
			if (mostIn(rows) <= 2) return null;
			return {
				rows: rows.map((each) =>
					hasColumns(each) ? { ...each, cells: atLeast(each.cells.toSpliced(cell, 1), 2) } : each,
				),
				at: { row, cell },
			};
		}
		case 'removeEmptyColumns': {
			const empty = new Set(emptyColumns(rows));
			if (empty.size === 0) return null;
			return {
				rows: rows.map((each) =>
					hasColumns(each)
						? {
								...each,
								cells: atLeast(
									each.cells.filter((_, i) => !empty.has(i)),
									2,
								),
							}
						: each,
				),
				at: { row, cell: cell - [...empty].filter((i) => i < cell).length },
			};
		}
	}
}

/** The cell once a person has this in it: theirs where it says something else, and otherwise right as it is. */
function writtenCell(cell: Cell, text: string): Cell {
	const own =
		text === cellText(cell.text)
			? foundRight(cell)
			: cellsFor({ ...cell, words: [...cell.words] }, text)[0]!;
	return own ? { ...own, isRight: true } : cell;
}

/** The row with these texts in its cells from that one on. */
function writtenIn(row: Row, from: number, texts: readonly string[]): Row {
	const end = from + texts.length;
	// It needs no more cells for those without a text.
	const last = texts.findLastIndex((text) => cellText(text) !== '');
	const cells = atLeast(row.cells, last < 0 ? 0 : from + last + 1).map((cell, i) =>
		i >= from && i < end ? writtenCell(cell, cellText(texts[i - from]!)) : cell,
	);
	const isSame =
		cells.length === row.cells.length && cells.every((cell, i) => cell === row.cells[i]);
	return isSame ? row : { ...row, cells, isWritten: true };
}

/**
 * The table once these texts are written in it from that cell on, to the right and down, as in a spreadsheet: `texts` has
 * them row by row. It gets rows and columns where it has too few, but none for texts that are empty. Null where that
 * would change nothing.
 */
export function withWritten(
	rows: readonly Row[],
	at: Spot,
	texts: readonly (readonly string[])[],
	/** How many cells a row of the table has, as a rule. */
	usual: number,
): Changed | null {
	const last = texts.findLastIndex((row) => row.some((text) => cellText(text) !== ''));
	const more = Math.max(0, at.row + last + 1 - rows.length);
	const all = [...rows, ...Array<Row>(more).fill({ line: null, cells: atLeast([], usual) })];
	const written = all.map((row, i) => {
		const own = texts[i - at.row];
		return own ? writtenIn(row, at.cell, own) : row;
	});
	return written.some((row, i) => row !== rows[i]) ? { rows: written, at } : null;
}
