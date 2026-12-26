import { describe, expect, it } from 'vitest';
import { cropLine, type Rgba } from './crop';

/** A page whose pixel (x, y) is [x, y, x + y, 255]. */
function page(width: number, height: number): Rgba {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) data.set([x, y, x + y, 255], (y * width + x) * 4);
	}
	return { data, width, height };
}

const pixel = (crop: { data: Uint8Array; width: number }, x: number, y: number) =>
	Array.from(crop.data.slice((y * crop.width + x) * 3, (y * crop.width + x) * 3 + 3));

describe('cropLine', () => {
	it('cuts the box out as RGB', () => {
		const crop = cropLine(page(10, 8), { x: 2, y: 3, w: 4, h: 2 });
		expect([crop.width, crop.height]).toEqual([4, 2]);
		expect(pixel(crop, 0, 0)).toEqual([2, 3, 5]);
		expect(pixel(crop, 3, 1)).toEqual([5, 4, 9]);
	});

	it('clips the box to the page', () => {
		const crop = cropLine(page(10, 8), { x: 7, y: 6, w: 20, h: 20 });
		expect([crop.width, crop.height]).toEqual([3, 2]);
		expect(pixel(crop, 2, 1)).toEqual([9, 7, 16]);
	});

	it('is white outside the outline', () => {
		// A triangle with its corners at (2, 2), (8, 2) and (2, 8), in a box from (2, 2).
		const outline = [
			{ x: 2, y: 2 },
			{ x: 8, y: 2 },
			{ x: 2, y: 8 },
		];
		const crop = cropLine(page(10, 10), { x: 2, y: 2, w: 6, h: 6 }, outline);
		// Row 0 (centres at y = 2.5): inside for x < 7.5, so pixels 2..6 of the page.
		expect(pixel(crop, 0, 0)).toEqual([2, 2, 4]);
		expect(pixel(crop, 4, 0)).toEqual([6, 2, 8]);
		expect(pixel(crop, 5, 0)).toEqual([255, 255, 255]);
		// Row 4 (centres at y = 6.5): inside for x < 3.5, so only its first pixel.
		expect(pixel(crop, 0, 4)).toEqual([2, 6, 8]);
		expect(pixel(crop, 1, 4)).toEqual([255, 255, 255]);
		// The last row (centres at y = 7.5): inside for x < 2.5, and the first centre is at 2.5.
		expect(pixel(crop, 0, 5)).toEqual([255, 255, 255]);
	});

	it('ignores an outline of fewer than three points', () => {
		const crop = cropLine(page(10, 8), { x: 0, y: 0, w: 2, h: 1 }, [{ x: 0, y: 0 }]);
		expect(pixel(crop, 1, 0)).toEqual([1, 0, 1]);
	});
});
