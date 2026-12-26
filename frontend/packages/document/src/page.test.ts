import { expect, it } from 'vitest';
import { asRead } from './page.ts';

it('what the model read of a line is there still when a person has changed it', () => {
	expect(asRead({ text: 'Svster' })).toBe('Svster');
	expect(asRead({ text: 'Syster', read: 'Svster', edited: true })).toBe('Svster');
	// It had read nothing there, or the line is one that the person has put on the page.
	expect(asRead({ text: 'Syster', edited: true })).toBe('');
});
