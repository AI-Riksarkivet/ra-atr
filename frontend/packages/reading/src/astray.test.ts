import { describe, expect, it } from 'vitest';
import type { Rect } from '@ra-atr/document';
import { type Given, isAstray } from './astray.ts';
import { draw } from './word-places/fixtures.ts';

const { page, lines } = draw({});
const given = (...rects: Rect[]): Given[] => rects.map((rect) => ({ rect, isText: true }));
/** The one box round all that is written on it, moved by a share of the page's height. */
const around = (down = 0): Rect => {
	const words = lines.flatMap(({ boxes }) => boxes);
	const [x, y] = [Math.min(...words.map((at) => at.x)), Math.min(...words.map((at) => at.y))];
	const right = Math.max(...words.map((at) => at.x + at.w));
	const bottom = Math.max(...words.map((at) => at.y + at.h));
	return { x, y: y + down * page.height, w: right - x, h: bottom - y };
};

describe('boxes beside the writing', () => {
	it('are told by the writing that no box holds', () => {
		expect(isAstray(page, given(around()))).toBe(false);
		expect(isAstray(page, given(around(0.4)))).toBe(true);
	});

	it('are told by their edges, where a box holds the lines beside its own', () => {
		const { x, w } = around();
		/** A box for each line, moved down by a share of how high the letters are. */
		const each = (down: number, isText = true): Given[] =>
			lines.map(({ boxes: [word] }) => ({
				rect: { x, y: word!.y + down * word!.h, w, h: word!.h },
				isText,
			}));
		expect(isAstray(page, each(0))).toBe(false);
		expect(isAstray(page, each(0.5))).toBe(true);
	});

	it('are not where a box holds more than the writing', () => {
		expect(isAstray(page, given({ x: 0, y: 0, w: page.width, h: page.height }))).toBe(false);
	});

	it('are not told by the dark board round a page, nor by ruled lines', () => {
		const { width, height } = page;
		const data = page.data.slice();
		for (let y = 0; y < height; y++) data.fill(20, y * width, y * width + 25);
		for (let x = 0; x < width; x += 100)
			for (let y = 0; y < height; y++) data.fill(60, y * width + x, y * width + x + 3);
		expect(isAstray({ data, width, height }, given(around()))).toBe(false);
	});

	it('are not on a page with hardly any writing, nor where there are no boxes', () => {
		expect(isAstray(draw({ text: ['ab'] }).page, given({ x: 0, y: 0, w: 5, h: 5 }))).toBe(false);
		expect(isAstray(page, [])).toBe(false);
	});
});
