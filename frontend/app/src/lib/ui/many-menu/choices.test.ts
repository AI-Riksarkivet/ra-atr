import { expect, it } from 'vitest';
import { inShort } from './choices.ts';

it('names as many of what is chosen as there is room for on a button', () => {
	expect(inShort(['Person'])).toBe('Person');
	expect(inShort(['Person', 'Place', 'Date'])).toBe('Person, Place, Date');
	expect(inShort(['Person', 'Place', 'Date', 'Money'])).toBe('Person, Place +2');
});
