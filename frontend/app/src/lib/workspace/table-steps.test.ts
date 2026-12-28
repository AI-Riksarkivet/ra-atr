import { describe, expect, it } from 'vitest';
import { stepIn, type Way } from './table-steps.ts';

describe('the way through a table of three rows with four cells', () => {
	const from =
		(row: number, cell: number) =>
		(way: Way, rows?: number): [number, number] | null => {
			const to = stepIn({ rows: 3, cells: 4 }, { row, cell }, way, rows);
			return to && [to.row, to.cell];
		};

	it('goes to the cell beside, above or below, and no further than the edge', () => {
		const middle = from(1, 1);
		expect([middle('left'), middle('right'), middle('up'), middle('down')]).toEqual([
			[1, 0],
			[1, 2],
			[0, 1],
			[2, 1],
		]);
		const first = from(0, 0);
		expect([first('left'), first('up')]).toEqual([
			[0, 0],
			[0, 0],
		]);
		const last = from(2, 3);
		expect([last('right'), last('down')]).toEqual([
			[2, 3],
			[2, 3],
		]);
	});

	it('goes on from the end of a row to the next one, and out of the table after its last cell', () => {
		expect([from(0, 1)('next'), from(0, 3)('next'), from(2, 3)('next')]).toEqual([
			[0, 2],
			[1, 0],
			null,
		]);
		const back = [from(1, 2), from(1, 0), from(0, 1), from(0, 0)].map((step) => step('before'));
		expect(back).toEqual([[1, 1], [0, 3], [0, 0], null]);
	});

	it('goes to both ends of the row, and of the table', () => {
		const middle = from(1, 1);
		expect([middle('rowStart'), middle('rowEnd'), middle('start'), middle('end')]).toEqual([
			[1, 0],
			[1, 3],
			[0, 0],
			[2, 3],
		]);
	});

	it('goes as many rows up or down as are in view', () => {
		expect([from(2, 1)('up', 2), from(0, 1)('down', 2), from(1, 1)('down', 20)]).toEqual([
			[0, 1],
			[2, 1],
			[2, 1],
		]);
	});
});

it('begins at the first cell where none is chosen, whichever way it is to go', () => {
	const size = { rows: 3, cells: 4 };
	for (const way of ['down', 'right', 'next', 'end'] as const)
		expect(stepIn(size, null, way)).toEqual({ row: 0, cell: 0 });
	for (const [rows, cells] of [
		[0, 0],
		[0, 4],
		[3, 0],
	])
		expect(stepIn({ rows: rows!, cells: cells! }, null, 'down')).toBeNull();
});
