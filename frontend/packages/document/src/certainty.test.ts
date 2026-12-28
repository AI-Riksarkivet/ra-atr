import { describe, expect, it } from 'vitest';
import { certaintyOf, certaintyOver } from './certainty.ts';
import type { Line } from './page.ts';

const line = (about: Partial<Line>): Line => ({
	id: 1,
	bbox: { x: 0, y: 0, w: 0, h: 0, confidence: 1 },
	text: 'Anno 1684',
	confidence: 0.9,
	complete: true,
	...about,
});

describe('how sure a line is', () => {
	it('is what the model said, in percent', () => {
		expect(certaintyOf(line({ confidence: 0.62 }))).toBeCloseTo(62);
	});

	it('is complete where a person has seen the line', () => {
		expect(certaintyOf(line({ confidence: 0.2, edited: true }))).toBe(100);
		expect(certaintyOf(line({ confidence: 0.2, checked: true }))).toBe(100);
	});

	it('is that of the other cells where a person has corrected one of a table’s row', () => {
		const bbox = { x: 0, y: 0, w: 0, h: 0 };
		const words = [
			{ text: 'Olof', bbox, certainty: 0.6 },
			{ text: '1684', bbox },
		];
		const row = line({ text: 'Olof\t1684', confidence: 0.8, words, edited: true });
		expect(certaintyOf(row)).toBeCloseTo(80);
		expect(certaintyOf({ ...row, checked: true })).toBe(100);
		// They have written in each, or nobody knows of any cell how sure the model was.
		expect(certaintyOf({ ...row, words: words.map(({ text }) => ({ text, bbox })) })).toBe(100);
		expect(certaintyOf({ ...row, words: undefined })).toBe(100);
		// A line that is no row is corrected as a whole.
		expect(certaintyOf({ ...row, text: 'Olof 1684' })).toBe(100);
	});

	it('is that of its words, too, where a single cell is left of a row, or was made a row of its own', () => {
		const bbox = { x: 0, y: 0, w: 0, h: 0 };
		const words = [{ text: 'Olof', bbox, certainty: 0.4 }];
		const cell = line({ text: 'Olof', confidence: 0.4, words, edited: true });
		for (const read of ['Olof\t1684', 'Olof\n1684', ''])
			expect(certaintyOf({ ...cell, read })).toBeCloseTo(40);
		for (const read of ['Olov', undefined]) expect(certaintyOf({ ...cell, read })).toBe(100);
	});

	it('is not known where the model does not say, or has not read', () => {
		expect(certaintyOf(line({ confidence: 0 }))).toBeNull();
		expect(certaintyOf(line({ complete: false }))).toBeNull();
	});
});

describe('how sure several lines are', () => {
	it('counts by their words', () => {
		const long = line({ text: 'Adolph Månsson Kest', confidence: 0.9 });
		const short = line({ text: 'A.', confidence: 0.5 });
		expect(certaintyOver([long, short])).toBeCloseTo(80);
		const empty = line({ text: '', confidence: 0.1 });
		expect(certaintyOver([long, line({ complete: false }), empty])).toBe(90);
		expect(certaintyOver([])).toBeNull();
	});

	it('is not known while it is not known for one of them', () => {
		expect(certaintyOver([line({ edited: true }), line({ confidence: 0 })])).toBeNull();
	});

	it('leaves out what a person has seen to, which says nothing of the model', () => {
		const unsure = line({ text: 'A.', confidence: 0.5 });
		const corrected = line({ text: 'Adolph Månsson Kest', confidence: 0, edited: true });
		const checked = line({ text: 'Adolph Månsson', confidence: 0.9, checked: true });
		expect(certaintyOver([corrected, unsure, checked])).toBeCloseTo(50);
		// Nothing of it is in doubt where they have seen to all.
		expect(certaintyOver([corrected, checked, line({ text: '', confidence: 0 })])).toBe(100);
	});
});
