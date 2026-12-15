import { describe, expect, it } from 'vitest';
import { extractPolygon } from './yolo';

/** A prototype mask set whose first mask is on inside the given cells (160 x 160 cells for 640 x 640). */
function prototypes(x1: number, y1: number, x2: number, y2: number): Float32Array {
	const data = new Float32Array(32 * 160 * 160);
	for (let y = 0; y < 160; y++) {
		for (let x = 0; x < 160; x++) {
			data[y * 160 + x] = x >= x1 && x <= x2 && y >= y1 && y <= y2 ? 10 : -10;
		}
	}
	return data;
}

describe('extractPolygon', () => {
	const coeffs = new Float32Array(32);
	coeffs[0] = 1;

	it('covers its mask to the far edge of the last column and the last row', () => {
		// Cells 20..99 by 40..44 are on: 80..400 by 160..180 in the 640 x 640 input.
		const polygon = extractPolygon(
			coeffs,
			prototypes(20, 40, 99, 44),
			[1, 32, 160, 160],
			60,
			150,
			420,
			190,
			640,
			640,
			1,
			0,
			0,
		);
		const xs = polygon.map((p) => p.x);
		const ys = polygon.map((p) => p.y);
		expect(Math.min(...xs)).toBe(80);
		expect(Math.max(...xs)).toBe(400);
		expect(Math.min(...ys)).toBe(160);
		expect(Math.max(...ys)).toBe(180);
	});

	it('gives the outline in the page’s pixels, undoing the scaling and the padding', () => {
		// The same mask on a page shown at half size with 40 px of padding above.
		const polygon = extractPolygon(
			coeffs,
			prototypes(20, 40, 99, 44),
			[1, 32, 160, 160],
			60,
			150,
			420,
			190,
			2000,
			2000,
			0.5,
			0,
			40,
		);
		const ys = polygon.map((p) => p.y);
		expect(Math.min(...ys)).toBe(240); // (160 - 40) / 0.5
		expect(Math.max(...ys)).toBe(280); // (180 - 40) / 0.5
		expect(Math.max(...polygon.map((p) => p.x))).toBe(800);
	});

	it('gives no outline for a mask of one row', () => {
		expect(
			extractPolygon(
				coeffs,
				prototypes(20, 40, 99, 40),
				[1, 32, 160, 160],
				60,
				150,
				420,
				190,
				640,
				640,
				1,
				0,
				0,
			),
		).toEqual([]);
	});
});
