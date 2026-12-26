import { describe, expect, it } from 'vitest';
import { draw, TEXT } from './fixtures.ts';
import { inkOf } from './ink.ts';
import { rowsIn, slopeOfRows } from './rows.ts';
import { allOf } from './steps.ts';

/** Rows 48 pixels apart, the first one's middle at 100. */
const print = { y: 100, pitch: 48 };
const block = { x: 50, y: 70, w: 1100, h: 5 * 48 + 20 };

describe('rowsIn', () => {
	it('finds the rows of print, each from its first letter to its last', () => {
		const { page, lines } = draw({ ...print, slope: 0.02 });
		const ink = inkOf(page, print.pitch);
		const slope = allOf(slopeOfRows(ink, [block]));
		expect(slope).toBeCloseTo(0.02, 2);
		const { strips, apart, clear } = rowsIn(ink, block, 40, slope);
		expect(strips).toHaveLength(TEXT.length);
		expect(apart).toBeCloseTo(print.pitch, -1);
		expect(clear).toBe(true);
		strips.forEach(({ from, to, mid }, i) => {
			const [first, last] = [lines[i]!.boxes[0]!, lines[i]!.boxes.at(-1)!];
			expect(Math.abs(from - first.x)).toBeLessThan(6);
			expect(Math.abs(to - last.x - last.w)).toBeLessThan(6);
			expect(Math.abs(mid - first.y - first.h / 2)).toBeLessThan(10);
		});
	});

	it("calls rows clear where few letters reach over from one to the next, not a hand's, where many do", () => {
		const isClear = (every: number) => {
			const { page } = draw(print);
			for (let x = 70; x < 800; x += every)
				for (let y = 100; y < 300; y++)
					page.data.fill(70, y * page.width + x, y * page.width + x + 4);
			return rowsIn(inkOf(page, print.pitch), block, print.pitch, 0).clear;
		};
		expect(isClear(600)).toBe(true);
		expect(isClear(60)).toBe(false);
	});

	it('does not take a speck between two rows for one', () => {
		const text = [...TEXT.slice(0, 2), 'i', ...TEXT.slice(3)];
		const { page } = draw({ ...print, text });
		const { strips } = rowsIn(inkOf(page, print.pitch), block, print.pitch, 0);
		expect(strips).toHaveLength(TEXT.length - 1);
	});

	it('takes neither the feet of the letters over a block for a row, nor one row for clear', () => {
		const { page } = draw({ ...print, text: TEXT.slice(0, 2) });
		const second = { x: 50, y: 119, w: 1100, h: 61 };
		const { strips, clear } = rowsIn(inkOf(page, print.pitch), second, print.pitch, 0);
		expect(strips).toHaveLength(1);
		expect(clear).toBe(false);
	});
});
