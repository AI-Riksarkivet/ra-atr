import { expect, it } from 'vitest';
import { copyFor, typeOf } from './pictures.ts';

it('has a kind by its name, whatever its case, where the name says one', () => {
	expect(['Brev.JPG', 'a.b.png', 'scan.tiff'].map(typeOf)).toEqual([
		'image/jpeg',
		'image/png',
		'image/tiff',
	]);
	expect(['Brev', 'jpg', 'notes.docx'].map(typeOf)).toEqual(['', '', '']);
});

it('is drawn from a larger copy only where the small one would look coarse', () => {
	// The small ones are 440 pixels high, and may be drawn a quarter larger.
	expect([copyFor(0), copyFor(550)]).toEqual([null, null]);
	expect([copyFor(551), copyFor(1100)]).toEqual([880, 880]);
	expect([copyFor(1101), copyFor(2200)]).toEqual([1760, 1760]);
	// There is an end to it: whoever wants to see more opens the page.
	expect(copyFor(9000)).toBe(1760);
});
