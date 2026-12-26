import { describe, expect, it } from 'vitest';
import { changedRuns, colourWord, MAX_RUNS, STYLE_SELECTED, STYLE_WORDS } from './style.ts';

/** A style table of `rows` rows, each row's words its index (so every row differs from every other). */
function table(rows: number): Uint32Array {
	const words = new Uint32Array(rows * STYLE_WORDS);
	for (let row = 0; row < rows; row += 1) {
		words[row * 2] = colourWord(row);
		words[row * 2 + 1] = row;
	}
	return words;
}

describe('the style table', () => {
	it('packs a colour as the bytes the shader unpacks as red, green, blue and alpha', () => {
		const bytes = new Uint8Array(Uint32Array.of(colourWord(0x112233, 0x44)).buffer);
		expect([...bytes]).toEqual([0x11, 0x22, 0x33, 0x44]);
	});

	it('uploads every row when the GPU holds none, and only the rows past those it holds when the table grew', () => {
		expect(changedRuns(null, table(5), 5)).toEqual([0, 5]);
		expect(changedRuns(null, table(0), 0)).toEqual([]);
		expect(changedRuns(table(5000), table(5001), 5001)).toEqual([5000, 5001]);
		const grown = table(5001);
		grown[2 * 7] = 0;
		expect(changedRuns(table(5000), grown, 5001)).toEqual([7, 8, 5000, 5001]);
	});

	it("uploads one row's 8 bytes when one row changed, and nothing when none did", () => {
		const held = table(5000);
		const next = held.slice();
		expect(changedRuns(held, next, 5000)).toEqual([]);
		next[2 * 1234 + 1] = STYLE_SELECTED;
		expect(changedRuns(held, next, 5000)).toEqual([1234, 1235]);
	});

	it('uploads each stretch of changed rows, and past the most stretches the one from the first change to the last', () => {
		const held = table(1000);
		const next = held.slice();
		for (const row of [3, 4, 9]) next[row * 2] = 0;
		expect(changedRuns(held, next, 1000)).toEqual([3, 5, 9, 10]);
		const many = held.slice();
		for (let k = 0; k <= MAX_RUNS; k += 1) many[(10 + k * 3) * 2] = 0;
		expect(changedRuns(held, many, 1000)).toEqual([10, 10 + MAX_RUNS * 3 + 1]);
	});

	it('compares only the rows named as written, and the rows past those the GPU holds', () => {
		const held = table(5000);
		const next = held.slice();
		// Row 10 differs but is not named: an upload naming its rows reads those alone.
		for (const row of [10, 2001, 2002, 4000]) next[row * 2] = 0;
		expect(changedRuns(held, next, 5000, [4000, 2002, 2001, 2001, 77])).toEqual([
			2001, 2003, 4000, 4001,
		]);
		expect(changedRuns(held, table(5002), 5002, [])).toEqual([5000, 5002]);
		expect(changedRuns(null, next, 5000, [])).toEqual([0, 5000]);
	});
});
