import { describe, expect, it } from 'vitest';
import {
	cellTexts,
	leastWidth,
	lineText,
	rowText,
	tableOf,
	wordReadAt,
	fitOf,
	rangeOfWord,
} from './pieces.ts';

const at = (x: number) => ({ x, y: 0, w: 10, h: 10 });
const NOWHERE = { x: 0, y: 0, w: 0, h: 0 };
const line = {
	text: 'Kära  Syster och',
	placed: true,
	words: [
		{ text: 'Kära', bbox: at(0), certainty: 0.99 },
		{ text: 'Syster', bbox: at(20), certainty: 0.4 },
		{ text: 'och', bbox: NOWHERE, certainty: 0.9 },
	],
};

it('knows the word that a person is at', () => {
	const at = (from: number, to = from) => wordReadAt(line, null, line.text, [from, to]);
	expect([at(0), at(2), at(4), at(5), at(6), at(12), at(16)]).toEqual([0, 0, 0, 0, 1, 1, 2]);
	expect([at(6, 12), at(7, 9), at(4, 13)]).toEqual([1, 1, 1]);
	// More than one, or none of it.
	expect([at(0, 16), at(3, 7), at(4, 6)]).toEqual([null, null, null]);
	expect(wordReadAt(line, null, '  Kjära Syster och', [0, 0])).toBe(0);
});

it('does not know it any more where the field has other words than were read', () => {
	const at = (value: string) => wordReadAt(line, null, value, [1, 1]);
	expect([at('Kära Syster'), at('Kära Syster och bror'), at('Kjära Syster och')]).toEqual([
		null,
		null,
		0,
	]);
	const nothing = { text: '', words: [] };
	expect([wordReadAt(nothing, null, '', [0, 0]), wordReadAt(nothing, null, ' ', [1, 1])]).toEqual([
		null,
		null,
	]);
	// Its text was written by a person, and its words are those of the text before.
	expect(wordReadAt({ ...line, text: 'Kära Syster' }, null, 'Kära Syster', [1, 1])).toBeNull();
});

it('knows it in the field of a cell too', () => {
	const row = { text: 'Eric Jansson\t\t1882 3', words: line.words.concat(line.words[0]) };
	const at = (cell: number, value: string, from: number) =>
		wordReadAt(row, cell, value, [from, from]);
	expect([at(0, 'Eric Jansson', 7), at(2, '1882 3', 0), at(2, '1882 3', 6)]).toEqual([1, 2, 3]);
	expect([at(1, '', 0), at(1, 'dräng', 2), at(2, '1882', 2)]).toEqual([null, null, null]);
});

it('knows where a word that was read stands in the field', () => {
	expect(rangeOfWord(line, null, 'Kjära  Syster och', 1)).toEqual([7, 13]);
	// Nobody knows which is which once there are more words, or fewer.
	expect(rangeOfWord(line, null, 'Kära min Syster och', 1)).toBeNull();
	const row = { text: 'Eric Jansson\t\t1882 3', words: line.words.concat(line.words[0]) };
	expect(rangeOfWord(row, 2, '1882 3', 3)).toEqual([5, 6]);
	expect(rangeOfWord(row, 0, 'Eric Jansson', 3)).toBeNull();
});

describe("a table's row", () => {
	it('has as many cells to correct as the others, and the last ones are empty where it is short', () => {
		expect(cellTexts('Anders\t12', 3)).toEqual(['Anders', '12', '']);
		expect(cellTexts('Anders\t12\tdaler', 3)).toEqual(['Anders', '12', 'daler']);
	});

	it('is written from its cells, each one stretch of text', () => {
		expect(rowText([' Anders\nPersson', '1\t2 ', ''], 3)).toBe('Anders Persson\t1 2\t');
	});

	it('gets no empty cells that it did not have, but those before one that is filled', () => {
		expect(rowText(['Anders', '12', '', ''], 2)).toBe('Anders\t12');
		expect(rowText(['Anders', '', '', 'daler'], 2)).toBe('Anders\t\t\tdaler');
		// What was taken out leaves its cell.
		expect(rowText(['Anders', '', '', ''], 2)).toBe('Anders\t');
	});
});

it('a line that is no row has a blank for each tab and line end that was pasted into it', () => {
	expect(lineText('Jag har\t12\r\ndaler\n\nkvar')).toBe('Jag har 12 daler  kvar');
});

