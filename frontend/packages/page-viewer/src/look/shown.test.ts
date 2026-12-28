import { describe, expect, it } from 'vitest';
import type { Line, LineGroup } from '@ra-atr/document';
import { marksOf, shownOn, turned } from './shown.ts';

const box = { x: 0, y: 0, w: 10, h: 10 };
const line = (more: Partial<Line> = {}): Line => ({
	id: 0,
	bbox: { ...box, confidence: 1 },
	text: 'Anno 1688',
	confidence: 0,
	complete: true,
	...more,
});
const block = (more: Partial<LineGroup> = {}): LineGroup => ({
	id: 'a',
	name: 'a',
	lineIds: [0],
	collapsed: false,
	...more,
});
const looked = { spot: [64, 32] as [number, number], at: new Float32Array([1, 1, 1]) };

describe('marksOf', () => {
	const of = (group: LineGroup, ...lines: Line[]) => [...marksOf({ groups: [group], lines })];

	it('has a page’s lines where a detector found them, and only its regions where a page reader did', () => {
		expect(of(block(), line())).toEqual(['regions', 'lines']);
		expect(of(block({ reader: true }), line())).toEqual(['regions']);
		expect(of(block({ lineIds: [] }))).toEqual(['regions']);
	});

	it('has words once they are laid on the ink, and where the model looked if it said so', () => {
		const words = [
			{ text: 'Anno', bbox: box },
			{ text: '1688', bbox: box },
		];
		const reader = block({ reader: true });
		expect(of(reader, line({ words }))).toEqual(['regions']);
		expect(of(reader, line({ words, placed: true }))).toEqual(['regions', 'words']);
		expect(of(reader, line({ words: [{ ...words[0]!, looked }], placed: true }))).toEqual([
			'regions',
			'words',
			'attention',
		]);
	});
});

describe('what is drawn', () => {
	const has = new Set(['regions', 'words', 'attention'] as const);

	it('is all that is asked for at once, each by itself', () => {
		expect(shownOn(['regions', 'words', 'attention'], has)).toEqual({
			regions: true,
			lines: false,
			words: true,
			attention: true,
		});
		expect(shownOn(['words'], has)).toMatchObject({ regions: false, words: true });
		expect(Object.values(shownOn([], has))).toEqual([false, false, false, false]);
	});

	it('is nothing that the page does not have', () => {
		expect(shownOn(['regions', 'lines', 'attention'], new Set(['regions']))).toEqual({
			regions: true,
			lines: false,
			words: false,
			attention: false,
		});
	});

	it('gets one kind more, or one less, and the others stay', () => {
		expect(turned(['regions'], 'words')).toEqual(['regions', 'words']);
		expect(turned(['regions', 'words'], 'regions')).toEqual(['words']);
		expect(turned(['words'], 'words')).toEqual([]);
	});
});
