/** Whether lines are the cells of a table, by where a model looked while it wrote them. */
import { describe, expect, it } from 'vitest';
import { lostWords, standInColumns } from './columns.ts';
import type { Line } from './page.ts';

const SPOT: [number, number] = [80, 20];

/** A line whose words were looked for at these places: the middle of each. */
const line = (y: number, ...xs: number[]): Pick<Line, 'text' | 'words'> => ({
	text: xs.map(() => 'ord').join(' '),
	words: xs.map((x) => ({
		text: 'ord',
		bbox: { x: 0, y: 0, w: 0, h: 0 },
		looked: { spot: SPOT, at: Float32Array.of(x - 10, y, 0.5, x + 10, y, 0.5) },
	})),
});
/** So many rows of cells, each cell a line of its own. */
const cells = (rows: number, ...xs: number[]) =>
	Array.from({ length: rows }, (_, row) => xs.map((x) => line(row * 60, x))).flat();
const prose = (rows: number) =>
	Array.from({ length: rows }, (_, row) => line(row * 60, 100, 300, 500, 700));

describe('the cells of a table that came as lines', () => {
	it('stand beside each other, row by row', () => {
		expect(standInColumns(cells(4, 100, 400, 700))).toBe(true);
		expect(standInColumns(cells(6, 100, 700))).toBe(true);
	});

	it('are known below a heading, too, and where the hand slopes', () => {
		const sloping = cells(5, 100, 400, 700).map((cell, i) =>
			line(Math.floor(i / 3) * 60 + (i % 3) * 6, [100, 400, 700][i % 3]!),
		);
		expect(standInColumns([line(-120, 200, 400), line(-60, 300), ...sloping])).toBe(true);
	});

	it('are known where the model glanced elsewhere, too: at the head of the page and at the next rows', () => {
		const blurred = cells(7, 100, 700).map(({ text, words = [] }, i) => ({
			text,
			words: words.map((word) => {
				const [x, y] = [[100, 700][i % 2]!, (i >> 1) * 60];
				const at = Float32Array.of(x, y + (i % 2) * 90, 0.4, 400, 0, 0.15, x, y + 60, 0.2);
				return { ...word, looked: { spot: SPOT, at } };
			}),
		}));
		expect(standInColumns(blurred)).toBe(true);
	});

	it('are known in a ledger, whose entries run over several lines before the sum beside them', () => {
		const entry = (y: number) => [
			...prose(4).map((_, i) => line(y + i * 60, 100, 300)),
			line(y, 700),
		];
		expect(standInColumns([0, 300, 600, 900].flatMap(entry))).toBe(true);
	});

	it('are not seen where nothing says where the model looked', () => {
		const bare = cells(5, 100, 400, 700).map(({ text }) => ({ text, words: [] }));
		expect(standInColumns(bare)).toBe(false);
	});
});

describe('running text', () => {
	it('stands in lines below each other', () => {
		expect(standInColumns(prose(20))).toBe(false);
		expect(standInColumns([])).toBe(false);
	});

	it('is no table for two lines that stand beside each other, as a date and a place do', () => {
		expect(standInColumns([line(0, 100), line(0, 700), ...prose(10)])).toBe(false);
	});

	it('is no table where it is written in two columns, one read after the other', () => {
		const left = Array.from({ length: 8 }, (_, row) => line(row * 60, 100, 250));
		const right = Array.from({ length: 8 }, (_, row) => line(row * 60, 600, 750));
		expect(standInColumns([...left, ...right])).toBe(false);
	});
});

describe('the words of lines that are missing in the table that took their place', () => {
	const lines = ['Israel Dahlbo', 'wäl', 'Swenska', 'Gertrud Bonde', 'wäl', 'Do:'];

	it('are none where each has a cell, in whatever order', () => {
		expect(lostWords(lines, ['Israel Dahlbo\twäl\tSwenska', 'Gertrud Bonde\tDo:\twäl'])).toEqual({
			lost: 0,
			of: 8,
		});
	});

	it('are counted, each as often as it stood there', () => {
		expect(lostWords(lines, ['Israel Dahlbo\twäl', 'Gertrud Bonde\t']).lost).toBe(3);
	});

	it('are not those that are read a little otherwise, nor those that a line had broken in two', () => {
		expect(lostWords(['Räby Sockn', 'be¬', 'tala'], ['Råby Sockn.\tbetala'])).toEqual({
			lost: 0,
			of: 3,
		});
		expect(lostWords(['1848', '12'], ['1849\t12']).lost).toBe(1);
	});
});
