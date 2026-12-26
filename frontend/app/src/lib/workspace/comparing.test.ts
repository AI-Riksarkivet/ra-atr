// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contentOf } from '#lib/library/content.ts';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument, Made, TextVersion } from '#lib/types.ts';
import { comparing } from './comparing.svelte.ts';

let pages: ImageDocument[];

/** Have the page say what a model has read, or what stands in a file. */
function say(page: ImageDocument, model: string | null, made?: Made): void {
	const [id, name] = ['group-1', 'Text'];
	page.groups = [{ id, name, lineIds: [], collapsed: false, ...(model && { model }) }];
	page.made = made;
}
/** Give the page another text; the later ones are its last. */
let at = 0;
function add(page: ImageDocument, model: string | null, file?: string): TextVersion {
	const own = contentOf(page);
	say(page, model, { at: ++at, ...(file && { file }) });
	const version = library.putVersion(page, contentOf(page))!;
	Object.assign(page, own);
	return version;
}
const other = (page = pages[0]) => {
	const { models = [], made } = comparing.otherOf(page) ?? {};
	return made?.file ?? models.join();
};

beforeEach(() => {
	library.remove('R1');
	const size = { width: 1000, height: 1000 };
	const all = [1, 2].map((number) => ({ number, size }));
	({ pages } = library.addArchive({ id: 'R1', title: 'Volume', pages: all }));
	for (const page of pages) say(page, 'Swemotron-HTR');
	comparing.end();
	// The first text of the one page has the same id as that of the other, as when both are loaded at once.
	vi.spyOn(Date, 'now').mockReturnValue(1);
});
afterEach(() => void vi.restoreAllMocks());

describe('the text that a page is compared with', () => {
	it('is none until the person asks for it, nor where the page has no other', () => {
		add(pages[0], 'Nemotron');
		expect(comparing.otherOf(pages[0])).toBeNull();
		comparing.start();
		expect([other(), comparing.otherOf(pages[1])]).toEqual(['Nemotron', null]);
		comparing.end();
		expect(comparing.otherOf(pages[0])).toBeNull();
	});

	it('is the last one, if the person says no more', () => {
		add(pages[0], 'Tridis');
		add(pages[0], 'Nemotron');
		comparing.start();
		expect(other()).toBe('Nemotron');
	});

	it('is the one that the person has chosen, and on the next page the one by the same model', () => {
		const first = add(pages[0], 'Tridis');
		for (const page of pages) add(page, 'Nemotron');
		const theirs = add(pages[1], 'Tridis');
		add(pages[1], 'MiniCPM');
		comparing.with(pages[0], first);
		expect(comparing.otherOf(pages[0])).toEqual(first);
		expect(comparing.otherOf(pages[1])).toEqual(theirs);
		// The former choice says nothing of a comparison that is begun anew.
		comparing.end();
		comparing.start();
		expect(other()).toBe('Nemotron');
	});

	it('may be the older one of two by the same model', () => {
		const [old] = ['Nemotron', 'Nemotron'].map((model) => add(pages[0], model));
		comparing.with(pages[0], old);
		expect(comparing.otherOf(pages[0])).toEqual(old);
	});

	it('is the last one of a page that has none by that model', () => {
		const first = add(pages[0], 'Tridis');
		add(pages[1], 'Nemotron');
		add(pages[1], 'MiniCPM');
		comparing.with(pages[0], first);
		expect(other(pages[1])).toBe('MiniCPM');
	});

	it('is one that was brought along, whatever its file is called on each page', () => {
		const first = add(pages[0], null, '0001.xml');
		add(pages[1], 'A model named in the file', '0002.xml');
		add(pages[1], 'Nemotron');
		comparing.with(pages[0], first);
		expect([other(), other(pages[1])]).toEqual(['0001.xml', '0002.xml']);
	});

	it('is the one that stood on the page, once the two have changed places', () => {
		const nemotron = add(pages[0], 'Nemotron');
		for (const page of pages) add(page, 'Tridis');
		add(pages[1], 'Nemotron');
		add(pages[1], 'MiniCPM');
		comparing.with(pages[0], nemotron);
		const own = contentOf(pages[0]);
		say(pages[0], 'Nemotron');
		library.putVersion(pages[0], own, nemotron);
		expect(other()).toBe('Swemotron-HTR');
		// The page beside it has not changed: there it is as before.
		expect(other(pages[1])).toBe('Nemotron');
	});

	it('may be an older one by the same model', () => {
		const old = add(pages[0], 'Swemotron-HTR');
		for (const page of pages) add(page, 'Nemotron');
		add(pages[1], 'Swemotron-HTR');
		add(pages[1], 'Tridis');
		comparing.with(pages[0], old);
		expect([other(), other(pages[1])]).toEqual(['Swemotron-HTR', 'Swemotron-HTR']);
	});
});

describe('the two texts with the window to themselves', () => {
	it('begin to be compared by that, and are beside the page again after it', () => {
		comparing.fill(true);
		expect([comparing.isOn, comparing.isFull]).toEqual([true, true]);
		comparing.fill(false);
		expect([comparing.isOn, comparing.isFull]).toEqual([true, false]);
		comparing.end();
		comparing.fill(false);
		expect(comparing.isOn).toBe(false);
	});

	it('are the ones that were chosen before', () => {
		const first = add(pages[0], 'Tridis');
		add(pages[0], 'Nemotron');
		comparing.with(pages[0], first);
		comparing.fill(true);
		expect(other()).toBe('Tridis');
	});

	it('have it no longer once they are not compared any more, nor when they are again', () => {
		comparing.fill(true);
		comparing.end();
		expect(comparing.isFull).toBe(false);
		comparing.start();
		expect(comparing.isFull).toBe(false);
	});
});