describe("a table's columns", () => {
	/** The least width of each, in characters, and its share of the room. */
	const widths = (texts: string[]) =>
		Array.from(tableOf(texts)!.columns.matchAll(/(\d+)ch .*?(\d+)fr/g), ([, least, share]) => [
			Number(least),
			Number(share),
		]);

	it('are as wide as their longest cell asks for, and never narrower than their longest word', () => {
		expect(widths(['Namn\tBelopp\t', 'Anders Persson\t12'])).toEqual([
			[7, 14],
			[6, 6],
			[3, 3],
		]);
	});

	it('give one endless word, and one long remark, no more than their share', () => {
		expect(widths([`1\t${'x'.repeat(30)}`, `2\t${'ord '.repeat(50)}`])).toEqual([
			[3, 3],
			[20, 40],
		]);
		expect(widths([`1\t${'x'.repeat(30)}`])[1]).toEqual([16, 30]);
	});

	it('have room for two lines in a cell, rather than for one word in each of many', () => {
		expect(widths(['1\ten rad med många små ord i sig'])).toEqual([
			[3, 3],
			[15, 30],
		]);
	});

	it('leave a word whole that has wide letters in it', () => {
		// The widths in figures of these words in the app's font, in bold.
		const words = { Maximum: 7.6, Number: 6.24, Hemman: 7, KOMMUN: 7.39, WWW: 4.76, ÆÆÆ: 4.74 };
		for (const [word, wide] of Object.entries(words)) {
			const [[least]] = widths([`${word}\t1`]);
			expect(least, word).toBeGreaterThanOrEqual(wide);
			expect(least, word).toBeLessThan(wide + 2);
		}
		// However many of them there are, a word that is too long is broken.
		expect(widths([`${'m'.repeat(30)}\t1`])[0]).toEqual([16, 30]);
	});

	it('spend no room on narrow letters', () => {
		// 6.1 figures wide.
		expect(widths(['tillfället\t-91.2111'])).toEqual([
			[8, 10],
			[8, 8],
		]);
	});

	it('are never narrower than one of their cells by itself', () => {
		const cells = ['7.25” x 7.25” x 3/16” (184 mm x 184 mm)', 'Persson', ''];
		const least = cells.map((text) => leastWidth([{ text }]));
		expect(least).toEqual([20, 7, 3].map((n) => `calc(${n}ch + 1rem + 1px)`));
		expect(tableOf([cells.join('\t')])!.columns).toBe(
			`minmax(${least[0]}, 39fr) minmax(${least[1]}, 7fr) minmax(${least[2]}, 3fr)`,
		);
	});

	it('are none where every line is one text', () => {
		expect(tableOf(['Anders', 'Persson'])).toBeNull();
		expect(tableOf([])).toBeNull();
		expect(tableOf(['Anders\t12', 'Persson'])?.cells).toBe(2);
	});
});

describe('how the rows of a table fit together', () => {
	/** Rows with so many cells each; `seen`: by a person. */
	const rows = (...cells: number[]) =>
		cells.map((count, i) => ({ id: i + 1, text: Array<string>(count).fill('x').join('\t') }));
	const said = (lines: Parameters<typeof fitOf>[0]) => {
		const { usual, odd, isInDoubt } = fitOf(lines);
		return [usual, [...odd], isInDoubt];
	};

	it('tells the rows that have more cells than most, or fewer', () => {
		expect(said(rows(3, 3, 2, 3, 3, 4, 3, 3, 3, 3))).toEqual([3, [3, 6], false]);
		expect(said(rows(5, 5, 5))).toEqual([5, [], false]);
	});
	it('has doubts about a table once more than one row in four is such a one', () => {
		expect(said(rows(3, 3, 3, 2))).toEqual([3, [4], false]);
		expect(said(rows(3, 3, 2))).toEqual([3, [3], true]);
		expect(said(rows(32, 37, 33, 33, 31, 64))).toEqual([33, [1, 2, 5, 6], true]);
	});
	it('takes the number in the middle for the usual one where none is more frequent', () => {
		expect(said(rows(24, 21, 30, 98))).toEqual([30, [1, 2, 4], true]);
		expect(said(rows(3, 3, 12, 12, 4))).toEqual([3, [3, 4, 5], true]);
		for (const widths of [
			[98, 10, 9, 2],
			[2, 98, 10, 9],
			[10, 2, 9, 98],
		])
			expect(fitOf(rows(...widths)).usual).toBe(10);
	});
	it('knows whether most rows have the usual number', () => {
		const isOfMost = (...cells: number[]) => fitOf(rows(...cells)).isOfMost;
		expect([isOfMost(3, 3, 2), isOfMost(3, 3, 2, 4), isOfMost(24, 21, 30)]).toEqual([
			true,
			false,
			false,
		]);
	});
	it('has none about two rows, nor about a line over the whole width', () => {
		expect(said(rows(2, 3))).toEqual([3, [1], false]);
		expect(said(rows(1, 3, 3, 1))).toEqual([3, [], false]);
	});
	it('takes a row for right that a person has found right, and not one that they corrected a cell of', () => {
		const [first, second, third] = rows(3, 3, 2);
		expect(said([first, second, { ...third, checked: true }])).toEqual([3, [], false]);
		const corrected = { ...third, edited: true };
		expect(said([first, second, corrected])).toEqual([3, [3], true]);
	});
	it('says between which numbers they are', () => {
		expect(fitOf(rows(3, 5, 2, 5))).toMatchObject({ least: 2, most: 5 });
	});
});
