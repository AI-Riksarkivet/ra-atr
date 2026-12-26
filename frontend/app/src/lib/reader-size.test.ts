import { describe, expect, it } from 'vitest';
import { gridOf } from '@ra-atr/reading/preprocess';
import { CPU_MAX_PATCHES, sideWithin } from './reader-size';

const patchesAt = (width: number, height: number, side: number) => {
	const longer = Math.max(width, height);
	const scaled = (v: number) => (side ? Math.max(1, Math.round((v * side) / longer)) : v);
	const { rows, cols } = gridOf(scaled(width), scaled(height));
	return rows * cols;
};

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
