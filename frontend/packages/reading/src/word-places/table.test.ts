/** Words of drawn tables, whose cells are written in several rows, placed from the text of a page reader. */
import { describe, expect, it } from 'vitest';
import type { Rect } from '@ra-atr/document';
import { check, drawTable } from './fixtures.ts';
import { placeOnPage } from './page.ts';
import { allOf } from './steps.ts';
import { rowsOfTable } from './table.ts';

const CELLS = [
	['Socken', 'Folkmängd vid\nårets slut', 'Kronor'],
	['Berga med\nby och gård\nsamt torp', '1204', '38'],
	['Hult', '96 varaf\n12 i staden', '7'],
	['Näs och\nStrand', '310', '115'],
	['Summa', '1610', '160'],
];
const COLUMNS = [60, 460, 860];

describe('placeOnPage in a table', () => {
	it('finds the rows of each column by themselves', () => {
		const drawn = drawTable({ cells: CELLS, columns: COLUMNS });
		expect(check(drawn, placeOnPage(drawn.page, drawn.given))).toBeGreaterThan(0.8);
	});

	it('does not take its ruled lines for writing', () => {
		const drawn = drawTable({ cells: CELLS, columns: COLUMNS, ruled: true });
		expect(check(drawn, placeOnPage(drawn.page, drawn.given))).toBeGreaterThan(0.8);
	});

	it('reads headings that are light on a dark ground, over rows that are not', () => {
		const drawn = drawTable({ cells: CELLS, columns: COLUMNS, light: true });
		expect(check(drawn, placeOnPage(drawn.page, drawn.given))).toBeGreaterThan(0.8);
	});

	it('finds rows that are much farther apart than their letters ask for', () => {
		const drawn = drawTable({ cells: CELLS, columns: COLUMNS, gap: 60 });
		expect(check(drawn, placeOnPage(drawn.page, drawn.given))).toBeGreaterThan(0.8);
	});

	it('tells narrow columns apart that a model looks for in one cell of its grid', () => {
		const cells = CELLS.map(([name, , sum], i) => [name!, `${i + 1}`, `${9 - i}`, sum!]);
		const drawn = drawTable({ cells, columns: [60, 404, 444, 860] });
		expect(check(drawn, placeOnPage(drawn.page, drawn.given))).toBeGreaterThan(0.8);
	});

	it('goes by where the model looked in a hand that leaves no white between its rows', () => {
		const drawn = drawTable({ cells: CELLS, columns: COLUMNS, letter: 20, reaching: true });
		// The reader left out some rows of the cells: that is not seen on the ink.
		const unread = 'Folkmängd vid Berga med 96 varaf'.split(' ');
		const isRead = drawn.given.map(({ words }) => words.map((word) => !unread.includes(word)));
		const read = <T>(of: readonly T[] = [], line: number) => of.filter((_, k) => isRead[line]![k]);
		const lines = drawn.lines.map(({ words, boxes, outline }, i) => {
			return { words: read(words, i), boxes: read(boxes, i), outline };
		});
		const given = drawn.given.map(({ words, near, columns, block }, i) => {
			return { words: read(words, i), near: read(near, i), columns: read(columns, i), block };
		});
		// The strokes that reach down stand between the words of the next row.
		expect(check({ ...drawn, lines }, placeOnPage(drawn.page, given))).toBeGreaterThan(0.5);
	});

	it('gives nothing to a cell of such a hand that the model did not look for', () => {
		const drawn = drawTable({ cells: CELLS, columns: COLUMNS, letter: 20, reaching: true });
		const { near = [], columns = [], ...rest } = drawn.given[1]!;
		const without = near.map((rect, k) => (columns[k] === 1 ? null : rect));
		const given = drawn.given.with(1, { ...rest, near: without, columns });
		const got = placeOnPage(drawn.page, given);
		expect(got[1]!.map((box) => box === null)).toEqual(columns.map((column) => column === 1));
	});

	it('leaves the row of a line out that nothing is known of', () => {
		const drawn = drawTable({ cells: CELLS, columns: COLUMNS });
		const got = placeOnPage(drawn.page, drawn.given.toSpliced(1, 1));
		const lines = drawn.lines.toSpliced(1, 1);
		expect(check({ ...drawn, lines }, got)).toBeGreaterThan(0.8);
	});

	it('does not take the beginning of the next column for the end of a short row', () => {
		const cells = [
			['Socken', 'Kronor'],
			['Berga\nvid Strand', '38'],
			['Hult\nmed torpen', '7'],
			['Summa', '45'],
		];
		// How wide its rows are says how a cell's words are divided among them.
		const drawn = drawTable({ cells, columns: [60, 165] });
		expect(check(drawn, placeOnPage(drawn.page, drawn.given))).toBeGreaterThan(0.8);
	});

	it('finds the rows of cells that run over very many', () => {
		const long = [...CELLS, ...CELLS].map((row) => row[1]!.split('\n')[0]).join('\n');
		const cells = [1, 2].map(() => [long, long, long]);
		const drawn = drawTable({ cells, columns: COLUMNS });
		expect(check(drawn, placeOnPage(drawn.page, drawn.given))).toBeGreaterThan(0.8);
	});

	it('finds the rows of a few figures with much white between them', () => {
		const cells = Array.from({ length: 12 }, (_, i) => [`${i % 9}`, `${(i * 5) % 7}`]);
		const drawn = drawTable({ cells, columns: [60, 1000], gap: 0 });
		expect(check(drawn, placeOnPage(drawn.page, drawn.given))).toBeGreaterThan(0.8);
	});

	/** The table with one cell empty, and what a reader gives for that cell. */
	const withCell = (words: string[], near: Rect | null) => {
		const cells = CELLS.map((row, i) => (i === 2 ? [row[0]!, '', row[2]!] : row));
		const drawn = drawTable({ cells, columns: COLUMNS });
		const { near: others = [], columns = [], ...line } = drawn.given[2]!;
		const given = drawn.given.with(2, {
			...line,
			words: line.words.toSpliced(1, 0, ...words),
			near: others.toSpliced(1, 0, ...words.map(() => near)),
			columns: columns.toSpliced(1, 0, ...words.map(() => 1)),
		});
		const got = placeOnPage(drawn.page, given);
		const rest = got.with(2, got[2]!.toSpliced(1, words.length));
		return { drawn, rest, boxes: got[2]!.slice(1, 1 + words.length) };
	};

	it('leaves the other cells in their rows where the writing of one is not found', () => {
		const { drawn, rest, boxes } = withCell(['omkring', 'nittio', 'själar'], null);
		expect(check(drawn, rest)).toBeGreaterThan(0.8);
		expect(boxes).toEqual([null, null, null]);
	});

	it('shows what is no row of writing, as a dash, where the model looked for it', () => {
		const near = { x: 400, y: 200, w: 80, h: 40 };
		const { drawn, rest, boxes } = withCell(['–'], near);
		expect(check(drawn, rest)).toBeGreaterThan(0.8);
		const { x, y, w, h } = boxes[0]!;
		expect([x < 480, x + w > 400, y < 240, y + h > 200]).toEqual([true, true, true, true]);
	});
});

