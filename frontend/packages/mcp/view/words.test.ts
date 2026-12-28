// @vitest-environment node
import { EXPORT_FORMATS } from '@ra-atr/document';
import { MARKS } from '@ra-atr/page-viewer/light';
import { describe, expect, it } from 'vitest';
import { localeFor, WORDS } from './words.ts';

it('speaks Swedish to a chat that does, and English to all others', () => {
	expect(['sv', 'sv-SE', 'SV-fi'].map(localeFor)).toEqual(['sv', 'sv', 'sv']);
	expect(['en-GB', 'svx', 'de', undefined].map(localeFor)).toEqual(['en', 'en', 'en', 'en']);
});

describe.each(['en', 'sv'] as const)('in %s', (locale) => {
	const words = WORDS[locale];

	it('has a name for every format', () => {
		for (const { id } of EXPORT_FORMATS) expect(words.formats[id]).toBeTruthy();
	});

	it('has a name for everything that can be drawn over a page', () => {
		for (const mark of MARKS) expect(words.mark[mark]).toBeTruthy();
	});

	it('says one line, several, and none that is doubted', () => {
		expect(words.lines(1)).not.toBe(words.lines(2).replace('2', '1'));
		expect(words.unsure(0, 20)).not.toMatch(/\d/);
		expect(words.unsure(3, 20)).toMatch(/3.*20/);
	});
});
