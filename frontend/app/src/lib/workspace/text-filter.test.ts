import { describe, expect, it } from 'vitest';
import type { Line } from '#lib/types.ts';
import {
	ALL_TEXT,
	askedFor,
	asksForLines,
	doubtsIn,
	isOfKind,
	lengthOf,
	passes,
	stateOf,
} from './text-filter.ts';

const nowhere = { x: 0, y: 0, w: 0, h: 0 };

const line = (about: Partial<Line>): Line => ({
	id: 1,
	bbox: { ...nowhere, confidence: 1 },
	text: 'Anno 1684',
	confidence: 0.9,
	complete: true,
	...about,
});

const words = (...certainties: number[]) =>
	certainties.map((certainty, i) => ({ text: `w${i}`, bbox: nowhere, certainty }));

it('knows no length of a line that is not read', () => {
	expect(lengthOf(line({ complete: false, text: '' }))).toBeNull();
	expect(lengthOf(line({}))).toBe(9);
});

describe('what a line asks for', () => {
	it('is a look, where a word of it was doubted', () => {
		const doubted = line({ confidence: 0.95, words: words(0.99, 0.4) });
		expect(stateOf(doubted)).toBe('unsure');
		expect(doubtsIn(doubted)).toEqual([[5, 9]]);
		expect(stateOf({ ...doubted, checked: true })).toBeNull();
		expect(stateOf({ ...doubted, edited: true })).toBe('corrected');
	});

	it('is a look at all of it, where nothing is known of its words', () => {
		expect(doubtsIn(line({ confidence: 0.5 }))).toEqual([[0, 9]]);
		expect(stateOf(line({ confidence: 0.9 }))).toBeNull();
	});
});

describe('a filter', () => {
	const low = { ...ALL_TEXT, certainty: { from: null, to: 70 } };
	const lowAndShort = { ...low, length: { from: null, to: 5 } };

	it('lets everything through that asks for nothing', () => {
		expect(passes(line({ confidence: 0, complete: false }), ALL_TEXT)).toBe(true);
		expect(askedFor(ALL_TEXT)).toBe(0);
		expect(asksForLines(ALL_TEXT)).toBe(false);
	});

	it('asks for lines by how sure they are, and how long', () => {
		const doubted = line({ confidence: 0.5 });
		expect(passes(doubted, low)).toBe(true);
		expect(passes(line({ confidence: 0.7 }), low)).toBe(false);
		expect(passes(doubted, lowAndShort)).toBe(false);
		expect(passes({ ...doubted, text: 'Anno' }, lowAndShort)).toBe(true);
		expect(askedFor(lowAndShort)).toBe(2);
	});

	it('leaves out a line whose certainty is not known, once it is asked for', () => {
		expect(passes(line({ confidence: 0 }), low)).toBe(false);
	});

	it('can be asked what it lets through but for one of its ranges', () => {
		const sure = line({ confidence: 0.9, text: 'Anno' });
		expect(passes(sure, lowAndShort, 'certainty')).toBe(true);
		expect(passes(sure, lowAndShort, 'length')).toBe(false);
	});

	it('asks for blocks by their kind', () => {
		const tables = { ...ALL_TEXT, kinds: ['table'] };
		expect(isOfKind({ blockClass: 'Table' }, tables)).toBe(true);
		expect(isOfKind({}, tables)).toBe(false);
		expect(asksForLines(tables)).toBe(false);
		expect(askedFor(tables)).toBe(1);
	});
});
