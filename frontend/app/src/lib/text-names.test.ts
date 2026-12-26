import { afterEach, expect, it } from 'vitest';
import { setLocale } from './i18n.svelte.ts';
import { textDate, textName } from './text-names.ts';

afterEach(() => setLocale('en'));

it('a text is called by what has read it, or by the file that it comes from', () => {
	const models = ['Gabriel/diffu-nemotron-parse-htr', 'nvidia/Nemotron-3.5-Parse'];
	expect(textName({ models })).toBe('Swemotron-HTR, Nemotron');
	expect(textName({ models, made: { at: 1, file: '0001.xml' } })).toBe('0001.xml');
	expect(textName({ models: [] })).toBe('Model not known');
});

it('its date is told as people write it, and not where nobody knows it', () => {
	const made = { at: new Date(2026, 11, 25, 15, 12).getTime() };
	expect(textDate({ models: [], made })).toBe('Dec 25, 2026, 3:12 PM');
	setLocale('sv');
	expect(textDate({ models: [], made })).toBe('25 dec. 2026 15:12');
	expect(textDate({ models: [] })).toBe('');
});
