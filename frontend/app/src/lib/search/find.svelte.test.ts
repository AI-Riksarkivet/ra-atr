import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SMALL } from '@ra-atr/reading';
import type { Row } from '../../worker-meaning.ts';

const page = (id: string, ...texts: string[]) => ({
	id,
	lines: texts.map((text, i) => ({ id: i, text, bbox: { x: 0, y: 0, w: 1, h: 1 } })),
	groups: texts.map((_, i) => ({
		id: `${i}`,
		lineIds: [i],
		blockClass: i === 0 ? 'text' : 'marginalia',
	})),
});
const volume = {
	id: 'v',
	pages: [
		page('rent', 'två rum mot hyra'),
		page('horse', 'om en sak', 'en gammal märr'),
		page('mill', 'vid kvarnen'),
		page('church', 'i kyrkan'),
	],
};
/** In both of its pages stands the same word. */
const small = {
	id: 'small',
	pages: [page('flat', 'två rum mot hyra'), page('mare', 'hyra', 'en gammal märr')],
};
/** Many pages about something else: a word that is on two or three pages is rare then. */
const others = {
	id: 'others',
	pages: Array.from({ length: 20 }, (_, i) => page(`other-${i}`, 'vid bron')),
};
const volumes = [volume, small];
vi.mock('#lib/library/library.svelte.ts', () => ({
	titleOf: () => 'Volume',
	library: {
		volumes,
		volume: (id: string) => volumes.find((one) => one.id === id),
		changesOf: () => 0,
		meaningOf: async () => [],
		keepMeaning: () => {},
	},
}));
/** Points one way for what is about a horse, and another for all else. */
const rowFor = (text: string): Row =>
	Int8Array.from({ length: 384 }, (_, i) => (i === (/häst|märr/.test(text) ? 0 : 1) ? 127 : 0));
let question: Promise<Row | 'broken'>;
let questions = 0;
vi.mock('./meaning-model.ts', () => ({
	suitedModel: async () => SMALL,
	hasRoom: async () => true,
}));
vi.mock('./meanings.ts', () => ({
	meanings: {
		of: async (text: string) => {
			if (!text.startsWith('query: ')) return rowFor(text);
			questions++;
			return question;
		},
		stop: () => {},
	},
}));

const { find } = await import('./find.svelte.ts');
const { meaning } = await import('./meaning.svelte.ts');
const { EVERYTHING } = await import('./searched.ts');
const names = () => find.found?.pages.map(({ page, isAbout }) => [page.id, isAbout ?? false]);

beforeEach(async () => {
	volumes.splice(2);
	meaning.isOn = true;
	find.only = EVERYTHING;
	find.within = 'v';
	find.query = '';
	await find.look();
	await vi.waitFor(() => expect(meaning.isBusy).toBe(false));
});

describe('the search by words and by meaning', () => {
	it('has the words at once where the model is still on its way, and both once it is there', async () => {
		volumes.push(others);
		const { promise, resolve } = Promise.withResolvers<Row>();
		question = promise;
		find.query = 'hyra till häst';
		const looked = find.look();
		await vi.waitFor(() => expect(find.found?.query).toBe('hyra till häst'));
		expect(names()).toEqual([['rent', false]]);
		resolve(rowFor('häst'));
		await looked;
		expect(names()).toEqual([
			['rent', false],
			['horse', true],
		]);
	});

	it('shows of a page the passage that is about it, and says that it is there for that', async () => {
		question = Promise.resolve(rowFor('häst'));
		find.query = 'häst';
		await find.look();
		expect(names()).toEqual([['horse', true]]);
		const [found] = find.found!.pages;
		expect(found!.lines().map(({ text }) => text)).toEqual(['en gammal märr']);
		expect(found!.finds()).toMatchObject([{ group: '1', line: 1 }]);
	});

	it('has a page for its meaning also where the only word it shares is on every page', async () => {
		question = Promise.resolve(rowFor('häst'));
		find.within = 'small';
		await find.look();
		await vi.waitFor(() => expect(meaning.progress?.done).toBe(2));
		find.query = 'hyra till häst';
		await find.look();
		expect(names()).toEqual([['mare', true]]);
	});

	it('has a word that is everywhere say little also where the filter leaves one page with it', async () => {
		meaning.isOn = false;
		volumes.push(others);
		find.query = 'vid stölden';
		await find.look();
		expect(names()).toEqual([]);
	});

	it('says of a page that it only has a similar word, and has it after those with the word itself', async () => {
		meaning.isOn = false;
		const kept = {
			id: 'kept',
			pages: [
				page('misread', 'uid kvarneu', 'kvarneu'),
				page('said', 'en sak vid kvarnen som är gammal'),
			],
		};
		volumes.push(others, kept);
		find.within = 'kept';
		find.query = 'kvarnen';
		await find.look();
		expect(find.found!.pages.map((one) => [one.page.id, one.isSimilar])).toEqual([
			['said', false],
			['misread', true],
		]);
	});

	it('looks only at what the filter leaves', async () => {
		question = Promise.resolve(rowFor('häst'));
		find.query = 'häst';
		find.only = { ...EVERYTHING, kinds: ['text'] };
		await find.look();
		expect(names()).toEqual([]);
	});

	it('is one of words where the signs for just what is meant are typed, and where the model fails', async () => {
		volumes.push(others);
		const before = questions;
		find.query = '"häst"';
		await find.look();
		expect(names()).toEqual([]);
		expect(questions).toBe(before);
		question = Promise.resolve('broken');
		find.query = 'hyra åt häst';
		await find.look();
		expect(names()).toEqual([['rent', false]]);
		expect(meaning.failure).toBe('broken');
	});
});

it('what was searched for, and where, is there again after the page is loaded again', async () => {
	const store = new Map<string, string>();
	vi.stubGlobal('sessionStorage', {
		getItem: (name: string) => store.get(name) ?? null,
		setItem: (name: string, value: string) => store.set(name, value),
	});
	find.query = 'zink';
	// One of them has not come yet: it is kept too.
	find.volumes = ['small', 'later'];
	find.years = { from: 1874, to: null };
	find.only = { ...EVERYTHING, states: ['unsure'], tags: ['person'] };
	find.keep();
	const { query, years, only } = find;
	vi.resetModules();
	const again = (await import('./find.svelte.ts')).find;
	expect([again.query, again.years, again.only]).toEqual([query, years, only]);
	expect(again.volumes).toEqual(['small']);
	again.keep();
	expect(JSON.parse(store.get('ra-atr-search')!).volumes).toEqual(['small', 'later']);

	store.set('ra-atr-search', '{"query":3,"only":{"states":["moon"]},"years":"x"}');
	vi.resetModules();
	const odd = (await import('./find.svelte.ts')).find;
	expect([odd.query, odd.asked]).toEqual(['', 0]);
	vi.unstubAllGlobals();
	find.years = { from: null, to: null };
});

describe('a word that is still being typed', () => {
	it('keeps what was found while half of it fits nothing, and says so when no more comes', async () => {
		meaning.isOn = false;
		find.query = 'hyra';
		await find.look();
		expect(names()).toEqual([['rent', false]]);

		// More of the word came before it was said that nothing fits.
		find.query = 'zzzqqq';
		const half = find.look();
		await new Promise((done) => setTimeout(done, 100));
		expect(find.found?.query).toBe('hyra');
		find.query = 'kyrkan';
		await Promise.all([half, find.look()]);
		expect(names()).toEqual([['church', false]]);

		find.query = 'zzzqqq';
		await find.look();
		expect(names()).toEqual([]);
		expect(find.isLong).toBe(false);
	});
});
