import { describe, expect, it } from 'vitest';
import type { Rect } from '@ra-atr/document';
import { lettersOf } from './align.ts';
import { divide } from './divide.ts';
import type { Strip } from './strip.ts';

const [LEFT, LETTER, APART] = [100, 10, 40];

/** Rows of ink, each as wide as this text on it. */
const rowsOf = (...texts: string[]): Strip[] =>
	texts.map((text, r) => {
		const letters = text.split(' ').reduce((sum, word) => sum + lettersOf(word) + 1, -1);
		return { from: LEFT, to: LEFT + LETTER * letters, mid: APART * r, slope: 0 };
	});

/** What stands on each row of a text that was read as these lines. */
function divided(
	lines: string[],
	rows: Strip[],
	near: (word: number) => Rect | null = () => null,
	letter?: number,
) {
	let word = 0;
	const words = lines.flatMap((line) =>
		line.split(' ').map((text, k) => ({ text, near: near(word++), begins: k === 0 })),
	);
	const held = divide(words, rows, APART, letter)?.rows;
	return held?.map((parts) => parts.map(({ text }) => text).join(' '));
}

describe('divide', () => {
	it('fills the rows by how wide the words are', () => {
		const rows = ['en gång var en kung som', 'bodde i ett slott', 'vid havet i norr'];
		expect(divided([rows.join(' ')], rowsOf(...rows))).toEqual(rows);
	});

	it('begins each line of the text on a row of its own', () => {
		const rows = ['en gång var en kung som', 'bodde', 'i ett slott vid havet'];
		expect(divided([rows.slice(0, 2).join(' '), rows[2]!], rowsOf(...rows))).toEqual(rows);
		// As wide as the words are the last one of the first line would stand on the next row.
		expect(divided(['en kung som bodde', 'i norr'], rowsOf('en kung som', 'bodde i norr'))).toEqual(
			['en kung som bodde', 'i norr'],
		);
	});

	it('lets a long word go on in the next row', () => {
		const rows = ['protokoll vid samman-', 'träde den tolfte'];
		const got = divided(['protokoll vid sammanträde den tolfte'], rowsOf(...rows));
		expect(got).toEqual(rows);
	});

	it('leaves out a row of ink that is none of the text', () => {
		const rows = ['en gång var en kung som', 'av', 'bodde i ett slott vid'];
		const got = divided([`${rows[0]} ${rows[2]}`], rowsOf(...rows));
		expect(got).toEqual([rows[0], '', rows[2]]);
	});

	it('goes by where the words are thought to be where their widths do not tell', () => {
		const text = Array.from({ length: 7 }, () => 'namn').join(' ');
		const rows = rowsOf('namn namn namn namn', 'namn namn namn namn');
		/** Four on one row and three on the other: each looked at in its place. */
		const looked = (first: number) => (word: number) => {
			const [row, at] = word < first ? [0, word] : [1, word - first];
			const each = lettersOf('namn') + 1;
			return { x: LEFT + LETTER * each * at, y: APART * row - 10, w: 40, h: 20 };
		};
		const counts = (first: number) =>
			divided([text], rows, looked(first))?.map((row) => row.split(' ').length);
		expect(counts(4)).toEqual([4, 3]);
		expect(counts(3)).toEqual([3, 4]);
	});

	it('gives nothing where there are more lines than rows, unless it is known how wide a letter is', () => {
		const lines = ['en kung', 'bodde i ett slott', 'vid havet'];
		const rows = rowsOf(lines[0]!, lines[2]!);
		expect(divided(lines, rows)).toBeUndefined();
		expect(divided(lines, rows, undefined, LETTER)).toEqual([lines[0], lines[2]]);
	});
});

describe('lettersOf', () => {
	it('counts what a page shows of a formula', () => {
		expect(lettersOf(String.raw`\mathrm{CO_{2}}`)).toBe(lettersOf('CO2'));
		expect(lettersOf(String.raw`\(\alpha`)).toBe(1);
	});
});
