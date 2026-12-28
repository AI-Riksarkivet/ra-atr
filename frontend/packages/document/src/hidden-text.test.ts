import { describe, expect, it } from 'vitest';
import { linePage, readerPage } from './fixtures.ts';
import { hiddenText } from './hidden-text.ts';
import type { Line, Page, Rect } from './page.ts';

const size = { width: 1000, height: 2000 };

/** A page of blocks as the page readers give them: a class, a rectangle or none, and lines without a place. */
function pageOf(blocks: { cls?: string; rect?: Rect; lines: string[] }[]): Page {
	const lines: Page['lines'] = [];
	const groups = blocks.map(({ cls: blockClass, rect, lines: texts }, i) => {
		const lineIds = texts.map((text) => {
			const bbox = { x: 0, y: 0, w: 0, h: 0, confidence: 0 };
			lines.push({ id: lines.length, bbox, text, confidence: 0, complete: true });
			return lines.length - 1;
		});
		return { id: `g${i}`, name: '', lineIds, collapsed: false, reader: true, blockClass, rect };
	});
	return { name: 'a.jpg', imageSize: size, groups, lines };
}
/** A word and where it stands: from where on, how wide, how far from the top and how high. */
type Placed = [word: string, x: number, w: number, y?: number, h?: number];

/** Say where the words of a line stand. One that is 0 wide has no place. */
function placed(line: Line | undefined, ...words: Placed[]): void {
	if (!line) throw new Error('no line');
	line.words = words.map(([text, x, w, y = 10, h = 20]) => ({
		text,
		bbox: { x, y, w, h: w && h },
	}));
	line.placed = true;
}
const laid = (blocks: Parameters<typeof pageOf>[0]) => hiddenText(pageOf(blocks), size);
const words = (count: number) => Array.from({ length: count }, (_, i) => `ordet${i}`).join(' ');

