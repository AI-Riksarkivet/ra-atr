import { expect, it } from 'vitest';
import { cellsAsHtml, cellsAsText, cellsInText } from './copied-cells.ts';

it('a tab stands between two cells, and a line end behind each row', () => {
	const copied = 'Olof\t1882\r\nLars\t1883\r\n';
	const cells = [
		['Olof', '1882'],
		['Lars', '1883'],
	];
	expect(cellsInText(copied)).toEqual(cells);
	expect(cellsInText('Olof\t1882\nLars\t1883')).toEqual(cells);
	// Cells without a text have their place, and rows their own lengths.
	expect(cellsInText('Olof\t\t3\n\n\tLars\n')).toEqual([['Olof', '', '3'], [''], ['', 'Lars']]);
});

it('one text is one cell, also an empty one, and nothing is none', () => {
	expect(cellsInText('Olof Persson')).toEqual([['Olof Persson']]);
	expect(cellsInText('Olof Persson\n')).toEqual([['Olof Persson']]);
	expect(cellsInText('\r\n')).toEqual([['']]);
	expect(cellsInText('')).toEqual([]);
});

it('a ditto mark is a sign like any other, and holds nothing together', () => {
	expect(cellsInText('"\t"\n"\t"\n')).toEqual([
		['"', '"'],
		['"', '"'],
	]);
});

it('is given to a spreadsheet with a tab between two cells, and in quotes where a sign would part them', () => {
	expect(
		cellsAsText([
			['Olof', '1882'],
			['', '3'],
		]),
	).toBe('Olof\t1882\n\t3');
	// A ditto mark by itself would hold all the cells together up to the next one.
	expect(cellsAsText([['"', 'a "b"', 'a\tb', 'a\nb']])).toBe('""""\t"a ""b"""\t"a\tb"\t"a\nb"');
});

it('is given as a table too, in which no text is a part of the page', () => {
	expect(
		cellsAsHtml([
			['<b>', 'a & b'],
			['"', ''],
		]),
	).toBe('<table><tr><td>&lt;b></td><td>a &amp; b</td></tr><tr><td>"</td><td></td></tr></table>');
});
