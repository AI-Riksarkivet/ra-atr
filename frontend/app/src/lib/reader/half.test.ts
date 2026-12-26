import { expect, test } from 'vitest';
import { halveBfloat16, widen } from './half';

/** The bfloat16 numbers given, written as the upper halves of single-precision ones, and read back as float16. */
function halved(numbers: readonly number[]): number[] {
	const upper = new Uint16Array(new Float32Array(numbers).buffer).filter((_, i) => i % 2 === 1);
	halveBfloat16(new Uint8Array(upper.buffer));
	const out = new Float32Array(upper.length);
	widen(upper, out);
	return [...out];
}

test('a number that both formats have stays what it is', () => {
	const numbers = [0, 1, -1, 1.5, -0.0859375, 254, 2 ** -14, 2 ** -24, -(2 ** -20)];
	expect(halved(numbers)).toEqual(numbers);
});

test('one that is too small for float16 becomes the nearest that is not', () => {
	const least = 2 ** -24;
	// A tie goes to the even neighbour.
	expect(halved([1.25 * least, 1.5 * least, 2.5 * least, 0.5 * least, 0.75 * least, 0.25 * least])).toEqual([
		least,
		2 * least,
		2 * least,
		0,
		least,
		0,
	]);
});

test('one that is too large for float16 is infinite', () => {
	expect(halved([2 ** 16, -(2 ** 20)])).toEqual([Infinity, -Infinity]);
});
