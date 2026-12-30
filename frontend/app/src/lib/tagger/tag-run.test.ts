import { beforeEach, describe, expect, it, vi } from 'vitest';
import { edits } from '#lib/library/edits.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { suggestions } from './suggestions.svelte.ts';
import { tagRun } from './tag-run.svelte.ts';

const { model, state } = vi.hoisted(() => ({
	/** Each page that is asked about waits here for its answer. */
	model: { asks: [] as { lines: readonly string[]; answer: (found: unknown) => void }[] },
	state: { read: [] as unknown[] },
}));
vi.mock('./tagger.ts', () => ({
	tagger: {
		find: (lines: readonly string[]) => new Promise((answer) => model.asks.push({ lines, answer })),
	},
}));
vi.mock('#lib/engine/reading.svelte.ts', () => ({
	reading: {
		get pages() {
			return state.read;
		},
	},
}));

const NAME = [{ line: 0, kind: 'person', from: 0, to: 1 }];
let volume: Volume;
let number = 0;

function write(page: ImageDocument, ...texts: string[]): void {
	const bbox = { x: 0, y: 0, w: 900, h: 50, confidence: 1 };
	page.lines = texts.map((text, id) => ({ id, text, bbox, confidence: 1, complete: true }));
	page.groups = [{ id: 'a', name: '', lineIds: texts.map((_, id) => id), collapsed: false }];
}
const settle = () => new Promise((done) => setTimeout(done));
async function answer(found: unknown = NAME): Promise<void> {
	model.asks.shift()!.answer(found);
	await settle();
}
const tags = () => volume.pages.map(({ lines }) => lines[0]?.tags?.length ?? 0);

beforeEach(() => {
	tagRun.stop();
	model.asks = [];
	state.read = [];
	const size = { width: 1000, height: 1000 };
	const pages = [1, 2, 3, 4].map((n) => ({ number: n, size }));
	// Each test has a volume of its own: what is suggested on a page is kept by the page's id.
	volume = library.addArchive({ id: `T${++number}`, title: 'Volume', pages });
	for (const page of volume.pages.slice(0, 3)) write(page, 'Anna och Karin');
});

describe('names that are looked for on many pages', () => {
	it('are, on one page after the other, where there is a text', async () => {
		void tagRun.start(volume, volume.pages, ['person']);
		expect(tagRun.now).toMatchObject({ at: 1, of: 3, left: null });
		expect(model.asks).toHaveLength(1);
		await answer();
		expect(tagRun.now).toMatchObject({ page: volume.pages[1], at: 2, of: 3 });
		await answer([]);
		await answer();
		expect(tagRun.now).toBeNull();
		const left = [...suggestions.left(volume.pages).keys()];
		expect(left).toEqual([volume.pages[0], volume.pages[2]]);
	});

	it('are looked for no further once it is stopped, and later on where it was', async () => {
		void tagRun.start(volume, volume.pages, ['person']);
		await answer();
		tagRun.stop();
		await answer();
		expect([tagRun.now, model.asks.length]).toEqual([null, 0]);
		expect(suggestions.left(volume.pages).size).toBe(2);
		expect(tagRun.pagesFor(volume.pages, ['person'])).toEqual([volume.pages[2]]);
		void tagRun.start(volume, volume.pages, ['person']);
		expect(tagRun.now).toMatchObject({ page: volume.pages[2], at: 1, of: 1 });
		await answer();
	});

	it('are looked for again on a page that says something else, and for other kinds', async () => {
		const [first] = volume.pages;
		void tagRun.start(volume, [first], ['person', 'place']);
		await answer();
		expect(tagRun.pagesFor([first], ['place', 'person'])).toEqual([]);
		expect(tagRun.pagesFor([first], ['person'])).toEqual([first]);
		edits.write(first, first.lines[0], 'Anna och Maria');
		expect(tagRun.pagesFor([first], ['place', 'person'])).toEqual([first]);
	});

	it('end with the first page where the model fails, which is told in that volume alone', async () => {
		void tagRun.start(volume, volume.pages, ['person']);
		await answer();
		await answer('away');
		expect([tagRun.now, model.asks.length]).toEqual([null, 0]);
		expect(tagRun.failedIn(volume)).toBe('away');
		expect(tagRun.failedIn({ ...volume })).toBeNull();
		void tagRun.start(volume, volume.pages, ['person']);
		expect(tagRun.failedIn(volume)).toBeNull();
		await answer();
		await answer();
	});

	it('are not looked for on a page that is being read, nor in a volume that is closed', async () => {
		state.read = [volume.pages[0]];
		void tagRun.start(volume, volume.pages, ['person']);
		expect(tagRun.now).toMatchObject({ page: volume.pages[1], of: 2 });
		library.remove(volume.id);
		await answer();
		expect([tagRun.now, model.asks.length]).toEqual([null, 0]);
	});

	it('are all accepted in one step, which is taken back from any of the pages', async () => {
		const told = vi.fn();
		edits.ontogether = told;
		void tagRun.start(volume, volume.pages, ['person']);
		for (let i = 0; i < 3; i++) await answer();
		edits.tagPages(volume.id, suggestions.left(volume.pages));
		expect(tags()).toEqual([1, 1, 1, 0]);
		expect(suggestions.left(volume.pages).size).toBe(0);
		expect(told).toHaveBeenLastCalledWith(
			expect.objectContaining({ how: 'made', places: 3, pages: 3, left: 0 }),
		);
		edits.undo(volume.pages[1]);
		expect(tags()).toEqual([0, 0, 0, 0]);
		expect(suggestions.left(volume.pages).size).toBe(3);
		edits.ontogether = null;
	});
});
