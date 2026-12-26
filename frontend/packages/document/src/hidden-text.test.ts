import { describe, expect, it } from 'vitest';
import { linePage, readerPage } from './fixtures.ts';
import { hiddenText } from './hidden-text.ts';
import type { Page, Rect } from './page.ts';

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
