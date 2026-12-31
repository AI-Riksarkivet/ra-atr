import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';
import { SAGA, SMALL } from '@ra-atr/reading';
import type { Row } from '../../worker-meaning.ts';

const shelf = new Map<string, readonly { text: string; row: Row }[]>();
const changes = new Map<string, number>();
vi.mock('#lib/library/library.svelte.ts', () => ({
	library: {
		changesOf: ({ id }: ImageDocument) => changes.get(id) ?? 0,
		meaningOf: async ({ id }: ImageDocument) => shelf.get(id) ?? [],
		keepMeaning: ({ id }: ImageDocument, all: readonly { text: string; row: Row }[]) =>
			void shelf.set(id, all),
	},
}));
const model = { asked: [] as string[], answer: async (_: string): Promise<unknown> => null };
const here = { model: SMALL, hasRoom: true };
vi.mock('./meaning-model.ts', () => ({
	suitedModel: async () => here.model,
	hasRoom: async () => here.hasRoom,
}));
vi.mock('./meanings.ts', () => ({
	meanings: {
		of: (text: string) => {
			model.asked.push(text);
			return model.answer(text);
		},
		stop: () => {},
	},
}));

/** Points along a number of its own for each of the things that a text can be about. */
const rowFor = (text: string): Row =>
	Int8Array.from({ length: 384 }, (_, i) =>
		(/horse|mare/.test(text) ? i === 0 : i === 1) ? 127 : 0,
	);

const pageOf = (id: string, ...texts: string[]): ImageDocument =>
	({
		id,
		lines: texts.map((text, i) => ({ id: i, text })),
		groups: texts.map((_, i) => ({ id: `${i}`, lineIds: [i] })),
	}) as unknown as ImageDocument;

/** The app as it is after it has been opened again. */
async function opened() {
	vi.resetModules();
	const { meaning } = await import('./meaning.svelte.ts');
	meaning.isOn = true;
	return meaning;
}

beforeEach(() => {
	shelf.clear();
	changes.clear();
	model.asked = [];
	model.answer = async (text) => rowFor(text);
	Object.assign(here, { model: SMALL, hasRoom: true });
});

describe('pages made ready for the search by meaning', () => {
	it('are found by the passage that is most like the question, within what is searched', async () => {
		const meaning = await opened();
		const page = pageOf('a', 'a rent for two rooms', 'an old mare');
		await meaning.makeReady([page, pageOf('empty')]);
		expect(meaning.progress).toEqual({ done: 1, total: 1, left: null });
		const row = (await meaning.ask('horse'))!;
		expect(meaning.mostAlike(row, page, page)).toEqual({ lines: [1], like: 1 });
		const part = { groups: [], lines: page.lines.slice(0, 1) };
		expect(meaning.mostAlike(row, page, part)).toEqual({ lines: [0], like: 0 });
	});

	it('are kept, and only a passage that says something else is done again', async () => {
		await (await opened()).makeReady([pageOf('a', 'one', 'two')]);
		model.asked = [];
		const meaning = await opened();
		const page = pageOf('a', 'one', 'two');
		await meaning.makeReady([page]);
		expect(model.asked).toEqual([]);
		page.lines[1]!.text = 'three';
		changes.set('a', 1);
		await meaning.makeReady([page]);
		expect(model.asked).toEqual(['passage: three']);
	});

	it('are searched again once they are there, also those of an earlier visit', async () => {
		await (await opened()).makeReady([pageOf('a', 'one')]);
		const meaning = await opened();
		const page = pageOf('a', 'one');
		// The question was there before the pages were.
		expect(await meaning.ask('horse')).toBeNull();
		await meaning.makeReady([page]);
		expect(meaning.rounds).toBe(1);
		// And that search changes nothing, so that it is the last.
		await meaning.makeReady([page]);
		expect(meaning.rounds).toBe(1);
	});

	it('wait where the person stops it, and go on from there', async () => {
		const meaning = await opened();
		const pages = [pageOf('a', 'one'), pageOf('b', 'two'), pageOf('c', 'three')];
		model.answer = async (text) => {
			if (!text.endsWith('two')) return rowFor(text);
			meaning.stop();
			return 'stopped';
		};
		await meaning.makeReady(pages);
		expect(meaning).toMatchObject({ isStopped: true, isBusy: false, failure: null });
		expect(meaning.progress).toMatchObject({ done: 1, total: 3 });
		model.answer = async (text) => rowFor(text);
		model.asked = [];
		meaning.goOn();
		await meaning.makeReady(pages);
		expect(model.asked).toEqual(['passage: two', 'passage: three']);
		expect(meaning.progress).toMatchObject({ done: 3, total: 3 });
	});

	it('say why there are none where the model cannot be had, until it is tried again', async () => {
		const meaning = await opened();
		const pages = [pageOf('a', 'one'), pageOf('b', 'two')];
		model.answer = async () => 'away';
		await meaning.makeReady(pages);
		await meaning.makeReady(pages);
		expect(meaning.failure).toBe('away');
		expect(model.asked).toHaveLength(1);
		expect(await meaning.ask('horse')).toBeNull();
		model.answer = async (text) => rowFor(text);
		meaning.goOn();
		await meaning.makeReady(pages);
		expect(meaning).toMatchObject({ failure: null, progress: { done: 2 } });
	});

	it('are none while nobody has asked for them: the model is not fetched', async () => {
		const meaning = await opened();
		meaning.isOn = false;
		await meaning.makeReady([pageOf('a', 'one')]);
		expect(await meaning.ask('horse')).toBeNull();
		expect(model.asked).toEqual([]);
	});

	it('are made by the better model where there is a card, and by the small one once that fails', async () => {
		here.model = SAGA;
		const [one, two] = ['one of four words', 'two of four words'];
		const saga = Int8Array.from({ length: SAGA.numbers }, () => 1);
		// To this one a scrap is like any question.
		const pages = [pageOf('a', one, 'a scrap'), pageOf('b', two)];
		model.answer = async () => saga;
		await (await opened()).makeReady(pages);
		expect(model.asked).toEqual([one, two]);

		const meaning = await opened();
		model.asked = [];
		await meaning.makeReady(pages);
		expect(model.asked).toEqual([]);
		model.answer = async (text) => (text.startsWith('query: ') ? rowFor(text) : 'broken');
		expect(await meaning.ask('horse')).toBeNull();
		expect(meaning).toMatchObject({ model: SMALL, failure: null });
		model.answer = async (text) => rowFor(text);
		await meaning.makeReady(pages);
		expect(meaning.progress).toMatchObject({ done: 2 });
		expect(await meaning.ask('horse')).toHaveLength(SMALL.numbers);
		// What each of them has made is kept.
		expect(shelf.get('a')!.map(({ row }) => row.length)).toEqual(
			[SAGA, SMALL, SMALL].map(({ numbers }) => numbers),
		);
	});

	it('are made by the small model where the card has no room', async () => {
		Object.assign(here, { model: SAGA, hasRoom: false });
		await (await opened()).makeReady([pageOf('a', 'one')]);
		expect(model.asked).toEqual(['passage: one']);
	});
});
