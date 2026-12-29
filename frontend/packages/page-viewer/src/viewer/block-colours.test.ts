import { describe, expect, it } from 'vitest';
import { blockColour, HUES } from './block-colours.ts';

describe('blockColour', () => {
	const none = { colour: null, kinds: {} };

	it('tells the kinds of block apart, and draws one that it does not know as plain text', () => {
		expect(blockColour('table', none)).toBe(HUES.violet);
		expect(blockColour('text', none)).toBe(HUES.teal);
		expect(blockColour('marginalia', none)).toBe(HUES.ochre);
		expect(blockColour('', none)).toBe(HUES.teal);
		expect(blockColour('constructor', none)).toBe(HUES.teal);
	});

	it('draws all of them in one colour, but for a kind that has its own', () => {
		const mostly = { colour: '#112233', kinds: { table: '#445566' } };
		expect(blockColour('text', mostly)).toBe('#112233');
		expect(blockColour('table', mostly)).toBe('#445566');
	});
});
