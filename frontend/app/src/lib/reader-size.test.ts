import { describe, expect, it } from 'vitest';
import { gridOf, resizeTarget } from '@ra-atr/reading/preprocess';
import { CPU_MAX_PATCHES, sheetRound, shrinkOf, sideWithin, withSome } from './reader-size';
import type { Rect } from './types.ts';

const patchesAt = (width: number, height: number, side: number) => {
	const longer = Math.max(width, height);
	const scaled = (v: number) => (side ? Math.max(1, Math.round((v * side) / longer)) : v);
	const { rows, cols } = gridOf(scaled(width), scaled(height));
	return rows * cols;
};

describe('withSome', () => {
	const page = { width: 1500, height: 2000 };

	it('is a part with a little of the page round it', () => {
		expect(withSome({ x: 200, y: 300, w: 400, h: 100 }, page)).toEqual({
			x: 170,
			y: 240,
			w: 460,
			h: 220,
		});
	});

	it('ends where the page does', () => {
		expect(withSome({ x: 0, y: 10, w: 1500, h: 1990 }, page)).toEqual({
			x: 0,
			y: 0,
			w: 1500,
			h: 2000,
		});
	});
});

describe('shrinkOf', () => {
	it('is how much smaller the model sees a picture', () => {
		const at = (w: number, h: number, side?: number) => shrinkOf({ x: 0, y: 0, w, h }, side);
		expect(at(900, 1200)).toBe(1);
		const [height, width] = resizeTarget(4000, 3000);
		expect(at(3000, 4000)).toBeCloseTo(3000 / width, 3);
		expect(at(3000, 4000)).toBeCloseTo(4000 / height, 1);
		expect(at(900, 1200, 600)).toBeCloseTo(2, 5);
	});
});

describe('sideWithin', () => {
	it('leaves an image that fits as it is', () => {
		expect(sideWithin(600, 800, CPU_MAX_PATCHES)).toBe(0);
	});

	it('gives the largest side, a multiple of 16, whose patches fit', () => {
		for (const [width, height] of [
			[1511, 2413],
			[2413, 1511],
			[2000, 2000],
			[900, 4000],
		] as const) {
			const side = sideWithin(width, height, CPU_MAX_PATCHES);
			expect(side % 16).toBe(0);
			expect(side).toBeGreaterThan(16);
			expect(patchesAt(width, height, side)).toBeLessThanOrEqual(CPU_MAX_PATCHES);
			expect(patchesAt(width, height, side + 16)).toBeGreaterThan(CPU_MAX_PATCHES);
		}
	});

	it('stays under the size that was seen to read on the CPU for the demo page', () => {
		// 1280 px on the longer side read to the end in the browser; 1536 px did not.
		const side = sideWithin(1511, 2413, CPU_MAX_PATCHES);
		expect(side).toBeLessThanOrEqual(1280);
		expect(side).toBeGreaterThanOrEqual(1024);
	});
});

describe('the sheet round a part of a page', () => {
	const patches = ({ w, h }: Rect) => patchesAt(w, h, 0);

	it.each<[string, Rect]>([
		['a word', { x: 300, y: 500, w: 90, h: 60 }],
		['a line', { x: 140, y: 223, w: 1361, h: 140 }],
		['a column', { x: 20, y: 100, w: 200, h: 1900 }],
		['a line of a large scan', { x: 700, y: 900, w: 3900, h: 260 }],
		['a column of one', { x: 700, y: 900, w: 500, h: 5000 }],
	])('is as large as the processor takes, with %s in its middle', (_, part) => {
		const sheet = sheetRound(part);
		expect(sheet.x + sheet.w / 2).toBeCloseTo(part.x + part.w / 2, -1);
		expect(sheet.y + sheet.h / 2).toBeCloseTo(part.y + part.h / 2, -1);
		expect(sheet.w).toBeGreaterThanOrEqual(part.w);
		expect(sheet.h).toBeGreaterThanOrEqual(part.h);
		expect(patches(sheet)).toBeLessThanOrEqual(CPU_MAX_PATCHES);
		expect(patches(sheet)).toBeGreaterThan(0.9 * CPU_MAX_PATCHES);
		expect(Object.values(sheet).every(Number.isInteger)).toBe(true);
	});

	it('is higher than wide, as a page is, where the part leaves room for that', () => {
		const { w, h } = sheetRound({ x: 300, y: 500, w: 400, h: 60 });
		expect(h / w).toBeGreaterThan(1.1);
		expect(h / w).toBeLessThan(1.4);
	});

	it('does not have the part read any smaller than without it', () => {
		for (const part of [
			{ x: 0, y: 0, w: 1361, h: 140 },
			{ x: 0, y: 0, w: 4000, h: 300 },
			{ x: 0, y: 0, w: 300, h: 4000 },
		]) {
			const [without] = [resizeTarget(part.h, part.w)[1] / part.w];
			const sheet = sheetRound(part);
			expect(resizeTarget(sheet.h, sheet.w)[1] / sheet.w).toBeCloseTo(without, 2);
		}
	});

	it('is nothing but the part where that is as large already', () => {
		const half = { x: 0, y: 0, w: 1511, h: 1200 };
		expect(sheetRound(half)).toEqual(half);
	});
});
