import { describe, expect, it } from 'vitest';
import { cellsIn } from '#lib/library/table-rows.ts';
import { withChange, withWritten, type TableChange } from './table-changes.ts';

/** Rows as they are written here: `a|b|` has three cells, and the last of them is empty. */
const rowsOf = (...texts: string[]) =>
	texts.map((text, i) => ({
		line: i + 1,
		cells: cellsIn({
			text: text.replaceAll('|', '\t'),
			words: text
				.split(/[|\s]+/)
				.flatMap((word) =>
					word ? [{ text: word, bbox: { x: 0, y: 0, w: 0, h: 0 }, certainty: 0.5 }] : [],
				),
		}),
	}));

/** What becomes of a table: its rows, each with the line that it is, and the cell that is chosen then. */
function made(texts: string[], [row, cell]: [number, number], change: TableChange, usual = 3) {
	const next = withChange(rowsOf(...texts), { row, cell }, change, usual);
	if (!next) return null;
	// The words go wherever their cell goes.
	for (const { cells } of next.rows)
		for (const { text, words } of cells)
			expect(words.map((word) => word.text)).toEqual(text.match(/\S+/g) ?? []);
	return [
		next.rows.map(
			({ line, cells }) => `${line ?? 'new'}: ${cells.map(({ text }) => text).join('|')}`,
		),
		[next.at.row, next.at.cell],
	];
}

describe('the cell that is chosen then', () => {
	it('is one that the table has, also where it is narrower than it was', () => {
		// The only row that had so many cells has one less, or is gone.
		expect(made(['a|b|c', 'd|e|f|g'], [1, 3], 'removeCell')).toEqual([
			['1: a|b|c', '2: d|e|f'],
			[1, 2],
		]);
		expect(made(['a|b|c', 'd|e|f|g', 'h|i|j'], [1, 3], 'removeRow')).toEqual([
			['1: a|b|c', '3: h|i|j'],
			[1, 2],
		]);
		// A cell that its row did not have.
		expect(made(['a|b|c|d|e', 'f|g', 'h|i|j'], [2, 4], 'joinRow', 5)).toEqual([
			['1: a|b|c|d|e', '2: f|g|h|i|j'],
			[1, 4],
		]);
	});
});

describe('the rest of a row', () => {
	it('is moved to the right, with an empty cell where it began', () => {
		expect(made(['a|b|c', 'd|e'], [1, 1], 'moveRight')).toEqual([
			['1: a|b|c', '2: d||e'],
			[1, 2],
		]);
	});

	it('takes up the empty cell at its end, where it had as many as the others', () => {
		expect(made(['a|b|'], [0, 0], 'moveRight')).toEqual([['1: |a|b'], [0, 1]]);
		expect(made(['a|b|c'], [0, 0], 'moveRight')).toEqual([['1: |a|b|c'], [0, 1]]);
		// It was too long, and is as long as it was.
		expect(made(['a|b|c|'], [0, 1], 'moveRight')).toEqual([['1: a||b|c'], [0, 2]]);
		// It was too short, and the empty cell is one that the others have, too.
		expect(made(['a|', 'b|c|d'], [0, 0], 'moveRight')).toEqual([
			['1: |a|', '2: b|c|d'],
			[0, 1],
		]);
	});

	it('is moved to the left over an empty cell, and leaves one at the end', () => {
		expect(made(['a||b'], [0, 2], 'moveLeft')).toEqual([['1: a|b|'], [0, 1]]);
		// It was too long by this one.
		expect(made(['a||b|c'], [0, 2], 'moveLeft')).toEqual([['1: a|b|c'], [0, 1]]);
	});

	it('is moved over no text, nor out of the table, and where there is nothing it stays', () => {
		expect(made(['a|b|c'], [0, 1], 'moveLeft')).toBeNull();
		expect(made(['a|b|c'], [0, 0], 'moveLeft')).toBeNull();
		expect(made(['a||'], [0, 1], 'moveRight')).toBeNull();
		// There is nothing beside the first cell.
		expect(made(['|b|c'], [0, 0], 'moveLeft')).toBeNull();
	});

	it('is nothing where the row has no such cell', () => {
		// It has more cells than usual, and another one has more than that.
		const rows = ['a|b|c|d|e|f', 'g|h|i|', 'k|l|m'];
		for (const change of ['moveRight', 'moveLeft', 'cutRow', 'splitRow', 'removeCell'] as const)
			for (const at of [4, 5]) expect(made(rows, [1, at], change), `${change} ${at}`).toBeNull();
	});

	it('is removed, from the chosen cell on, and leaves a row like the others', () => {
		expect(made(['a|b|c', 'd|e|f|x|x|x'], [1, 3], 'cutRow')).toEqual([
			['1: a|b|c', '2: d|e|f'],
			[1, 2],
		]);
		expect(made(['a|b|c', 'd|x|x|x'], [1, 1], 'cutRow')).toEqual([
			['1: a|b|c', '2: d||'],
			[1, 1],
		]);
		expect(made(['a|b|c', 'd|x'], [1, 1], 'cutRow')).toEqual([
			['1: a|b|c', '2: d|'],
			[1, 1],
		]);
		// The person is in the last cell that is left, also where another row has the one that they were in.
		expect(made(['a|b|c|d|e', 'f|g|h|i|j', 'k|l|m'], [0, 4], 'cutRow')).toEqual([
			['1: a|b|c|d', '2: f|g|h|i|j', '3: k|l|m'],
			[0, 3],
		]);
		// An empty cell is worth to be removed where it is one too many.
		expect(made(['a|b|c|', 'd|e|f'], [0, 3], 'cutRow')).toEqual([
			['1: a|b|c', '2: d|e|f'],
			[0, 2],
		]);
		expect(made(['a|b|'], [0, 2], 'cutRow')).toBeNull();
		expect(made(['a|b|c'], [0, 0], 'cutRow')).toBeNull();
	});
});

