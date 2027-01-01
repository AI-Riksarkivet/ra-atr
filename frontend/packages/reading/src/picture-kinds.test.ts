import { expect, it } from 'vitest';
import { pictureFeed, pictureKindIn } from './picture-kinds.ts';

const SIDE = 224;

/** A picture in one colour. */
function plain(width: number, height: number, [red, green, blue]: [number, number, number]) {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let at = 0; at < data.length; at += 4) data.set([red, green, blue, 255], at);
	return { data, width, height };
}

it('gives the network a picture squeezed into a square, and in its own shape on grey', () => {
	const { data, dims } = pictureFeed(plain(448, 224, [255, 0, 51]));
	expect(dims).toEqual([2, 3, SIDE, SIDE]);
	const at = (n: number, colour: number, x: number, y: number) =>
		data[((n * 3 + colour) * SIDE + y) * SIDE + x];
	for (const [x, y] of [
		[0, 0],
		[112, 112],
	] as const) {
		expect(at(0, 0, x, y)).toBeCloseTo(1);
		expect(at(0, 1, x, y)).toBeCloseTo(-1);
		expect(at(0, 2, x, y)).toBeCloseTo(-0.6);
	}
	expect(at(1, 0, 112, 112)).toBeCloseTo(1);
	expect(at(1, 0, 112, 10)).toBeCloseTo(128 / 127.5 - 1);
	expect(at(1, 1, 112, 213)).toBeCloseTo(128 / 127.5 - 1);
});

it('says what a picture is only when the network is sure of it, and never that it is writing', () => {
	expect(pictureKindIn([0.97, 0, 0, 0, 0.03, 0])).toBe('Seal');
	expect(pictureKindIn([0, 0, 0, 0, 0.95, 0.05])).toBe('Drawing');
	expect(pictureKindIn([0.5, 0.5, 0, 0, 0, 0])).toBeNull();
	expect(pictureKindIn([0, 0, 0, 0.9, 0.1, 0])).toBeNull();
	expect(pictureKindIn([0, 0, 0, 0, 0, 1])).toBeNull();
});
