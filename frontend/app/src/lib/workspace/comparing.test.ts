// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contentOf } from '#lib/library/content.ts';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument, Made, TextVersion } from '#lib/types.ts';
import { asReadOf, textHere } from '#lib/library/versions.ts';
import { comparing, contentOfText } from './comparing.svelte.ts';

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

describe('the text at the left', () => {
	/** A line that a model has read, and a person has written since. */
	const correct = (page: ImageDocument): void => {
		page.lines = [
			{ id: 1, bbox: { x: 0, y: 0, w: 9, h: 9 }, text: 'Kära', read: 'Kåra', edited: true },
			{ id: 2, bbox: { x: 0, y: 9, w: 9, h: 9 }, text: 'Syster' },
			{ id: 3, bbox: { x: 0, y: 18, w: 9, h: 9 }, text: 'Hälsa', edited: true },
		].map((line) => ({
			confidence: 1,
			complete: true,
			...line,
			bbox: { ...line.bbox, confidence: 1 },
		}));
		page.lineCounter = 4;
		page.groups[0].lineIds = [1, 2, 3];
	};
	const said = async (text: Parameters<typeof contentOfText>[1], page = pages[0]) =>
		(await contentOfText(page, text))?.lines.map((line) => line.text);

	it('is the one on the page, or any other, which the next page has at the left as well', () => {
		const [first] = pages.map((page) => add(page, 'Tridis'));
		const [nemotron] = pages.map((page) => add(page, 'Nemotron'));
		comparing.with(pages[0], first);
		expect(comparing.ownOf(pages[0]).id).toBe('');
		comparing.with(pages[0], first, nemotron);
		const both = (page: ImageDocument) =>
			[comparing.ownOf(page), comparing.otherOf(page)!].map(({ models }) => models.join());
		expect(pages.map(both)).toEqual([
			['Nemotron', 'Tridis'],
			['Nemotron', 'Tridis'],
		]);
	});

	it('is never the same as the one at the right', () => {
		const tridis = add(pages[0], 'Tridis');
		const nemotron = add(pages[0], 'Nemotron');
		add(pages[1], 'Nemotron');
		comparing.with(pages[0], tridis, nemotron);
		// The other page has only one of the two.
		expect(comparing.otherOf(pages[1])!.models).toEqual(['Nemotron']);
		expect(comparing.ownOf(pages[1]).id).toBe('');
	});

	it('can be held against what the models had read there', async () => {
		const [page] = pages;
		correct(page);
		comparing.start();
		// Without another text it is what stands beside a corrected one.
		expect(comparing.otherOf(page)).toMatchObject({ isAsRead: true, seen: 0 });
		expect(await said(comparing.otherOf(page)!)).toEqual(['Kåra', 'Syster']);
		expect(await said(comparing.ownOf(page))).toEqual(['Kära', 'Syster', 'Hälsa']);
		expect(comparing.otherOf(pages[1])).toBeNull();
	});

	it('can be a reading of before, as it was read', async () => {
		const [page] = pages;
		const own = contentOf(page);
		correct(page);
		const corrected = library.putVersion(page, contentOf(page))!;
		Object.assign(page, own);
		const nemotron = add(page, 'Nemotron');
		expect(comparing.textsOf(page).map(({ id }) => id)).toEqual([
			'',
			nemotron.id,
			corrected.id,
			`read:${corrected.id}`,
		]);
		comparing.with(page, nemotron, asReadOf(corrected));
		expect(comparing.ownOf(page)).toMatchObject({ id: `read:${corrected.id}`, isAsRead: true });
		expect(await said(asReadOf(corrected))).toEqual(['Kåra', 'Syster']);
		expect(await said(corrected)).toEqual(['Kära', 'Syster', 'Hälsa']);
	});

	it('is a row for each line again that a person has made one of', async () => {
		const [page] = pages;
		correct(page);
		page.lines = page.lines.map((line) => (line.id === 1 ? { ...line, read: 'Kå\nra' } : line));
		const read = (await contentOfText(page, asReadOf(textHere(page))))!;
		expect(read.lines.map(({ text }) => text)).toEqual(['Kå', 'ra', 'Syster']);
		expect(read.groups[0].lineIds).toEqual([1, 4, 2]);
		// The page itself is as before.
		expect([page.lineCounter, page.groups[0].lineIds]).toEqual([4, [1, 2, 3]]);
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
