import { describe, expect, it } from 'vitest';
import { isUpright, orientationOf } from './orientation.ts';

const ascii = (text: string) => [...text].map((letter) => letter.charCodeAt(0));
const file = (...parts: number[][]) => new Uint8Array(parts.flat()).buffer;
const segment = (marker: number, body: number[]) => [0xff, marker, 0, body.length + 2, ...body];

const START = [0xff, 0xd8];
const JFIF = segment(0xe0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const PICTURE = [0xff, 0xda, 0, 2, 1, 2, 3];

/** A camera's notes: its make, and how the picture is to be turned. */
function notes(orientation: number, little: boolean): number[] {
	const number = (value: number, bytes: number) => {
		const big = Array.from({ length: bytes }, (_, i) => (value >> (8 * (bytes - 1 - i))) & 255);
		return little ? big.toReversed() : big;
	};
	return segment(0xe1, [
		...ascii('Exif'),
		0,
		0,
		...ascii(little ? 'II' : 'MM'),
		...number(42, 2),
		...number(8, 4),
		...number(2, 2),
		...number(0x010f, 2),
		...number(2, 2),
		...number(4, 4),
		...ascii('abc'),
		0,
		...number(0x0112, 2),
		...number(3, 2),
		...number(1, 4),
		...number(orientation, 2),
		0,
		0,
	]);
}

describe('how a photo is to be turned', () => {
	it('stands in its camera’s notes, in either order of bytes', () => {
		expect(orientationOf(file(START, notes(6, true), PICTURE))).toBe(6);
		expect(orientationOf(file(START, JFIF, notes(3, false), PICTURE))).toBe(3);
	});
	it('is not at all, for a picture without notes, one of another kind, and one cut short', () => {
		expect(orientationOf(file(START, JFIF, PICTURE))).toBe(1);
		expect(orientationOf(file([0x89], ascii('PNG'), [13, 10, 26, 10]))).toBe(1);
		expect(orientationOf(file(START, notes(6, true).slice(0, 30)))).toBe(1);
		expect(orientationOf(new ArrayBuffer(0))).toBe(1);
	});
});

it('a picture that a camera noted no turn for is upright', async () => {
	const photo = (...parts: number[][]) => new Blob([file(...parts)]);
	expect(await isUpright(photo(START, JFIF, PICTURE))).toBe(true);
	expect(await isUpright(photo(START, notes(1, true), PICTURE))).toBe(true);
	expect(await isUpright(photo(START, notes(8, true), PICTURE))).toBe(false);
});
