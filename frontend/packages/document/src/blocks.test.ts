import { expect, it } from 'vitest';
import { cellOfWords } from './blocks.ts';

it('each word is in the cell that the tabs before it make', () => {
	expect(cellOfWords('Anders Persson\t12\t\tdaler silvermynt')).toEqual([0, 0, 1, 3, 3]);
	expect(cellOfWords(' ett  ord ')).toEqual([0, 0]);
	expect(cellOfWords('')).toEqual([]);
});
