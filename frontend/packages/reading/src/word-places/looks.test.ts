import { describe, expect, it } from 'vitest';
import { rowsByLooks } from './looks.ts';

/** What takes long because of others does so once; what is slow by itself is so every time. */
const ON_A_BUSY_COMPUTER = { retry: 2 };

/** Words looked for at these places, 0 for nowhere: in cells 80 wide and 40 high, the rows of writing 60 apart. */
const cell = (...at: ([column: number, row: number] | 0)[]) =>
	at.map((place, i) => {
		const near = place && { x: 80 * place[0], y: 60 * place[1] + (i % 2) * 6, w: 40, h: 40 };
		return { text: i, near: near || null };
	});
const rowsOf = (...at: Parameters<typeof cell>) =>
	rowsByLooks(cell(...at), 60).map((row) => row.map(({ text }) => text));

describe('rowsByLooks', () => {
	it('begins a row where the words go on under those before', () => {
		expect(rowsOf([0, 0], [1, 0], [3, 0], [0, 1], [2, 1], [0, 2])).toEqual([
			[0, 1, 2],
			[3, 4],
			[5],
		]);
		// Straight down, as in a column of short words.
		expect(rowsOf([1, 0], [1, 1], [1, 2])).toEqual([[0], [1], [2]]);
	});

	it('does not join the end of a row to the beginning of the next, which is as high where the rows fall', () => {
		const wide = rowsOf(
			...[0, 1, 2, 3, 4].map((at): [number, number] => [at, at / 5]),
			...[0, 1, 2, 3, 4].map((at): [number, number] => [at, 1 + at / 5]),
		);
		expect(wide.filter((row) => row.includes(4) && row.includes(5))).toEqual([]);
		const narrow = rowsOf([0, 0], [1, 0.5], [0, 1], [1, 1.5]);
		expect(narrow.filter((row) => row.includes(1) && row.includes(2))).toEqual([]);
	});

	it('keeps the words of a row together that rises', () => {
		expect(rowsOf([0, 0.5], [1, 0.4], [2, 0.3], [3, 0.2], [4, 0])).toEqual([[0, 1, 2, 3, 4]]);
	});

	it('keeps them together where one is looked for a little before the one before it', () => {
		expect(rowsOf([0, 0], [1.4, 0], [1, 0], [2, 0])).toEqual([[0, 1, 2, 3]]);
	});

	it('leaves words that nothing is known of with the one before, the first ones with the one after', () => {
		expect(rowsOf(0, [1, 0], [2, 0], 0, [0, 1], 0)).toEqual([
			[0, 1, 2, 3],
			[4, 5],
		]);
		expect(rowsOf(0, 0)).toEqual([[0, 1]]);
	});

	it('takes no longer for a page that was read as one cell', ON_A_BUSY_COMPUTER, () => {
		const at = Array.from({ length: 1500 }, (_, i): [number, number] => [
			i % 10,
			Math.floor(i / 10),
		]);
		const from = performance.now();
		expect(rowsOf(...at)).toHaveLength(150);
		expect(performance.now() - from).toBeLessThan(400);
	});
});
