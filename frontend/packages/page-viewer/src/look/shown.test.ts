import { describe, expect, it } from 'vitest';
import type { Line, LineGroup } from '@ra-atr/document';
import { marksOf, nearest, shownOn } from './shown.ts';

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

it('draws what is asked for, else the plainer one that comes next to it', () => {
	const has = marksOf({ groups: [block()], lines: [line()] });
	expect(nearest('lines', has)).toBe('lines');
	expect(nearest('attention', has)).toBe('lines');
	expect(nearest('regions', has)).toBe('regions');
	expect(nearest('attention', new Set())).toBe('regions');
});

it('draws one of them over the regions, and none over a bare page', () => {
	expect(shownOn('words', false)).toEqual({
		regions: true,
		lines: false,
		words: true,
		attention: false,
	});
	expect(shownOn('regions', false)).toMatchObject({ regions: true, lines: false, words: false });
	expect(shownOn('attention', false)).toMatchObject({ regions: true, attention: true });
	expect(Object.values(shownOn('lines', true))).toEqual([false, false, false, false]);
});
