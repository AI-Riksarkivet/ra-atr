import { describe, expect, it } from 'vitest';
import { compareTexts } from './compare/compare.ts';
import { cellsOf, piecesOf } from './pieces.ts';
import { rangesOf } from './search.ts';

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

describe('piecesOf', () => {
	it('sets the words apart that can be shown on the page, or that the model doubted', () => {
		expect(piecesOf(line)).toEqual([
			{ text: 'Kära', word: 0, placed: true },
			{ text: '  ' },
			{ text: 'Syster', word: 1, placed: true, unsure: 0.4 },
			{ text: ' och' },
		]);
		expect(piecesOf({ ...line, placed: false })).toEqual([
			{ text: 'Kära  ' },
			{ text: 'Syster', word: 1, unsure: 0.4 },
			{ text: ' och' },
		]);
	});

	it('marks what was found in them, and leaves them words', () => {
		expect(piecesOf(line, rangesOf(line.text, 'ra  sy'))).toEqual([
			{ text: 'Kä', word: 0, placed: true },
			{ text: 'ra', word: 0, placed: true, found: 0 },
			{ text: '  ', found: 0 },
			{ text: 'Sy', word: 1, placed: true, unsure: 0.4, found: 0 },
			{ text: 'ster', word: 1, placed: true, unsure: 0.4 },
			{ text: ' och' },
		]);
	});

	it('marks the words that another text has otherwise, and which letters of them', () => {
		const apart = (text: string, other: string) => compareTexts([text], [other]).lines[0]!.apart;
		expect(piecesOf(line, [], apart(line.text, 'Kära Systor och'))).toEqual([
			{ text: 'Kära', word: 0, placed: true },
			{ text: '  ' },
			{ text: 'Syst', word: 1, placed: true, unsure: 0.4, apart: 'word' },
			{ text: 'e', word: 1, placed: true, unsure: 0.4, apart: 'letters' },
			{ text: 'r', word: 1, placed: true, unsure: 0.4, apart: 'word' },
			{ text: ' och' },
		]);
		const text = 'Kära och';
		// The other one has a letter more: there is none here to mark.
		expect(piecesOf({ text }, [], apart(text, 'Kärra och'))).toEqual([
			{ text: 'Kära', apart: 'word' },
			{ text: ' och' },
		]);
		// What was found in it is marked as that too.
		expect(piecesOf({ text }, [[0, 2]], apart(text, 'Min och'))).toEqual([
			{ text: 'Kä', found: 0, apart: 'letters' },
			{ text: 'ra', apart: 'letters' },
			{ text: ' och' },
		]);
	});

	it('doubts nothing that a person has written or seen', () => {
		for (const seen of [{ edited: true }, { checked: true }])
			expect(piecesOf({ ...line, ...seen })[2]).toEqual({ text: 'Syster', word: 1, placed: true });
	});

	it('is the text itself where nothing is known of it', () => {
		expect(piecesOf({ text: 'Kära Syster' })).toEqual([{ text: 'Kära Syster' }]);
		expect(piecesOf({ text: '' })).toEqual([]);
	});
});

describe("a table's row", () => {
	it('says what a model takes for a name, apart from what a person has tagged', () => {
		const row = { text: 'Anna i Rye', tags: [{ kind: 'person', from: 0, to: 1 }] };
		expect(piecesOf(row, [], [], [{ kind: 'place', from: 2, to: 3 }])).toEqual([
			{ text: 'Anna', tag: 'person' },
			{ text: ' i ' },
			{ text: 'Rye', suggested: 'place' },
		]);
	});

	it('is cut at its tabs, and what goes over one is in both cells', () => {
		const row = { text: 'Anders\t\t12 daler' };
		expect(cellsOf(piecesOf(row, rangesOf(row.text, 's\t\t12')))).toEqual([
			[{ text: 'Ander' }, { text: 's', found: 0 }],
			[],
			[{ text: '12', found: 0 }, { text: ' daler' }],
		]);
		expect(cellsOf([])).toEqual([[]]);
	});

	it('has as many cells as the others, and the last ones are empty where it is short', () => {
		expect(cellsOf(piecesOf({ text: 'Anders' }), 3)).toEqual([[{ text: 'Anders' }], [], []]);
	});
});
