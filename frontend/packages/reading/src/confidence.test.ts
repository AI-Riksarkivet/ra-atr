import { describe, expect, it } from 'vitest';
import { Certainty, logSumExp, sureOfLine } from './confidence.ts';

const certain = [0, 100, 0, 0];
const even = [3, 3, 3, 3];

/** The certainty of each word of a text that was written in these steps, each from its scores. */
function wordsOf(...steps: [text: string, token: number, scores: number[]][]): number[] {
	const sure = new Certainty();
	for (const step of steps) sure.add(...step);
	return sure.words;
}

describe('Certainty', () => {
	it('is that of all the tokens of a word together', () => {
		expect(wordsOf(['Kä', 1, certain], ['Kära', 2, even], ['Kära Åke', 1, certain])).toEqual([
			expect.closeTo(0.25),
			expect.closeTo(1),
		]);
	});

	it('counts a token for each word it has a letter of, and a space for none', () => {
		expect(wordsOf(['i', 1, certain], ['i ', 1, even], ['i dag', 1, certain])).toEqual([
			expect.closeTo(1),
			expect.closeTo(1),
		]);
		expect(wordsOf(['a b', 1, even])).toEqual([expect.closeTo(0.25), expect.closeTo(0.25)]);
	});

	it('counts a token that only ends a letter for its word', () => {
		// The second byte of the é: the text is as long as before.
		expect(wordsOf(['id\ufffd', 1, certain], ['idé', 1, even])).toEqual([expect.closeTo(0.25)]);
	});

	it('reads the step it is pointed at, without the tokens that could not be taken', () => {
		const sure = new Certainty();
		sure.add('a', 1, [9, 9, 9, -Infinity, 1000, 1000], 3, 3);
		expect(sure.words).toEqual([expect.closeTo(0.5)]);
	});

	it('leaves out what is cut off, inside a word as well', () => {
		const sure = new Certainty();
		for (const [i, text] of ['Summa', 'Summa .', 'Summa ..', 'Summa ...'].entries())
			sure.add(text, 1, i < 2 ? certain : even);
		sure.cut(7);
		expect(sure.words).toEqual([expect.closeTo(1), expect.closeTo(1)]);
	});

	it('is nothing for no text', () => {
		expect(new Certainty().words).toEqual([]);
	});
});

it('gives a line the mean of its words, and 0, unknown, for none', () => {
	expect(sureOfLine([1, 0.5])).toBeCloseTo(0.75);
	expect(sureOfLine([])).toBe(0);
});

it('sums what an exponential would overflow', () => {
	expect(logSumExp([1000, 1000])).toBeCloseTo(1000 + Math.log(2));
	expect(logSumExp([5, 1, 1, 7], 1, 3)).toBeCloseTo(1 + Math.log(2));
});
