// float16 -> float32 widening (src/lib/reader/half.ts), as the worker widens fast32w16d's float16 table.
//
//   npx vitest run src/lib/reader/half.test.ts
import { expect, test } from 'vitest';
import { widen } from './half';

test('bit patterns: normal, negative, largest, subnormal, zero, infinity, NaN', () => {
	const bits = Uint16Array.from([
		0x3c00, 0xc000, 0x7bff, 0x0001, 0x0000, 0x8000, 0x7c00, 0xfc00, 0x7e00, 0x3555,
	]);
	const out = new Float32Array(bits.length);
	widen(bits, out);
	expect(Array.from(out.slice(0, 6))).toEqual([1, -2, 65504, 2 ** -24, 0, -0]);
	expect(out[6]).toBe(Number.POSITIVE_INFINITY);
	expect(out[7]).toBe(Number.NEGATIVE_INFINITY);
	expect(Number.isNaN(out[8]!)).toBe(true);
	expect(out[9]).toBeCloseTo(0.333251953125, 12);
});