describe('the unseen text of a PDF', () => {
	it('stands in the line’s own box where that is known', () => {
		expect(hiddenText(linePage(), { width: 400, height: 90 }).map(({ box }) => box)).toEqual([
			{ x: 0, y: 5, w: 400, h: 40 },
			{ x: 0, y: 50, w: 400, h: 40 },
		]);
	});
	it('has a block’s lines one below the other, from edge to edge', () => {
		const rect = { x: 100, y: 400, w: 800, h: 100 };
		const lines = [
			'Kära Syster och Svåger, det var en gång',
			'en man som hade en gård vid en lång sjö',
		];
		expect(laid([{ rect, lines }])).toEqual([
			{ text: lines[0], box: { x: 100, y: 400, w: 800, h: 50 } },
			{ text: lines[1], box: { x: 100, y: 450, w: 800, h: 50 } },
		]);
	});
	it('ends a line before the edge that has far fewer letters than the fullest one', () => {
		const rect = { x: 100, y: 400, w: 800, h: 100 };
		const [, short] = laid([{ rect, lines: ['a'.repeat(40), 'b'.repeat(10)] }]);
		expect(short?.box).toEqual({ x: 100, y: 450, w: 200, h: 50 });
		const [, nearly] = laid([{ rect, lines: ['a'.repeat(40), 'b'.repeat(30)] }]);
		expect(nearly?.box.w).toBe(800);
	});
	it('breaks a paragraph that is written as one line into the rows it fills on the page', () => {
		// 100 words of 7 letters and a blank: at a row's height of 40 a letter is 14.4 wide, 55 fit the width.
		const rect = { x: 100, y: 200, w: 800, h: 600 };
		const rows = laid([{ rect, lines: [words(100)] }]);
		expect(rows.map(({ text }) => text).join(' ')).toBe(words(100));
		expect(rows.length).toBeGreaterThanOrEqual(13);
		expect(rows.length).toBeLessThanOrEqual(16);
		for (const [i, { text, box }] of rows.entries()) {
			expect(box.h).toBeCloseTo(600 / rows.length);
			expect(box.y).toBeCloseTo(200 + i * box.h);
			// Letters of a usual shape: neither pressed together nor drawn apart.
			expect(box.w / text.length / box.h).toBeGreaterThan(0.2);
			expect(box.w / text.length / box.h).toBeLessThan(0.6);
		}
	});
	it('leaves a line whole that is written densely', () => {
		// 55 letters of the usual width fit the row; these are 90.
		const rect = { x: 100, y: 200, w: 800, h: 40 };
		expect(laid([{ rect, lines: [words(11)] }])).toHaveLength(1);
		expect(laid([{ rect, lines: [words(40)] }]).length).toBeGreaterThan(1);
		// Nor is one broken that is longer than those beside it.
		const lines = Array.from({ length: 10 }, (_, i) => words(i === 4 ? 11 : 5));
		expect(laid([{ rect: { ...rect, h: 400 }, lines }])).toHaveLength(10);
	});
	it('has a table’s cells in columns, and nothing where a cell is empty', () => {
		const rect = { x: 0, y: 100, w: 900, h: 60 };
		const [name, year, olof, year2, sum] = laid([
			{ cls: 'Table', rect, lines: ['Namn\tÅr\t', 'Olof Larsson\t1882\t12'] },
		]);
		expect([name, year, olof, year2, sum].map((cell) => cell?.text)).toEqual([
			'Namn',
			'År',
			'Olof Larsson',
			'1882',
			'12',
		]);
		expect(year?.box.x).toBe(year2?.box.x);
		expect(year?.box.x).toBeGreaterThan((olof?.box.x ?? 0) + (olof?.box.w ?? 0));
		expect(sum?.box.x).toBeGreaterThan((year2?.box.x ?? 0) + (year2?.box.w ?? 0));
		expect((sum?.box.x ?? 0) + (sum?.box.w ?? 0)).toBeLessThanOrEqual(900);
		expect([name?.box.y, olof?.box.y]).toEqual([100, 130]);
	});
	it('has the rows of a table below an empty one where they stand on the page', () => {
		const rect = { x: 0, y: 100, w: 600, h: 90 };
		const table = laid([{ cls: 'Table', rect, lines: ['Namn\tÅr', '\t', 'Olof\t1882'] }]);
		expect(table.map(({ text, box }) => [text, box.y])).toEqual([
			['Namn', 100],
			['År', 100],
			['Olof', 160],
			['1882', 160],
		]);
	});
	it('has them where they belong in a table whose rows are not equally long', () => {
		const rect = { x: 0, y: 0, w: 600, h: 60 };
		const lines = ['Namn\tÅr\tSumma', 'Olof', 'Karin\t1882\t12\t½'];
		const cells = new Map(
			laid([{ cls: 'Table', rect, lines }]).map(({ text, box }) => [text, box]),
		);
		expect(cells.get('Olof')).toMatchObject({ x: 0, y: 20 });
		expect(cells.get('1882')?.x).toBe(cells.get('År')?.x);
		for (const box of cells.values())
			for (const value of Object.values(box)) expect(value).toBeGreaterThanOrEqual(0);
	});
	it('lays what nobody knows the place of over the whole page, in its order', () => {
		const rows = laid([
			{ lines: ['Rubrik'] },
			{ rect: { x: 100, y: 1500, w: 300, h: 40 }, lines: ['En ruta för sig'] },
			{ cls: 'Table', lines: ['Namn\tÅr', 'Olof\t1882'] },
			{ lines: [words(200)] },
		]);
		const placed = rows.filter(({ text }) => text === 'En ruta för sig');
		expect(placed.map(({ box }) => box)).toEqual([{ x: 100, y: 1500, w: 300, h: 40 }]);
		const all = rows.filter((row) => row !== placed[0]);
		expect(all.map(({ text }) => text).join(' ')).toBe(`Rubrik Namn År Olof 1882 ${words(200)}`);
		// One below the other, from the top of the page to its end: no two on one another.
		expect(all[0]?.box.y).toBe(0);
		for (const [i, { box }] of all.entries())
			expect(box.y + box.h).toBeCloseTo(all[i + 1]?.box.y ?? size.height);
	});
	it('has a line where nobody knows its place at its share of the block, beside those that are known', () => {
		const rect = { x: 100, y: 400, w: 800, h: 120 };
		const page = pageOf([{ rect, lines: ['Kära Syster', 'och kära Broder', 'och alla andra'] }]);
		placed(page.lines[0], ['Kära', 150, 70], ['Syster', 260, 100]);
		placed(page.lines[2], ['och', 150, 60], ['alla', 230, 70], ['andra', 320, 90]);
		expect(hiddenText(page, size).map(({ text, box }) => [text, box.x, box.y])).toEqual([
			['Kära', 150, 10],
			['Syster', 260, 10],
			['och kära Broder', 100, 440],
			['och', 150, 10],
			['alla', 230, 10],
			['andra', 320, 10],
		]);
	});
	it('has a word at its place that belongs to a block without one', () => {
		const page = pageOf([{ lines: ['Kära Syster', 'och Broder'] }]);
		placed(page.lines[0], ['Kära', 150, 70], ['Syster', 260, 100]);
		const all = hiddenText(page, size);
		expect(all.map(({ text }) => text)).toEqual(['Kära', 'Syster', 'och', 'Broder']);
		expect(all.map(({ box }) => box.x)).toEqual([150, 260, 0, 0]);
		// What is left has the whole page.
		expect(all.slice(2).map(({ box }) => [box.y, box.h])).toEqual([
			[0, 1000],
			[1000, 1000],
		]);
	});
	it('has none for a picture, and none on an empty page', () => {
		expect(laid([{ cls: 'Picture', rect: { x: 0, y: 0, w: 9, h: 9 }, lines: [] }])).toEqual([]);
		expect(laid([])).toEqual([]);
		expect(hiddenText(readerPage(), size).map(({ text }) => text)).toEqual([
			'Bref <1882>',
			'Kära Syster',
			'och Svåger',
			'afbrutet',
		]);
	});
});