describe('rowsOfTable', () => {
	/** Cells of three figures, each a stroke of ink 36 pixels wide and 12 high, rows 22 apart. */
	const rect = { x: 0, y: 0, w: 400, h: 5 * 22 };
	const ink = { mask: new Uint8Array(400 * 110), width: 400, height: 110, scale: 1 };
	const cells = Array.from({ length: 10 }, (_, i) => ({ line: i >> 1, column: i % 2 }));
	const at = ({ line, column }: (typeof cells)[number]) => ({
		x: 60 + 200 * column,
		y: 5 + 22 * line,
	});
	for (const cell of cells)
		for (let y = at(cell).y; y < at(cell).y + 12; y++)
			ink.mask.fill(200, y * 400 + at(cell).x, y * 400 + at(cell).x + 36);
	const words = (text: string) =>
		cells.map((cell) => ({ ...cell, text, near: { ...at(cell), w: 24, h: 12 } }));

	it('gives no more height to wide letters than there is from one row to the next', () => {
		const { rows, clear } = allOf(rowsOfTable(rect, words('117'), 22, () => ink, 0));
		expect(clear).toBe(true);
		expect(rows.map(({ parts }) => parts.map(({ word }) => word))).toEqual(
			[0, 2, 4, 6, 8, 1, 3, 5, 7, 9].map((word) => [word]),
		);
		for (const { size } of rows) expect(size).toBeCloseTo(22, 0);
	});

	it('gives no rows where what was read is not what is written', () => {
		const other = words('117').map((word, i) => {
			return { ...word, text: i % 3 === 0 ? 'Västernorrlandsposten' : '7' };
		});
		expect(allOf(rowsOfTable(rect, other, 22, () => ink, 0))).toEqual({ rows: [], clear: true });
	});

	it('says so where there is no white between most of them', () => {
		const joined = { ...ink, mask: ink.mask.slice() };
		const join = (column: number) => {
			for (let y = 5; y < 100; y++)
				joined.mask.fill(200, y * 400 + 62 + 200 * column, y * 400 + 66 + 200 * column);
		};
		join(0);
		expect(allOf(rowsOfTable(rect, words('117'), 22, () => joined, 0)).clear).toBe(false);
		expect(allOf(rowsOfTable(rect, words('117'), 22, () => ink, 0)).clear).toBe(true);
	});
});