describe('a cell', () => {
	it('is removed with what is in it, and the rest of the row takes its place', () => {
		expect(made(['a|x|b|c'], [0, 1], 'removeCell')).toEqual([['1: a|b|c'], [0, 1]]);
		expect(made(['a|x|b'], [0, 1], 'removeCell')).toEqual([['1: a|b|'], [0, 1]]);
		expect(made(['a|b|x'], [0, 2], 'removeCell')).toEqual([['1: a|b|'], [0, 2]]);
		// Also an empty one, where it is one too many.
		expect(made(['a|b|c|'], [0, 3], 'removeCell')).toEqual([['1: a|b|c'], [0, 2]]);
	});

	it('is not removed where that would change nothing', () => {
		expect(made(['a|b|'], [0, 2], 'removeCell')).toBeNull();
		expect(made(['a|b|c', 'd'], [1, 1], 'removeCell')).toBeNull();
		expect(made(['a|b|c', 'd'], [1, 0], 'removeCell')).toBeNull();
	});
});

describe('a row', () => {
	it('comes above or below, with as many empty cells as the others have', () => {
		expect(made(['a|b|c', 'd|e'], [1, 1], 'rowAbove')).toEqual([
			['1: a|b|c', 'new: ||', '2: d|e'],
			[1, 1],
		]);
		expect(made(['a|b|c', 'd|e|f|g'], [1, 3], 'rowBelow')).toEqual([
			['1: a|b|c', '2: d|e|f|g', 'new: ||'],
			[2, 2],
		]);
	});

	it('is made into two, the second from the chosen cell on', () => {
		expect(made(['a|b|c|d|e|f', 'g|h|i'], [0, 3], 'splitRow')).toEqual([
			['1: a|b|c', 'new: d|e|f', '2: g|h|i'],
			[1, 0],
		]);
		expect(made(['a|b|c'], [0, 0], 'splitRow')).toBeNull();
		expect(made(['a|b|c', 'd'], [1, 1], 'splitRow')).toBeNull();
	});

	it('comes after the one above again where the two are the halves of one', () => {
		const halves = ['a|b', 'c|d', 'e|f|g|h'];
		expect(made(halves, [1, 1], 'joinRow', 4)).toEqual([
			['1: a|b|c|d', '3: e|f|g|h'],
			[0, 3],
		]);
		const [rows] = made(['a|b|c|d', 'e|f|g|h'], [0, 2], 'splitRow', 4)!;
		expect(rows).toEqual(['1: a|b', 'new: c|d', '2: e|f|g|h']);
	});

	it('is joined with the one above, cell by cell, where it is a whole one', () => {
		expect(made(['Svafvel|Zink|', 'gult||Bly', 'a|b|c'], [1, 0], 'joinRow')).toEqual([
			['1: Svafvel gult|Zink|Bly', '3: a|b|c'],
			[0, 0],
		]);
		expect(made(['a|b|c'], [0, 0], 'joinRow')).toBeNull();
	});

	it('says which one it took in, for what the model had read in that', () => {
		for (const usual of [2, 4]) {
			const next = withChange(rowsOf('a|b', 'c|d'), { row: 1, cell: 0 }, 'joinRow', usual);
			expect(next?.rows.map(({ line, joins }) => [line, joins])).toEqual([[1, 2]]);
		}
	});

	it('is removed, but for the last one of the table', () => {
		expect(made(['a|b|c', 'd|e|f'], [0, 1], 'removeRow')).toEqual([['2: d|e|f'], [0, 1]]);
		expect(made(['a|b|c', 'd|e|f'], [1, 1], 'removeRow')).toEqual([['1: a|b|c'], [0, 1]]);
		expect(made(['a|b|c'], [0, 1], 'removeRow')).toBeNull();
	});
});

