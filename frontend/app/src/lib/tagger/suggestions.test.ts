/** What is kept of the suggestions between two visits. The shelf is a stand-in. */
import { beforeEach, expect, it, vi } from 'vitest';
import { edits } from '#lib/library/edits.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { leftInBoth, type KeptSuggestions } from '#lib/library/shelf.ts';
import type { ImageDocument } from '#lib/types.ts';
import { Suggestions } from './suggestions.svelte.ts';

const { model } = vi.hoisted(() => ({ model: { found: [] as unknown } }));
vi.mock('./tagger.ts', () => ({ tagger: { find: async () => model.found } }));

const PERSON = { kind: 'person', from: 0, to: 1 };
const KINDS = ['person'];
let shelf: Map<string, KeptSuggestions>;
let volume: Volume;
let first: ImageDocument;
let number = 0;

beforeEach(() => {
	shelf = new Map();
	vi.spyOn(library, 'keepSuggestions').mockImplementation(({ id }, kept, areNew) => {
		const all = structuredClone({ ...kept, volumeId: '', pageNumber: 0, id });
		shelf.set(id, areNew ? all : leftInBoth(all, shelf.get(id)));
	});
	vi.spyOn(library, 'suggestionsIn').mockImplementation(async () =>
		structuredClone([...shelf.values()]),
	);
	const size = { width: 1000, height: 1000 };
	const pages = [1, 2].map((n) => ({ number: n, size }));
	volume = library.addArchive({ id: `S${++number}`, title: 'Volume', pages });
	first = volume.pages[0];
	const bbox = { x: 0, y: 0, w: 900, h: 50, confidence: 1 };
	first.lines = ['Anna och Karin', 'Olof'].map((text, id) => ({
		id,
		text,
		bbox,
		confidence: 1,
		complete: true,
	}));
	first.groups = [{ id: 'a', name: '', lineIds: [0, 1], collapsed: false }];
	model.found = [0, 1].map((line) => ({ line, ...PERSON }));
});

/** The app as it is opened again, with the volume as it is now: what is suggested on its first page. */
async function atTheNextVisit() {
	const suggestions = new Suggestions();
	await suggestions.restore(volume);
	return suggestions;
}
const linesOf = (all: readonly { line: number }[]) => all.map(({ line }) => line);

it('suggestions that nobody has answered are there at the next visit, and are not looked for again', async () => {
	const now = await atTheNextVisit();
	await now.ask(first, KINDS);
	now.drop(first, now.on(first)[0]);
	const next = await atTheNextVisit();
	expect(linesOf(next.on(first))).toEqual([1]);
	expect(next.hasLooked(first, KINDS)).toBe(true);
	expect(next.hasLooked(volume.pages[1], KINDS)).toBe(false);
});

it('a suggestion goes for good with what was answered or written anew by the next visit', async () => {
	await (await atTheNextVisit()).ask(first, KINDS);
	first.lines[0].tags = [PERSON];
	edits.write(first, first.lines[1], 'Olle');
	expect((await atTheNextVisit()).on(first)).toEqual([]);
	// The tag is taken away again, and the word is as it was.
	first.lines[0].tags = undefined;
	edits.write(first, first.lines[1], 'Olof');
	expect((await atTheNextVisit()).on(first)).toEqual([]);
});

it('suggestions of a page that is being read again are held against the text that it had', async () => {
	await (await atTheNextVisit()).ask(first, KINDS);
	library.hold(first);
	const { lines } = first;
	first.lines = [];
	const next = await atTheNextVisit();
	expect(next.on(first)).toEqual([]);
	first.lines = lines;
	library.release(first);
	expect(linesOf(next.on(first))).toEqual([0, 1]);
});

it('a volume that was closed and is opened again has nothing of what was suggested in it before', async () => {
	const now = await atTheNextVisit();
	await now.ask(first, KINDS);
	shelf.clear();
	await now.restore({ ...volume });
	expect(now.on(first)).toEqual([]);
});

it('what is asked while the kept ones are still to come is not written over by them', async () => {
	await (await atTheNextVisit()).ask(first, KINDS);
	const suggestions = new Suggestions();
	const { promise, resolve } = Promise.withResolvers<KeptSuggestions[]>();
	vi.spyOn(library, 'suggestionsIn').mockReturnValue(promise);
	const isBack = suggestions.restore(volume);
	const before = [...shelf.values()];
	model.found = [{ line: 1, ...PERSON }];
	await suggestions.ask(first, KINDS);
	resolve(before);
	await isBack;
	expect(linesOf(suggestions.on(first))).toEqual([1]);
});

it('what is answered in either of two windows is gone from both by the next visit', async () => {
	const one = await atTheNextVisit();
	await one.ask(first, KINDS);
	const other = await atTheNextVisit();
	one.drop(first, one.on(first)[0]);
	other.drop(first, other.on(first)[1]);
	expect((await atTheNextVisit()).on(first)).toEqual([]);
	// Asked anew they are all there.
	await one.ask(first, KINDS);
	expect(linesOf((await atTheNextVisit()).on(first))).toEqual([0, 1]);
});
