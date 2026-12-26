import { describe, expect, it } from 'vitest';
import { countsOf, holds, isOpen, OPEN, scaleFor } from './range.ts';

describe('a range', () => {
	it('holds what lies from its beginning on and below its end', () => {
		const range = { from: 70, to: 85 };
		expect([69.9, 70, 84.9, 85].map((value) => holds(range, value))).toEqual([
			false,
			true,
			true,
			false,
		]);
	});

	it('has no limit on a side that is open', () => {
		expect(holds({ from: 70, to: null }, 100)).toBe(true);
		expect(holds({ from: null, to: 70 }, 0)).toBe(true);
	});

	it('holds what is not known only while it is open on both sides', () => {
		expect(isOpen(OPEN)).toBe(true);
		expect(holds(OPEN, null)).toBe(true);
		expect(holds({ from: null, to: 70 }, null)).toBe(false);
	});
});

describe('the spread of values', () => {
	it('counts the values in each step, the last one with the end of the axis', () => {
		const scale = { from: 0, to: 100, step: 25 };
		expect(countsOf([0, 24.9, 25, 75, 100], scale)).toEqual([2, 1, 0, 2]);
	});

	it('counts what lies outside the axis at its ends', () => {
		expect(countsOf([-3, 12], { from: 0, to: 10, step: 5 })).toEqual([1, 1]);
	});

	it('has an axis with nothing on it', () => {
		expect(countsOf([], scaleFor([], OPEN))).toEqual([0]);
	});
});

describe('an axis for values', () => {
	it('goes beyond the furthest value in round steps', () => {
		expect(scaleFor([3, 40], OPEN)).toEqual({ from: 0, to: 42, step: 2 });
		expect(scaleFor([118], OPEN)).toEqual({ from: 0, to: 120, step: 5 });
		expect(scaleFor([3900], OPEN)).toEqual({ from: 0, to: 4000, step: 200 });
	});

	it.each([1, 7, 23, 24, 25, 99, 100, 1234, 87_654])('has at most 24 steps for %i', (value) => {
		const { to, step } = scaleFor([value], OPEN);
		expect(to / step).toBeLessThanOrEqual(24);
		expect(to).toBeGreaterThan(value);
	});

	it('holds the ends of a range that was chosen where the values went further', () => {
		expect(scaleFor([10], { from: 30, to: 60 }).to).toBeGreaterThan(60);
	});
});
