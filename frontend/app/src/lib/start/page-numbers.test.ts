import { describe, expect, it } from 'vitest';
import { asRanges, numbersIn } from './page-numbers.ts';

/** The archive has no picture 4. */
const all = [1, 2, 3, 5, 6, 7, 8, 9, 10];
const named = (text: string) => [...numbersIn(text, all).numbers];

describe('the pages that a person writes', () => {
	it.each([
		['7', [7]],
		['2-5', [2, 3, 5]],
		['2 – 5, 9', [2, 3, 5, 9]],
		['9 2;2', [9, 2]],
		['8–', [8, 9, 10]],
		['9-900', [9, 10]],
		['', []],
	])('are those of %j', (text, numbers) => {
		expect(named(text)).toEqual(numbers);
		expect(numbersIn(text, all).unknown).toBeUndefined();
	});

	it.each([
		['4', '4'],
		['2, 11-20', '11-20'],
		['5-2', '5-2'],
		['1, two', 'two'],
		['-3', '-3'],
	])('are told what is no page: %j', (text, unknown) => {
		expect(numbersIn(text, all).unknown).toBe(unknown);
	});

	it.each([
		['9-900', true],
		['8–10', false],
		['8–', false],
		['900', false],
	])('are told where a range goes on after the last one: %j', (text, isPast) => {
		expect(numbersIn(text, all).isPast).toBe(isPast);
	});

	it('are written as short as can be, and read the same again', () => {
		const text = asRanges(new Set([9, 1, 2, 3, 5, 7]), all);
		expect(text).toBe('1–5, 7, 9');
		expect(named(text)).toEqual([1, 2, 3, 5, 7, 9]);
		expect(asRanges(new Set(), all)).toBe('');
	});
});
