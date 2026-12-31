/** Several cells of a table that are chosen at once: all in the rectangle between two of them. */
import type { Spot } from './table-steps.ts';

/** Its edges, each by its row or column from 0; these are in it. */
export interface Area {
	top: number;
	bottom: number;
	left: number;
	right: number;
}

export const areaOf = (a: Spot, b: Spot): Area => ({
	top: Math.min(a.row, b.row),
	bottom: Math.max(a.row, b.row),
	left: Math.min(a.cell, b.cell),
	right: Math.max(a.cell, b.cell),
});

export const holds = ({ top, bottom, left, right }: Area, { row, cell }: Spot): boolean =>
	top <= row && row <= bottom && left <= cell && cell <= right;

export const sizeOf = ({ top, bottom, left, right }: Area): { rows: number; columns: number } => ({
	rows: bottom - top + 1,
	columns: right - left + 1,
});
