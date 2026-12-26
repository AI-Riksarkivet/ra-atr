import { expect, it } from 'vitest';
import { cutRound, zoomIn } from './line-cut.ts';

const PAGE = { width: 1000, height: 1500 };

it('cuts out the line with room round it, as far as the page goes', () => {
	expect(cutRound({ x: 100, y: 200, w: 600, h: 50 }, 40, PAGE)).toEqual({
		x: 80,
		y: 180,
		w: 640,
		h: 90,
	});
	expect(cutRound({ x: 5, y: 10, w: 990, h: 1485 }, 40, PAGE)).toEqual({
		x: 0,
		y: 0,
		w: 1000,
		h: 1500,
	});
});

it('shows it as wide as there is room for, its text no larger than needed and never too small to read', () => {
	const cut = { x: 0, y: 0, w: 1000, h: 80 };
	expect(zoomIn(cut, 40, 500)).toBe(0.5);
	expect(40 * zoomIn(cut, 40, 900)).toBe(26);
	expect(40 * zoomIn(cut, 40, 300)).toBe(16);
});