describe('words that have a place', () => {
	/** Each piece of a line's text, where it begins and how wide it is. */
	const pieces = (...words: Placed[]) => {
		const rect = { x: 0, y: 1000, w: 1000, h: 40 };
		const page = pageOf([{ rect, lines: [words.map(([word]) => word).join(' ')] }]);
		placed(page.lines[0], ...words);
		return hiddenText(page, size).map(({ text, box: { x, w } }) => [text, x, w]);
	};
	const estimate = (text: string) => [[text, 0, 1000]];

	it('stand there, each for itself, on whichever row that is', () => {
		const words: Placed[] = [
			['Kära', 700, 80],
			['Syster', 800, 100],
			['och', 100, 60, 40],
			['Svåger', 180, 120, 40],
		];
		expect(pieces(...words)).toEqual(words.map(([text, x, w]) => [text, x, w]));
	});
	it('leave a blank before the next one on the row, and only there', () => {
		// A blank is at least a tenth as wide as the writing is high.
		expect(pieces(['Kära', 100, 80], ['Syster', 180, 100])).toEqual([
			['Kära', 100, 78],
			['Syster', 180, 100],
		]);
		// A low one is on the row that it stands in the middle of.
		expect(pieces(['Kära', 100, 80, 10, 60], ['och', 180, 100, 35, 10])[0]).toEqual([
			'Kära',
			100,
			74,
		]);
		expect(pieces(['Kära', 100, 80, 10, 60], ['och', 180, 100, 10, 10])[0]).toEqual([
			'Kära',
			100,
			80,
		]);
		expect(pieces(['Kära', 100, 80], ['Syster', 90, 100, 40])).toEqual([
			['Kära', 100, 80],
			['Syster', 90, 100],
		]);
	});
	it('are written together where one of them has no place, or none for itself', () => {
		expect(pieces(['Kära', 100, 80], ['min', 0, 0], ['Syster', 300, 100])).toEqual([
			['Kära min', 100, 80],
			['Syster', 300, 100],
		]);
		expect(pieces(['O', 0, 0], ['Kära', 100, 80])).toEqual([['O Kära', 100, 80]]);
		// Four letters and the blank need 14.
		expect(pieces(['Kära', 100, 80], ['Syster', 113, 100])).toEqual([['Kära Syster', 100, 113]]);
		expect(pieces(['Kära', 100, 80], ['Syster', 114, 100])).toEqual([
			['Kära', 100, 12],
			['Syster', 114, 100],
		]);
	});
	it('are as wide as their letters need, and on the page', () => {
		// Three hundredths of the writing's height for each letter would be none to tell from another.
		expect(pieces(['Landshövding', 100, 7])).toEqual([['Landshövding', 100, 36]]);
		expect(pieces(['Landshövding', 990, 7])).toEqual([['Landshövding', 964, 36]]);
	});
	it('are left to the block where most of them have no place, or they are not the line’s', () => {
		expect(pieces(['Kära', 100, 80], ['min', 0, 0], ['Syster', 0, 0])).toEqual(
			estimate('Kära min Syster'),
		);
		const rect = { x: 0, y: 1000, w: 1000, h: 40 };
		const page = pageOf([{ rect, lines: ['Kära Syster'] }]);
		placed(page.lines[0], ['Kära', 100, 80], ['lilla', 200, 80], ['Syster', 300, 80]);
		const now = () => hiddenText(page, size).map(({ text, box: { x, w } }) => [text, x, w]);
		expect(now()).toEqual(estimate('Kära Syster'));
		placed(page.lines[0], ['Kära', 100, 80], ['Syster', 300, 80]);
		expect(now()).toHaveLength(2);
		// They stand where the model looked, not on the ink.
		page.lines[0]!.placed = false;
		expect(now()).toEqual(estimate('Kära Syster'));
	});
});
