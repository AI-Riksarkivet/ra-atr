import { expect, it } from 'vitest';
import { cellOfWords, writtenBlocks } from './blocks.ts';
import { readerPage } from './fixtures.ts';

it('each word is in the cell that the tabs before it make', () => {
	expect(cellOfWords('Anders Persson\t12\t\tdaler silvermynt')).toEqual([0, 0, 1, 3, 3]);
	expect(cellOfWords(' ett  ord ')).toEqual([0, 0]);
	expect(cellOfWords('')).toEqual([]);
});

it('a table is written with its empty rows, and anything else only with what was read', () => {
	const written = (...texts: string[]) => {
		const page = readerPage();
		const line = { ...page.lines[0]!, confidence: 0.9 };
		page.lines = texts.map((text, id) => ({ ...line, id, text }));
		page.groups = [{ ...page.groups[0]!, lineIds: texts.map((_, id) => id) }];
		return writtenBlocks(page).map(({ lines }) =>
			lines.map(({ text, confidence }) => [text, confidence]),
		);
	};
	expect(written('Namn\tÅr', '\t', '', 'Olof\t1882')).toEqual([
		[
			['Namn\tÅr', 0.9],
			['\t', null],
			['Olof\t1882', 0.9],
		],
	]);
	expect(written('Kära', '\t', '', 'Syster')).toEqual([
		[
			['Kära', 0.9],
			['Syster', 0.9],
		],
	]);
	// A table with nothing in it is not one that was read.
	expect(written('\t', '\t')).toEqual([]);
});
