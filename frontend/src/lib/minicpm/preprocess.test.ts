import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import fixture from './preprocess.fixture.json';
import { imageTokens, indexVectors, prepareLine, type Rgb } from './preprocess';

/** The fixture's synthetic image: v(x, y, c) = (3x^2 + 5y^2 + 7xy + 61c + 11((x >> 3) ^ (y >> 2))) mod 256. */
function synthetic(width: number, height: number): Rgb {
	const data = new Uint8Array(width * height * 3);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const base = 3 * x * x + 5 * y * y + 7 * x * y + 11 * ((x >> 3) ^ (y >> 2));
			for (let c = 0; c < 3; c++) data[(y * width + x) * 3 + c] = (base + 61 * c) % 256;
		}
	}
	return { data, width, height };
}

const sha = (array: ArrayBufferView) =>
	createHash('sha256')
		.update(new Uint8Array(array.buffer, array.byteOffset, array.byteLength))
		.digest('hex');

describe('prepareLine', () => {
	// The fixture is what the Hugging Face processor made of the same images (tools/export-minicpm).
	for (const want of fixture.cases) {
		it(`gives the processor's numbers for ${want.width} x ${want.height}`, () => {
			const got = prepareLine(synthetic(want.width, want.height));
			expect([got.rows, got.cols]).toEqual([want.rows, want.cols]);
			expect(Array.from(got.pixelValues.slice(0, 6))).toEqual(want.first);
			expect(sha(got.pixelValues)).toBe(want.pixelValues);
			expect(imageTokens(want.width, want.height)).toBe((want.rows * want.cols) / 4);
		});

		it(`gives the model's index vectors for a ${want.rows} x ${want.cols} grid`, () => {
			const { positionIds, mergeIndex } = indexVectors(want.rows, want.cols);
			expect(sha(positionIds)).toBe(want.positionIds);
			expect(sha(mergeIndex)).toBe(want.mergeIndex);
		});
	}
});
