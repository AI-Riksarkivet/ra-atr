import { describe, expect, it } from 'vitest';
import type { Page } from '@ra-atr/document';
import { byLines, opening } from '../src/reading.fixtures.ts';
import { pagesOf } from '../src/reading.ts';
import { choiceOf, type Selected } from './choice.ts';
import { WORDS } from './words.ts';

const [left, right] = pagesOf(opening) as [Page, Page];
const [letter] = pagesOf(byLines) as [Page];
const nothing = { chosenGroup: null, chosenLine: null, chosenCell: null, chosenWord: null };
const chosen = (page: Page, what: Partial<typeof nothing | Record<string, unknown>>) =>
	choiceOf(page, { ...nothing, ...what }, null, WORDS.en);

it('is nothing where nothing is chosen, or what was is on another page', () => {
	expect(chosen(left, {})).toBeNull();
	expect(chosen(left, { chosenGroup: 'group-9' })).toBeNull();
	expect(chosen(left, { chosenLine: 99 })).toBeNull();
});

describe('a line', () => {
	it('is told with its doubts, and shown as far as its words go', () => {
		expect(chosen(left, { chosenLine: 0 })).toEqual({
			name: 'Line 1',
			said: 'line 1:\n\nAnno 1688',
			// Its words reach from 22 to 190, 12 to 32.
			area: { x: 12, y: 4, w: 188, h: 36 },
		});
		expect(chosen(left, { chosenLine: 1 })!.said).toBe('line 2:\n\nCommendera,[?] swarade han');
	});

	it('is shown with its region where nobody knows where it stands in it', () => {
		expect(chosen(left, { chosenLine: 1 })!.area).toEqual({ x: 20, y: 50, w: 250, h: 300 });
	});

	it('is shown where a line model found it, and not beyond the page', () => {
		expect(chosen(letter, { chosenLine: 0 })!.area).toEqual({ x: 0, y: 10, w: 227, h: 54 });
	});
});

describe('a word', () => {
	it('is told in its line, with how sure the model was of it, and shown with what stands round it', () => {
		expect(chosen(left, { chosenLine: 0, chosenWord: { line: 0, word: 1 } })).toEqual({
			name: '“1688”',
			said: 'the word “1688” in this line:\n\nAnno 1688\n\nThe model that read the page was 100 % sure of the word.',
			area: { x: 80, y: 2, w: 150, h: 40 },
		});
	});

	it('is of the line that is chosen', () => {
		const other = { chosenLine: 1, chosenWord: { line: 0, word: 1 } };
		expect(chosen(left, other)!.name).toBe('Line 2');
	});
});

describe('of a table', () => {
	it('a cell is told with its row', () => {
		expect(chosen(right, { chosenLine: 0, chosenCell: { line: 0, cell: 1 } })).toEqual({
			name: '“12 t:r”',
			said: 'the cell “12 t:r” in this row of a table:\n\nRogh[?] | 12 t:r[?]',
			area: { x: 10, y: 100, w: 280, h: 100 },
		});
	});

	it('a word is told with its row too', () => {
		const word = {
			chosenLine: 0,
			chosenCell: { line: 0, cell: 0 },
			chosenWord: { line: 0, word: 0 },
		};
		expect(chosen(right, word)!.said).toMatch(/^the word “Rogh” in this row of a table:\n\nRogh/);
	});

	it('a row is one where its cell is empty, too', () => {
		const empty = { chosenLine: 1, chosenCell: { line: 1, cell: 1 } };
		expect(chosen(right, empty)).toMatchObject({
			name: 'The row',
			said: 'this row of a table:\n\nKorn | ',
		});
	});
});

it('a region is told whole, by its kind', () => {
	expect(chosen(left, { chosenGroup: 'group-2' })).toEqual({
		name: 'Region 2',
		said: 'region 2 (Text):\n\nCommendera,[?] swarade han\nney',
		area: { x: 20, y: 50, w: 250, h: 300 },
	});
	// The model broke off before it said where this one is.
	expect(chosen(right, { chosenGroup: 'group-3' })!.area).toBeNull();
});

it('text that is marked is meant before what was chosen', () => {
	const marked: Selected = { text: 'Anno 1688\nCommendera', lines: [0, 1] };
	const choice = choiceOf(left, { ...nothing, chosenLine: 2 }, marked, WORDS.sv);
	expect(choice).toEqual({
		name: 'Den markerade texten',
		said: 'this passage:\n\nAnno 1688\nCommendera',
		area: { x: 20, y: 12, w: 250, h: 338 },
	});
	expect(choiceOf(right, nothing, { text: 'och', lines: [2] }, WORDS.en)!.area).toBeNull();
});
