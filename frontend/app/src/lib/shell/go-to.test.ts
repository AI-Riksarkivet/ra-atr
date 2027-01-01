import { describe, expect, it } from 'vitest';
import { fits } from './go-to.ts';

describe('what is found by typing', () => {
	it('has every word that was typed, in any order and case', () => {
		expect(fits('dom 1754', 'Domböcker för Uppvidinge 1754')).toBe(true);
		expect(fits('1754 DOM', 'Domböcker för Uppvidinge 1754')).toBe(true);
		expect(fits('dom 1755', 'Domböcker för Uppvidinge 1754')).toBe(false);
	});

	it('is found by any of its names, as a volume is by its reference code', () => {
		expect(fits('dom r0001', 'Domböcker', 'R0001203')).toBe(true);
	});

	it('is everything while nothing is typed', () => {
		expect(fits('  ', 'Logg')).toBe(true);
	});

	it('takes å for å, however it was written', () => {
		expect(fits('a\u030aker', 'Åkerbok')).toBe(true);
		expect(fits('aker', 'Åkerbok')).toBe(false);
	});
});
