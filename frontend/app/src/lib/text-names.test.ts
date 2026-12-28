import { afterEach, describe, expect, it } from 'vitest';
import { wordsFor, type OwnPrompt } from '@ra-atr/reading';
import { setLocale } from './i18n.svelte.ts';
import { ownWords, promptInFull, promptInWords, textDate, textName } from './text-names.ts';

afterEach(() => setLocale('en'));

it('a text is called by what has read it, or by the file that it comes from', () => {
	const models = ['Gabriel/diffu-nemotron-parse-htr', 'nvidia/Nemotron-3.5-Parse'];
	expect(textName({ models })).toBe('Swemotron-HTR, Nemotron');
	expect(textName({ models, made: { at: 1, file: '0001.xml' } })).toBe('0001.xml');
	expect(textName({ models: [] })).toBe('Model not known');
});

describe('what a model was asked for a text', () => {
	const QWEN = 'Qwen3.5-9B';
	const said = (...prompts: OwnPrompt[]) => promptInWords({ models: [QWEN], prompts });

	it('is told where a person had chosen that', () => {
		expect([promptInWords({ models: [QWEN] }), said()]).toEqual([null, null]);
		expect(said({ words: 'Läs  sidan.\nSkriv av.' })).toBe('“Läs sidan. Skriv av.”');
		expect(said({ words: ' ' })).toBe('the picture alone');
		expect(said({ asRegions: true })).toBe('with regions');
		expect(said({ words: 'Läs sidan.', asRegions: true })).toBe('“Läs sidan.” · with regions');
		// Of a page that was read again in part.
		const [one, other] = [{ words: 'Läs.' }, { words: 'Skriv.' }];
		expect(said(one, other)).toBe('“Läs.”, “Skriv.”');
		expect(said(one, {})).toBe('“Läs.”, the usual one');
		expect(said(one, { words: ' ' })).toBe('“Läs.”, the picture alone');
		// What both have in common is said once.
		const held = { asRegions: true } as const;
		expect(said({ ...one, ...held }, { ...other, ...held })).toBe(
			'“Läs.”, “Skriv.” · with regions',
		);
		expect(said({ ...one, ...held }, one)).toBe('“Läs.” · with regions');
		expect(said(held, {})).toBe('the usual one · with regions');
	});

	it('is told from where it is no longer the usual one, which most begin with', () => {
		const { words } = wordsFor({ name: QWEN })!;
		expect(said({ words: `${words} Keep the long s.` })).toBe('“… Keep the long s.”');
		// The sentence that was changed within is there as a whole, or where that would be too long, the word.
		expect(said({ words: words.replace('Do not translate', 'Do not transliterate') })).toMatch(
			/^“… Do not transliterate, correct or/,
		);
		expect(said({ words: words.replace('of the page. Do', 'of the pages. Do') })).toMatch(
			/^“… pages\. Do not translate/,
		);
		// Of a prompt that only lacks something that is not to be seen, nor of one that is the usual one by now.
		const [first] = words.split('\n');
		for (const some of [first, first.slice(0, 48), words, `${words}\n`])
			expect(said({ words: some })).toMatch(/^“Read the text on this page and/);
		const regions = wordsFor({ name: QWEN }, true)!.words;
		expect(said({ words: `${regions} Keep the long s.`, asRegions: true })).toBe(
			'“… Keep the long s.” · with regions',
		);
	});

	it('is told in short, and as a whole where that is not all of it', () => {
		const words = 'Läs '.repeat(100);
		const long = said({ words })!;
		expect(long.length).toBeLessThan(90);
		expect(long).toMatch(/^“Läs Läs .*…”$/);
		expect(said({ words: 'a'.repeat(60) })).toBe(`“${'a'.repeat(60)}”`);
		expect(said({ words: 'a'.repeat(61) })).toBe(`“${'a'.repeat(60)}…”`);
		const text = (...prompts: OwnPrompt[]) => ({ models: [QWEN], prompts });
		expect(promptInFull(text({ words }))).toBe(words.trim());
		const own = `${wordsFor({ name: QWEN })!.words} Keep the long s.`;
		expect(promptInFull(text({ words: own }))).toBe(own);
		expect(promptInFull(text({ words: 'Läs.' }, { words: own }, {}))).toBe(`Läs.\n\n${own}`);
		const two = text({ words: 'Läs.' }, { words: 'Skriv.' });
		const held = text({ asRegions: true }, {});
		for (const all of [text(), text({ words: ' Läs  sidan.' }), held, two])
			expect(promptInFull(all)).toBeNull();
		expect(ownWords(text({ words: ' Läs sidan.' }))).toBe('Läs sidan.');
		expect([ownWords({}), ownWords(text({ words: ' ' }))]).toEqual(['', '']);
	});

	it('is told from where it parts from the others that it stands beside', () => {
		const alike = 'Läs sidan. Behåll långt s. Skriv av rad för rad, och lägg inget till som inte ';
		const of = (words: string) => ({ models: [QWEN], prompts: [{ words }] });
		const texts = ['', 'står där.', 'syns, och skriv u med båge.', 'syns, och skriv u utan båge.']
			.map((more) => of(alike + more))
			.concat({ models: [QWEN], prompts: [] });
		const beside = texts.map((text) => promptInWords(text, texts));
		const [first] = texts.map((text) => promptInWords(text));
		expect(first).toMatch(/^“Läs sidan. Behåll långt s\. .*…”$/);
		expect(texts.slice(0, 4).map((text) => promptInWords(text))).toEqual(Array(4).fill(first));
		expect(beside).toEqual([
			first,
			'“… står där.”',
			// These two part so soon that it is to be seen.
			'“… syns, och skriv u med båge.”',
			'“… syns, och skriv u utan båge.”',
			null,
		]);
		// One of two models knows no prompts, and one of the others has none of its own.
		const swemotron = 'Gabriel/diffu-nemotron-parse-htr';
		const read = { models: [swemotron, QWEN], prompts: [{ words: 'Läs.' }] };
		expect(promptInWords(read, [{ models: [QWEN], prompts: [{ asRegions: true }] }])).toBe(
			'“Läs.”',
		);
	});

	it('is another one for two prompts, wherever they part', () => {
		const alike = 'Läs sidan. Skriv av rad för rad och lägg inget till som inte står där '.repeat(
			3,
		);
		const same: string[] = [];
		for (const begins of ['', `${wordsFor({ name: QWEN })!.words} `])
			for (let at = 0; at < alike.length; at++) {
				const texts = ['a', 'b'].map((other) => ({
					models: [QWEN],
					prompts: [{ words: `${begins}${alike.slice(0, at)}${other}${alike.slice(at)}` }],
				}));
				const [one, other] = texts.map((text) => promptInWords(text, texts));
				if (one === other) same.push(`${at}: ${one}`);
			}
		expect(same).toEqual([]);
	});

	it('shows all that tells it from the others, where there is room for that', () => {
		const words =
			'Skriv av hela sidan rad för rad med alla tecken, och lägg inget till som inte står där, men hoppa över sidans nummer.';
		const others = [words.replace('som inte står', 'du inte ser'), words.replace('sidans', 'alla')];
		const texts = [words, ...others].map((own) => ({ models: [QWEN], prompts: [{ words: own }] }));
		expect(promptInWords(texts[0], texts)).toBe(
			'“… som inte står där, men hoppa över sidans nummer.”',
		);
	});
});

it('its date is told as people write it, and not where nobody knows it', () => {
	const made = { at: new Date(2026, 11, 25, 15, 12).getTime() };
	expect(textDate({ models: [], made })).toBe('Dec 25, 2026, 3:12 PM');
	setLocale('sv');
	expect(textDate({ models: [], made })).toBe('25 dec. 2026 15:12');
	expect(textDate({ models: [] })).toBe('');
});
