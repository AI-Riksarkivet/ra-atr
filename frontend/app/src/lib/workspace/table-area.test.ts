import { expect, it } from 'vitest';
import { areaOf, holds, sizeOf } from './table-area.ts';

it('lies between two cells, whichever of them was chosen first', () => {
	const area = { top: 1, bottom: 3, left: 0, right: 2 };
	expect(areaOf({ row: 1, cell: 2 }, { row: 3, cell: 0 })).toEqual(area);
	expect(areaOf({ row: 3, cell: 0 }, { row: 1, cell: 2 })).toEqual(area);
	expect(sizeOf(area)).toEqual({ rows: 3, columns: 3 });
});

it('holds the cells at its edges, and none beside them', () => {
	const area = areaOf({ row: 1, cell: 1 }, { row: 2, cell: 1 });
	expect([holds(area, { row: 1, cell: 1 }), holds(area, { row: 2, cell: 1 })]).toEqual([
		true,
		true,
	]);
	const beside = [
		{ row: 0, cell: 1 },
		{ row: 3, cell: 1 },
		{ row: 1, cell: 0 },
		{ row: 1, cell: 2 },
	];
	expect(beside.some((spot) => holds(area, spot))).toBe(false);
});