describe('a column', () => {
	const table = ['Räkning', 'a|b|c', 'd|e', 'f'];

	it('comes before or after, and leaves a heading over the whole width alone', () => {
		expect(made(table, [1, 1], 'columnBefore')).toEqual([
			['1: Räkning', '2: a||b|c', '3: d||e', '4: f'],
			[1, 1],
		]);
		expect(made(table, [1, 0], 'columnAfter')).toEqual([
			['1: Räkning', '2: a||b|c', '3: d||e', '4: f'],
			[1, 1],
		]);
		expect(made(table, [1, 2], 'columnAfter')).toEqual([
			['1: Räkning', '2: a|b|c|', '3: d|e', '4: f'],
			[1, 3],
		]);
	});

	it('is removed from every row that has it', () => {
		expect(made(table, [1, 1], 'removeColumn')).toEqual([
			// A row that had columns still has.
			['1: Räkning', '2: a|c', '3: d|', '4: f'],
			[1, 1],
		]);
		expect(made(table, [1, 2], 'removeColumn')).toEqual([
			['1: Räkning', '2: a|b', '3: d|e', '4: f'],
			[1, 1],
		]);
		expect(made(table, [1, 0], 'removeColumn')).toEqual([
			['1: Räkning', '2: b|c', '3: e|', '4: f'],
			[1, 0],
		]);
		// One column makes no table.
		expect(made(['a|b', 'c|d'], [0, 0], 'removeColumn', 2)).toBeNull();
	});

	it('goes with all others that have no text in any row, and the person stays in the text they were at', () => {
		expect(made(['Räkning', '|a|| |b', '|c|||d|', '|e'], [1, 4], 'removeEmptyColumns', 5)).toEqual([
			['1: Räkning', '2: a|b', '3: c|d', '4: e|'],
			[1, 1],
		]);
		// From a column that goes, the person is in the one that takes its place.
		expect(made(['a||b', 'c||d'], [1, 1], 'removeEmptyColumns')).toEqual([
			['1: a|b', '2: c|d'],
			[1, 1],
		]);
		expect(made(['a|b', '|c'], [0, 0], 'removeEmptyColumns', 2)).toBeNull();
		// One column makes no table: an empty one stays beside it.
		expect(made(['a|||', 'b|||'], [0, 0], 'removeEmptyColumns', 4)).toEqual([
			['1: a|', '2: b|'],
			[0, 0],
		]);
		expect(made(['a|', 'b|'], [0, 0], 'removeEmptyColumns', 2)).toBeNull();
	});
});

describe('cells that were copied elsewhere', () => {
	/** What becomes of a table that they are pasted into; ` new` stands behind a row that a person has written in. */
	function pasted(texts: string[], [row, cell]: [number, number], ...copied: string[]) {
		const next = withWritten(
			rowsOf(...texts),
			{ row, cell },
			copied.map((row) => row.split('|')),
			2,
		);
		expect(next?.at ?? { row, cell }).toEqual({ row, cell });
		return (
			next?.rows.map(
				({ line, cells, isWritten }) =>
					`${line ?? 'new'}: ${cells.map(({ text }) => text).join('|')}${isWritten ? ' written' : ''}`,
			) ?? null
		);
	}

	it('go into the chosen cell and those after and below it', () => {
		expect(pasted(['a|b|c', 'd|e|f', 'g|h|i'], [1, 1], 'E|F', 'H|I')).toEqual([
			'1: a|b|c',
			'2: d|E|F written',
			'3: g|H|I written',
		]);
		// One without a text empties the cell that it comes to.
		expect(pasted(['a|b|c', 'd|e|f'], [0, 0], '|B', '')).toEqual([
			'1: |B|c written',
			'2: |e|f written',
		]);
		expect(pasted(['a|b|c'], [0, 1], ' two \n words ')).toEqual(['1: a|two words|c written']);
	});

	it('make the table larger where it has too few rows or columns, but not for cells without a text', () => {
		expect(pasted(['a|b', 'c|d'], [1, 1], 'D|E', 'F', '', 'G||', '|', '')).toEqual([
			'1: a|b',
			'2: c|D|E written',
			'new: |F written',
			'new: |',
			'new: |G written',
		]);
		// A row that is shorter than the others gets as many cells as it needs, and none where it needs none.
		expect(pasted(['a|b|c', 'd', 'e'], [1, 2], 'F', '')).toEqual([
			'1: a|b|c',
			'2: d||F written',
			'3: e',
		]);
	});

	it('are the person’s where they say something else, and say that the others are right', () => {
		const [first, second] = withWritten(rowsOf('a b|c|d'), { row: 0, cell: 0 }, [['a b', 'C']], 3)!
			.rows[0]!.cells;
		for (const cell of [first!, second!]) {
			expect(cell.isRight).toBe(true);
			expect(cell.words.map(({ certainty }) => certainty).every((sure) => sure === undefined)).toBe(
				true,
			);
		}
		expect([first, second].map((cell) => cell!.words.map(({ text }) => text))).toEqual([
			['a', 'b'],
			['C'],
		]);
		// Nothing is new where the same stands there, and nobody knows of a doubt.
		const [seen] = rowsOf('a|b');
		const cells = seen!.cells.map(({ text }) => ({ text, words: [] }));
		expect(withWritten([{ line: 1, cells }], { row: 0, cell: 0 }, [['a', 'b']], 2)).toBeNull();
	});
});
