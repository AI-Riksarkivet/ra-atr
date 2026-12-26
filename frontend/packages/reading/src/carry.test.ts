import { describe, expect, it } from 'vitest';
import { carry } from './carry.ts';

const known = (...words: string[]) =>
	words.map((text, i) => ({ text, bbox: { x: 10 * (i + 1), y: 5, w: 8, h: 4 } }));
/** Where each word is, by the word of `known` whose place it has; 0 for none. */
const places = (text: string, before: ReturnType<typeof known>) =>
	carry(text, before).map(({ text, bbox }) => [text, bbox.x / 10]);

describe('carry', () => {
	it('gives the same words their places', () => {
		expect(places('Kära  Syster', known('Kära', 'Syster'))).toEqual([
			['Kära', 1],
			['Syster', 2],
		]);
	});
	it('puts a corrected word where the wrong one stood', () => {
		expect(places('Kära Syster och Broder', known('Kära', 'Svster', 'och', 'Broder'))).toEqual([
			['Kära', 1],
			['Syster', 2],
			['och', 3],
			['Broder', 4],
		]);
	});
	it('gives an added word no place, and those after a removed one theirs', () => {
		expect(places('Kära lilla Syster', known('Kära', 'Syster'))).toEqual([
			['Kära', 1],
			['lilla', 0],
			['Syster', 2],
		]);
		expect(places('Kära Syster', known('Kära', '—', 'Syster'))).toEqual([
			['Kära', 1],
			['Syster', 3],
		]);
	});
	it('gives both halves of a word that was cut in two its place', () => {
		expect(places('i går kom han', known('igår', 'kom', 'han'))).toEqual([
			['i', 1],
			['går', 1],
			['kom', 2],
			['han', 3],
		]);
		expect(places('igår kom han', known('i', 'går', 'kom', 'han'))).toEqual([
			['igår', 1],
			['kom', 3],
			['han', 4],
		]);
	});
	it('puts words written anew where the others stood', () => {
		expect(places('en annan rad', known('Kära', 'Syster', 'Anna'))).toEqual([
			['en', 1],
			['annan', 2],
			['rad', 3],
		]);
		expect(places('en ny och längre', known('Kära', 'Syster'))).toEqual([
			['en', 1],
			['ny', 1],
			['och', 2],
			['längre', 2],
		]);
		expect(places('Kära', [])).toEqual([['Kära', 0]]);
	});
	it('keeps how sure the model was of its own words', () => {
		const before = known('Kära', 'Svster').map((word, i) => ({ ...word, certainty: 0.9 - i / 2 }));
		expect(carry('Kära Syster', before).map(({ certainty }) => certainty)).toEqual([
			0.9,
			undefined,
		]);
	});
	it('gives each word a place of its own', () => {
		const before = known('Kära');
		carry('Kära', before)[0]!.bbox.x = 99;
		expect(before[0]!.bbox.x).toBe(10);
	});
});
