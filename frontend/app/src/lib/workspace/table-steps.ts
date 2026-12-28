/** The way from cell to cell through a table that has the window to itself. */

/** A cell by its place, both from 0. */
export interface Spot {
	row: number;
	cell: number;
}

export type Way =
	| 'left'
	| 'right'
	| 'up'
	| 'down'
	/** The cell after this one, and from a row's last the first of the row below. */
	| 'next'
	| 'before'
	| 'rowStart'
	| 'rowEnd'
	| 'start'
	| 'end';

/**
 * The cell that one comes to. Null where the table has none: only `next` and `before` lead out of it, the others end at
 * its edge. `by`: how many rows up or down.
 */
export function stepIn(
	{ rows, cells }: { rows: number; cells: number },
	from: Spot | null,
	way: Way,
	by = 1,
): Spot | null {
	if (rows === 0 || cells === 0) return null;
	if (!from) return { row: 0, cell: 0 };
	const { row, cell } = from;
	if (way === 'next' || way === 'before') {
		const to = row * cells + cell + (way === 'next' ? 1 : -1);
		return to < 0 || to >= rows * cells ? null : { row: Math.floor(to / cells), cell: to % cells };
	}
	const [last, lastRow] = [cells - 1, rows - 1];
	return {
		left: { row, cell: Math.max(0, cell - 1) },
		right: { row, cell: Math.min(last, cell + 1) },
		up: { row: Math.max(0, row - by), cell },
		down: { row: Math.min(lastRow, row + by), cell },
		rowStart: { row, cell: 0 },
		rowEnd: { row, cell: last },
		start: { row: 0, cell: 0 },
		end: { row: lastRow, cell: last },
	}[way];
}
