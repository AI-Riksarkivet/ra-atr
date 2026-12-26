import { describe, expect, it } from 'vitest';
import { RepetitionStop } from './repetition-stop';

const CORNER = 90;
const CLASS = 99;
const marks = { corners: [CORNER], classes: new Set([CLASS]) };

/** Where it says that the next token has to be a corner, asked before each. */
const stopsOf = (tokens: readonly number[]): number[] => {
	const stop = new RepetitionStop(10, marks);
	return tokens.flatMap((_, i) => (stop.due(tokens.slice(0, i + 1)) ? [i + 1] : []));
};

/**
 * The rule as the published file words it: of the block's last 110 tokens, one stands eleven times in a row anywhere, or
 * a phrase of two to five eleven times at their start; and it did not before in this block.
 */
function byTheBook(tokens: readonly number[]): number[] {
	const excessive = (window: readonly number[]) => {
		const copies = (from: number, size: number) =>
			from + size * 11 <= window.length &&
			window.slice(from + size, from + size * 11).every((token, i) => token === window[from + i]);
		return window.some((_, i) => copies(i, 1)) || [2, 3, 4, 5].some((size) => copies(0, size));
	};
	const stops: number[] = [];
	let from = 0;
	let stopped = false;
	for (let end = 1; end <= tokens.length; end++) {
		if (tokens[end - 1] === CLASS) [from, stopped] = [end, false];
		if (stopped || !excessive(tokens.slice(Math.max(from, end - 110), end))) continue;
		stops.push(end);
		stopped = true;
	}
	return stops;
}

describe('RepetitionStop', () => {
	it('stops a token at its eleventh time in a row, once a block', () => {
		const run = Array<number>(30).fill(5);
		expect(stopsOf([1, 2, ...run])).toEqual([13]);
		expect(stopsOf([1, 2, ...run, CLASS, ...run])).toEqual([13, 33 + 11]);
		expect(stopsOf([...run.slice(0, 10), 6, ...run.slice(0, 10)])).toEqual([]);
	});

	it('stops a phrase that the block began with', () => {
		const phrase = Array.from({ length: 44 }, (_, i) => 1 + (i % 4));
		expect(stopsOf(phrase)).toEqual([44]);
		expect(stopsOf([CLASS, ...phrase])).toEqual([45]);
	});

	it('does as the published rule does', () => {
		// A small generator of its own, so that a failure can be repeated.
		let seed = 11;
		const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
		let stops = 0;
		for (let round = 0; round < 150; round++) {
			const tokens: number[] = [];
			while (tokens.length < 260) {
				const phrase = Array.from({ length: 1 + random(6) }, () => 1 + random(3));
				for (let copy = random(28); copy >= 0; copy--) tokens.push(...phrase);
				if (random(4) === 0) tokens.push(CLASS);
			}
			const expected = byTheBook(tokens);
			stops += expected.length;
			expect(stopsOf(tokens), `round ${round}`).toEqual(expected);
		}
		expect(stops).toBeGreaterThan(100);
	});
});
