import { expect, it } from 'vitest';
import { pictureInput } from './picture-meaning.ts';

/** Each pixel says where it is: how far to the right in red, how far down in green. */
function scale(width: number, height: number) {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++)
			data.set([(x / width) * 255, (y / height) * 255, 51, 255], (y * width + x) * 4);
	return { data, width, height };
}

const piecesOf = (width: number, height: number): number =>
	pictureInput(scale(width, height)).ids.filter((id) => id === 258880).length;

it('cuts a picture into patches, row by row, each with its place', () => {
	// 11 by 6 pieces of 48 pixels are the most of this shape that 70 pieces have room for.
	const { patches, places, ids } = pictureInput(scale(600, 330));
	const [across, down] = [33, 18];
	expect(patches.dims).toEqual([1, across * down, 768]);
	expect(places.dims).toEqual([1, across * down, 2]);
	expect(places.data.slice(0, 4)).toEqual(BigInt64Array.of(0n, 0n, 1n, 0n));
	expect(places.data.slice(across * 2, across * 2 + 2)).toEqual(BigInt64Array.of(0n, 1n));
	expect(ids).toEqual([2, 255999, ...Array<number>(66).fill(258880), 258882, 1]);

	const at = (patch: number, colour: number): number => patches.data[patch * 768 + colour]!;
	expect(at(0, 0)).toBeLessThan(0.02);
	expect(at(across - 1, 0)).toBeGreaterThan(0.95);
	expect(at(across - 1, 1)).toBeLessThan(0.02);
	expect(at(across * (down - 1), 1)).toBeGreaterThan(0.93);
	expect(at(5, 2)).toBeCloseTo(0.2);
});

it('has at least one piece of a picture that is as narrow as a line, and never more than there is room for', () => {
	expect(piecesOf(3000, 10)).toBe(70);
	expect(piecesOf(10, 3000)).toBe(70);
	expect(piecesOf(1000, 10)).toBe(70);
	expect(piecesOf(1, 1)).toBe(64);
	for (const [width, height] of [
		[640, 480],
		[333, 640],
		[640, 40],
		[97, 101],
	] as const)
		expect(piecesOf(width, height)).toBeLessThanOrEqual(70);
});
