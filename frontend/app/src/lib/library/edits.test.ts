import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '@ra-atr/document';
import type { ImageDocument, Line, TextVersion } from '#lib/types.ts';
import { contentOf, putBack } from './content.ts';
import { edits } from './edits.svelte.ts';
import { library, type Volume } from './library.svelte.ts';

const size = { width: 2000, height: 1000 };
const halves = partsOf({ as: 'pages', turn: 0, at: 0.5 }, size);

const line = (id: number, x: number): Line => ({
	id,
	bbox: { x, y: 100, w: 400, h: 40, confidence: 0.9 },
	text: `line ${id}`,
	confidence: 0.8,
	complete: true,
});

let volume: Volume;
let page: ImageDocument;

beforeEach(() => {
	library.remove('R1');
	const pages = [1, 2, 3].map((number) => ({ number, size }));
	volume = library.addArchive({ id: 'R1', title: 'Volume', pages });
	page = volume.pages[1];
	page.lines = [line(0, 100), line(1, 200), line(2, 1300)];
	page.groups = [
		{ id: 'group-1', name: 'left', lineIds: [0, 1], collapsed: false },
		{ id: 'group-2', name: 'right', lineIds: [2], collapsed: false },
	];
	[page.lineCounter, page.groupCounter] = [3, 2];
});

const texts = ({ lines }: ImageDocument) => lines.map(({ text }) => text);
const ids = () => volume.pages.map(({ id }) => id);

describe('a correction', () => {
	it('is taken back and made again', () => {
		const before = contentOf(page);
		edits.write(page, page.lines[1], 'corrected');
		expect(page.lines[1]).toMatchObject({ text: 'corrected', edited: true, read: 'line 1' });
		const after = contentOf(page);
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: 1 });
		expect(contentOf(page)).toEqual(before);
		edits.redo(page);
		expect(contentOf(page)).toEqual(after);
		expect(edits.canRedo(page)).toBe(false);
	});

	it('that writes what was there says that it is right', () => {
		edits.write(page, page.lines[0], 'line 0');
		expect(page.lines[0]).toMatchObject({ text: 'line 0', checked: true });
		expect(page.lines[0].edited).toBeUndefined();
	});

	it('of a page that is right as it stands is one step, and leaves what was corrected', () => {
		edits.write(page, page.lines[0], 'corrected');
		page.lines[2].complete = false;
		const before = contentOf(page);
		edits.check(page);
		expect(page.lines.map(({ checked, edited }) => [checked, edited])).toEqual([
			[undefined, true],
			[true, undefined],
			[undefined, undefined],
		]);
		edits.undo(page);
		expect(contentOf(page)).toEqual(before);
		edits.redo(page);
		// There is nothing left to say, and nothing to take back.
		const last = edits.last(page);
		edits.check(page);
		expect(edits.last(page)).toBe(last);
	});

	it('leaves the words where they are shown, until they are laid on the ink again', () => {
		const words = ['Kära', 'Svster'].map((text, i) => ({
			text,
			bbox: { x: 100 * i, y: 100, w: 90, h: 40 },
		}));
		Object.assign(page.lines[1], { text: 'Kära Svster', words, placed: true });
		edits.write(page, page.lines[1], 'Kära Syster');
		expect(page.lines[1]).toMatchObject({ placed: true, stale: true });
		expect(page.lines[1].words?.map(({ text, bbox }) => [text, bbox.x])).toEqual([
			['Kära', 0],
			['Syster', 100],
		]);
		edits.undo(page);
		expect(page.lines[1]).toMatchObject({ placed: true, words });
		expect(page.lines[1].stale).toBeUndefined();
	});

	it('of a line that says where the model looked is made like any other', () => {
		const words = ['Kära', 'Svster'].map((text, i) => ({
			text,
			bbox: { x: 100 * i, y: 100, w: 90, h: 40 },
			looked: { spot: [64, 16] as [number, number], at: Float32Array.of(100 * i, 120, 1) },
		}));
		Object.assign(page.lines[1], { text: 'Kära Svster', words, placed: true });
		edits.write(page, page.lines[1], 'Kära Syster');
		expect(page.lines[1].text).toBe('Kära Syster');
		expect(page.lines[1].words?.map(({ looked }) => looked)).toEqual([words[0].looked, undefined]);
		edits.undo(page);
		expect(page.lines[1]).toMatchObject({ text: 'Kära Svster', words });
	});

	it('back to what the model read is no correction any more', () => {
		edits.write(page, page.lines[0], 'other');
		edits.write(page, page.lines[0], 'line 0');
		expect(page.lines[0]).toMatchObject({ text: 'line 0', checked: true });
		expect([page.lines[0].edited, page.lines[0].read]).toEqual([undefined, undefined]);
	});
});

it('a volume that is opened again has nothing to take back', () => {
	edits.write(page, page.lines[0], 'corrected');
	edits.arrange(volume.pages[0], halves);
	edits.undo(page);
	library.remove('R1');
	const pages = [1, 2, 3].map((number) => ({ number, size }));
	for (const page of library.addArchive({ id: 'R1', title: 'Volume', pages }).pages)
		expect([edits.canUndo(page), edits.canRedo(page)]).toEqual([false, false]);
});

describe('a correction that the window closes on', () => {
	let kept: Map<string, string>;
	/** What the browser's database has of the page when the next visit starts. */
	const nextVisit = (lines: Line[]) => {
		page.lines = lines;
		edits.takeUp();
	};

	beforeEach(() => {
		kept = new Map();
		vi.stubGlobal('localStorage', {
			getItem: (name: string) => kept.get(name) ?? null,
			setItem: (name: string, value: string) => kept.set(name, value),
			removeItem: (name: string) => kept.delete(name),
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('before it is kept is taken up by the next visit, and can be taken back there', () => {
		vi.spyOn(library, 'keepNow').mockReturnValue(new Promise(() => {}));
		edits.write(page, page.lines[1], 'corrected');
		nextVisit([line(0, 100), line(1, 200), line(2, 1300)]);
		expect(page.lines[1]).toMatchObject({ text: 'corrected', edited: true, read: 'line 1' });
		edits.undo(page);
		expect(texts(page)).toEqual(['line 0', 'line 1', 'line 2']);
	});

	it('leaves nothing to take up once it is kept', async () => {
		const keepNow = vi.spyOn(library, 'keepNow');
		keepNow.mockResolvedValueOnce(false);
		edits.write(page, page.lines[1], 'not kept');
		await keepNow.mock.results[0].value;
		expect(kept.size).toBe(1);
		keepNow.mockResolvedValueOnce(true);
		edits.write(page, page.lines[1], 'corrected');
		await vi.waitUntil(() => kept.size === 0);
		nextVisit([line(0, 100), line(1, 200), line(2, 1300)]);
		expect(texts(page)).toEqual(['line 0', 'line 1', 'line 2']);
	});

	it('before a later one is kept is not all that is taken up', async () => {
		const first = Promise.withResolvers<boolean>();
		vi.spyOn(library, 'keepNow').mockReturnValueOnce(first.promise);
		edits.write(page, page.lines[1], 'corrected');
		vi.spyOn(library, 'keepNow').mockReturnValue(new Promise(() => {}));
		edits.write(page, page.lines[1], 'once more');
		first.resolve(true);
		await new Promise((resolve) => setTimeout(resolve));
		nextVisit([line(0, 100), { ...line(1, 200), text: 'corrected' }]);
		expect(texts(page)).toEqual(['line 0', 'once more']);
	});

	it('is let go of where another text stands there by then', () => {
		vi.spyOn(library, 'keepNow').mockReturnValue(new Promise(() => {}));
		edits.write(page, page.lines[1], 'corrected');
		nextVisit([line(0, 100), { ...line(1, 200), text: 'read again' }]);
		expect(texts(page)).toEqual(['line 0', 'read again']);
		expect(kept.size).toBe(0);
	});
});

describe('while the page is read', () => {
	/** It is being read, line by line in the regions that it has, with this in their place so far. */
	const begin = (of: ImageDocument, ...lines: Line[]) => {
		library.hold(of);
		edits.beforeReading(of);
		of.lines = lines;
		for (const group of of.groups) group.lineIds = [];
		if (of.groups[0]) of.groups[0].lineIds = lines.map(({ id }) => id);
	};
	/** The reading is over; `isBack`: it has come to nothing, and the former text is there again. */
	const end = (of: ImageDocument, isBack = false) => {
		const former = library.formerOf(of)!;
		if (isBack) putBack(of, former);
		edits.readAgain(of, former, { isBack, isWhole: false });
		library.release(of);
	};
	const read = [line(3, 100), line(4, 200)];

	it('a correction of its former text is there again when nothing comes of the reading', () => {
		// The line that they are at gives way before they are done with it.
		const [, at] = page.lines;
		begin(page);
		edits.write(page, at, 'corrected');
		expect(texts(page)).toEqual([]);
		end(page, true);
		expect(texts(page)).toEqual(['line 0', 'corrected', 'line 2']);
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: 1 });
		expect(texts(page)).toEqual(['line 0', 'line 1', 'line 2']);
		expect(edits.canUndo(page)).toBe(false);
	});

	it('the way back leads through the new text to the former one, and what was changed in each', () => {
		edits.write(page, page.lines[0], 'before');
		library.hold(page);
		edits.beforeReading(page);
		expect(edits.canUndo(page)).toBe(false);
		edits.write(page, page.lines[1], 'corrected');
		page.lines = structuredClone(read);
		[page.groups[0].lineIds, page.groups[1].lineIds] = [[3], [4]];
		edits.write(page, page.lines[0], 'new');
		expect(edits.changedWhileRead(page)).toBe(true);
		end(page);
		const seen = [texts(page).join()];
		while (edits.canUndo(page)) {
			edits.undo(page);
			seen.push(texts(page).join());
		}
		expect(seen).toEqual([
			'new,line 4',
			'line 3,line 4',
			'before,corrected,line 2',
			'before,line 1,line 2',
			'line 0,line 1,line 2',
		]);
		while (edits.canRedo(page)) edits.redo(page);
		expect(texts(page)).toEqual(['new', 'line 4']);
	});

	it.each([true, false])('what is taken back meanwhile is taken back in both: %s', (isBack) => {
		library.hold(page);
		edits.beforeReading(page);
		edits.write(page, page.lines[1], 'corrected');
		edits.undo(page);
		expect(edits.canRedo(page)).toBe(true);
		end(page, isBack);
		expect(texts(page)).toEqual(['line 0', 'line 1', 'line 2']);
		expect(edits.canRedo(page)).toBe(false);
		// The reading itself is the only thing to take back, where it came to something.
		expect(edits.canUndo(page)).toBe(!isBack);
	});

	it('a region that is removed from both comes back into each once', () => {
		begin(page, ...structuredClone(read));
		edits.remove(page, page.groups[1]);
		edits.rename(page, page.groups[0], 'Named');
		expect(library.formerOf(page)?.groups.map(({ name }) => name)).toEqual(['Named']);
		for (const _ of [1, 2]) edits.undo(page);
		expect(library.formerOf(page)?.groups.map(({ name }) => name)).toEqual(['left', 'right']);
		expect(page.groups.map(({ name }) => name)).toEqual(['left', 'right']);
		end(page, true);
		expect(page.groups.map(({ lineIds }) => lineIds)).toEqual([[0, 1], [2]]);
		expect(texts(page).toSorted()).toEqual(['line 0', 'line 1', 'line 2']);
	});

	it('its first text is not lost by taking back what was done before it was there', () => {
		edits.remove(page, page.groups[0]);
		edits.remove(page, page.groups[0]);
		begin(page);
		page.groups = [{ id: 'group-3', name: 'Text', lineIds: [3, 4], collapsed: false }];
		page.lines = structuredClone(read);
		end(page);
		expect(edits.canUndo(page)).toBe(false);
		edits.write(page, page.lines[0], 'corrected');
		edits.undo(page);
		expect(edits.canUndo(page)).toBe(false);
	});

	it('that finds nothing on it, all that was done before can be taken back still', () => {
		for (const _ of [1, 2]) edits.remove(page, page.groups[0]);
		begin(page);
		end(page);
		for (const _ of [1, 2]) edits.undo(page);
		expect(texts(page).toSorted()).toEqual(['line 0', 'line 1', 'line 2']);
	});

	it('its scan is not made into other pages, nor is that taken back', () => {
		const blank = volume.pages[0];
		edits.arrange(blank, halves);
		const [left, right] = library.pagesBeside(blank);
		begin(right);
		edits.arrange(left, []);
		expect(library.pagesBeside(left)).toHaveLength(2);
		expect([edits.canUndo(left), edits.canUndo(right)]).toEqual([false, false]);
		end(right);
		expect(edits.canUndo(left)).toBe(true);
		edits.undo(left);
		expect(library.pagesBeside(left)).toHaveLength(1);
		// A new reading is a change like any other: what was taken back before it is not made again.
		begin(left);
		expect(edits.canRedo(left)).toBe(false);
	});

	it('the cut is not taken back from under what was read on the right page since', () => {
		const blank = volume.pages[0];
		edits.arrange(blank, halves);
		const [left, right] = library.pagesBeside(blank);
		begin(right);
		right.groups = [{ id: 'group-1', name: 'Text', lineIds: [3, 4], collapsed: false }];
		right.lines = structuredClone(read);
		end(right);
		expect([edits.canUndo(left), edits.canUndo(right)]).toEqual([false, false]);
		expect(library.pagesBeside(left)).toHaveLength(2);
	});
});

describe('the other texts of a page', () => {
	/** Read it as a whole by this model, which says that; `at`: when. */
	const read = (of: ImageDocument, model: string, said: string[], at = 1, isWhole = true) => {
		library.hold(of);
		edits.beforeReading(of);
		const from = of.lineCounter;
		of.lines = said.map((text, i) => ({ ...line(from + i, 100), text }));
		of.lineCounter += said.length;
		const id = `group-${++of.groupCounter}`;
		const lineIds = of.lines.map(({ id }) => id);
		of.groups = [{ id, name: 'Text', lineIds, collapsed: false, model }];
		if (isWhole) of.made = { at };
		edits.readAgain(of, library.formerOf(of)!, { isBack: false, isWhole });
		library.release(of);
	};
	const versions = (of = page) =>
		library.versionsOf(of).map(({ models, made }) => [...models, made?.at ?? made].join());
	const textIn = async (version: TextVersion, of = page) =>
		(await library.versionText(of, version))?.lines.map(({ text }) => text);

	beforeEach(() => {
		for (const group of page.groups) group.model = 'First model';
	});

	it('are what it said before each reading, the last one first', async () => {
		read(page, 'Second model', ['two'], 2);
		read(page, 'Third model', ['three'], 3);
		expect(versions()).toEqual(['Second model,2', 'First model,']);
		const [second, first] = library.versionsOf(page);
		expect([await textIn(second), await textIn(first)]).toEqual([
			['two'],
			['line 0', 'line 1', 'line 2'],
		]);
		expect([first.lines, second.lines]).toEqual([3, 1]);
		// Another page has none of them.
		expect(library.versionsOf(volume.pages[0])).toEqual([]);
	});

	it('have the reading that is taken back, and not the text that is there again', () => {
		read(page, 'Second model', ['two'], 2);
		edits.undo(page);
		expect([texts(page), versions()]).toEqual([['line 0', 'line 1', 'line 2'], ['Second model,2']]);
		edits.redo(page);
		expect([texts(page), versions()]).toEqual([['two'], ['First model,']]);
	});

	it('are none for a region that is read again, which is taken back as before', () => {
		read(page, 'Second model', ['two'], 2, false);
		expect(versions()).toEqual([]);
		edits.undo(page);
		expect([texts(page).length, versions()]).toEqual([3, []]);
	});

	it('are none where the same model says the same again, unless a person has worked on it', () => {
		const same = ['line 0', 'line 1', 'line 2'];
		read(page, 'First model', same, 2);
		expect(versions()).toEqual([]);
		// Another model that says the same is worth knowing of.
		read(page, 'Second model', same, 3);
		expect(versions()).toEqual(['First model,2']);
		edits.write(page, page.lines[0], page.lines[0].text);
		read(page, 'Second model', same, 4);
		expect(versions()).toEqual(['Second model,3', 'First model,2']);
		expect(library.versionsOf(page)[0].seen).toBe(1);
	});

	it('change places with the text of the page where one of them is used, there and back', async () => {
		read(page, 'Second model', ['two'], 2);
		edits.write(page, page.lines[0], 'TWO');
		expect(await edits.use(page, library.versionsOf(page)[0])).toBe(true);
		expect([texts(page), versions()]).toEqual([['line 0', 'line 1', 'line 2'], ['Second model,2']]);
		expect(await textIn(library.versionsOf(page)[0])).toEqual(['TWO']);
		edits.undo(page);
		expect([texts(page), versions()]).toEqual([['TWO'], ['First model,']]);
		edits.undo(page);
		expect(texts(page)).toEqual(['two']);
		for (const _ of [1, 2]) edits.redo(page);
		expect([texts(page).length, versions()]).toEqual([3, ['Second model,2']]);
	});

	it('are not put on a page that is being read, nor on one whose volume was closed', async () => {
		read(page, 'Second model', ['two'], 2);
		const [version] = library.versionsOf(page);
		library.hold(page);
		expect(await edits.use(page, version)).toBe(false);
		await edits.removeVersion(page, version);
		expect(versions()).toHaveLength(1);
		library.release(page);
		const using = edits.use(page, version);
		library.remove('R1');
		expect(await using).toBe(false);
	});

	it('are taken away one by one, and brought back', async () => {
		read(page, 'Second model', ['two'], 2);
		read(page, 'Third model', ['three'], 3);
		await edits.removeVersion(page, library.versionsOf(page)[0]);
		expect(versions()).toEqual(['First model,']);
		edits.undo(page);
		expect(versions()).toEqual(['Second model,2', 'First model,']);
		expect(await textIn(library.versionsOf(page)[0])).toEqual(['two']);
		edits.redo(page);
		expect(versions()).toEqual(['First model,']);
	});

	it('of the whole scan are those of its two pages too, each with its own half', async () => {
		read(page, 'Second model', ['two'], 2);
		edits.arrange(page, halves);
		const [, left, right] = volume.pages;
		expect([versions(left), versions(right)]).toEqual([['First model,'], ['First model,']]);
		const [first] = library.versionsOf(right);
		expect(await edits.use(right, first)).toBe(true);
		expect(texts(right)).toEqual(['line 2']);
		expect(right.lines[0].bbox.x).toBe(300);
		// The left page has its half still.
		expect([versions(left), texts(left)]).toEqual([['First model,'], ['two']]);
		edits.undo(right);
		expect([texts(right), versions(right)]).toEqual([[], ['First model,']]);
	});

	it('of one half are none of the whole scan, and are there again with the half', () => {
		edits.arrange(page, halves);
		const [, left, right] = volume.pages;
		read(left, 'Second model', ['two'], 2);
		expect([versions(left), versions(right)]).toEqual([['First model,'], []]);
		edits.arrange(left, []);
		expect(versions(volume.pages[1])).toEqual([]);
		edits.arrange(volume.pages[1], halves);
		expect(versions(volume.pages[1])).toEqual(['First model,']);
	});

	it('say nothing of what a person has said the scan is made into', async () => {
		read(page, 'Second model', ['two'], 2);
		edits.arrange(page, partsOf({ as: 'crop', turn: 0, to: { x: 0, y: 0, w: 0.9, h: 1 } }, size));
		expect(page.arrangedByHand).toBe(true);
		await edits.use(page, library.versionsOf(page)[0]);
		expect([page.arrangedByHand, page.part?.rect.w, page.imageSize?.width]).toEqual([
			true,
			1800,
			1800,
		]);
	});

	describe('from a file', () => {
		const loaded = (...said: string[]) => ({
			...contentOf(volume.pages[2]),
			groups: [{ id: 'group-1', name: 'Text', lineIds: said.map((_, i) => i), collapsed: false }],
			lines: said.map((text, i) => ({ ...line(i, 100), text })),
			lineCounter: said.length,
			made: { at: 5, file: '2.xml' },
		});

		it('are the text of a page that has none, which is taken back like a change', async () => {
			const [blank] = volume.pages;
			expect(await edits.load(blank, loaded('ett'))).toBe('text');
			expect([texts(blank), blank.made, versions(blank)]).toEqual([
				['ett'],
				{ at: 5, file: '2.xml' },
				[],
			]);
			edits.undo(blank);
			expect([texts(blank), versions(blank)]).toEqual([[], []]);
			edits.redo(blank);
			expect(texts(blank)).toEqual(['ett']);
		});

		it('stand beside the text that is there, once each', async () => {
			expect(await edits.load(page, loaded('ett'))).toBe('version');
			expect(await edits.load(page, loaded('ett'))).toBeNull();
			expect([texts(page).length, versions()]).toEqual([3, ['5']]);
			// Somebody has changed the file.
			expect(await edits.load(page, loaded('två'))).toBe('version');
			expect(versions()).toHaveLength(2);
			for (const _ of [1, 2]) edits.undo(page);
			expect([versions(), edits.canUndo(page)]).toEqual([[], false]);
		});

		it('are none of its other texts again, whatever their file is called', async () => {
			await edits.load(page, loaded('ett'));
			expect(
				await edits.load(page, { ...loaded('ett'), made: { at: 6, file: 'b.xml' } }),
			).toBeNull();
			// One of a model's, which was exported and comes back.
			const [group] = loaded('ett').groups;
			const read = { ...loaded('ett'), groups: [{ ...group, model: 'Nemotron' }] };
			expect(await edits.load(page, read)).toBe('version');
			expect(await edits.load(page, { ...read, made: { at: 7, file: 'c.xml' } })).toBeNull();
		});

		it('are no change of a page that they came with', async () => {
			const [blank] = volume.pages;
			expect(await edits.load(blank, loaded('ett'), { isChange: false })).toBe('text');
			expect(await edits.load(blank, loaded('två'), { isChange: false })).toBe('version');
			expect([texts(blank), versions(blank)]).toEqual([['ett'], ['5']]);
			expect([edits.canUndo(blank), edits.last(blank)]).toEqual([false, undefined]);
		});

		describe('that is loaded while the page is read', () => {
			/** The page is read, and this is loaded meanwhile; then the reading ends, with this for a text or with nothing. */
			const readAndLoad = async (of: ImageDocument, said: string | null) => {
				library.hold(of);
				edits.beforeReading(of);
				expect(await edits.load(of, loaded('ett'))).toBe('version');
				expect([versions(of), edits.changedWhileRead(of)]).toEqual([['5'], false]);
				const former = library.formerOf(of)!;
				if (said === null) putBack(of, former);
				else {
					of.lines = [{ ...line(3, 100), text: said }];
					of.groups = [{ id: 'group-3', name: 'Text', lineIds: [3], collapsed: false }];
					of.made = { at: 9 };
				}
				edits.readAgain(of, former, { isBack: said === null, isWhole: true });
				library.release(of);
			};

			it('can be taken back at once, and again when the page is read', async () => {
				library.hold(page);
				edits.beforeReading(page);
				await edits.load(page, loaded('ett'));
				edits.undo(page);
				expect([versions(), edits.canUndo(page)]).toEqual([[], false]);
				edits.redo(page);
				expect(versions()).toEqual(['5']);
			});

			it('stands beside the first text of a page, which stays when it is taken back', async () => {
				const [blank] = volume.pages;
				await readAndLoad(blank, 'new');
				expect([texts(blank), versions(blank)]).toEqual([['new'], ['5']]);
				edits.undo(blank);
				expect([texts(blank), versions(blank)]).toEqual([['new'], []]);
				expect(edits.canUndo(blank)).toBe(false);
			});

			it('is taken back after the reading that took the place of a text', async () => {
				const before = texts(page);
				await readAndLoad(page, 'new');
				expect([texts(page), versions().length]).toEqual([['new'], 2]);
				edits.undo(page);
				expect([texts(page), versions()]).toEqual([before, ['9', '5']]);
				edits.undo(page);
				expect([texts(page), versions(), edits.canUndo(page)]).toEqual([before, ['9'], false]);
			});

			it('is there where nothing comes of the reading, and taken back like before it', async () => {
				const before = texts(page);
				await readAndLoad(page, null);
				expect([texts(page), versions()]).toEqual([before, ['5']]);
				edits.undo(page);
				expect([texts(page), versions(), edits.canUndo(page)]).toEqual([before, [], false]);
			});
		});
	});
});

describe('a block that is removed', () => {
	it('leaves the record of its reading to another one that this wrote', () => {
		const rect = { x: 0, y: 0, w: 2000, h: 1000 };
		const groupIds = ['group-1', 'group-2'];
		page.reads = [{ id: 'read-1', rect, whole: true, status: 'done', groupIds }];
		for (const group of page.groups) group.readId = 'read-1';
		const records = () => page.reads?.map(({ id }) => id);
		edits.remove(page, page.groups[0]);
		expect(records()).toEqual(['read-1']);
		edits.remove(page, page.groups[0]);
		expect(records()).toEqual([]);
		for (const _ of groupIds) {
			edits.undo(page);
			expect(records()).toEqual(['read-1']);
		}
	});

	it('comes back in its place with its lines', () => {
		const before = contentOf(page);
		edits.remove(page, page.groups[0]);
		expect(texts(page)).toEqual(['line 2']);
		edits.undo(page);
		expect(contentOf(page)).toMatchObject({ groups: before.groups });
		expect(texts(page).toSorted()).toEqual(['line 0', 'line 1', 'line 2']);
	});
});

describe('a line that is removed', () => {
	it('comes back in its place in its block', () => {
		const before = contentOf(page);
		edits.removeLine(page, page.lines[0]);
		expect(texts(page)).toEqual(['line 1', 'line 2']);
		expect(page.groups[0].lineIds).toEqual([1]);
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: 0 });
		expect(contentOf(page)).toMatchObject({ groups: before.groups });
		expect(texts(page).toSorted()).toEqual(['line 0', 'line 1', 'line 2']);
		edits.redo(page);
		expect(page.groups[0].lineIds).toEqual([1]);
	});

	it('leaves its block, though it was the last one in it', () => {
		edits.removeLine(page, page.lines[2]);
		expect(page.groups.map(({ lineIds }) => lineIds)).toEqual([[0, 1], []]);
	});
});

describe('a line that is added', () => {
	const { id: _, ...added } = { ...line(0, 150), text: 'added', edited: true as const };

	it('stands after the one that is named, or as the first of its block, and is gone after Undo', () => {
		const before = contentOf(page);
		expect(edits.addLine(page, { group: 'group-1', line: 0 }, added)).toEqual({
			group: 'group-1',
			line: 3,
		});
		expect([page.groups[0].lineIds, page.lines.at(-1)]).toEqual([[0, 3, 1], { ...added, id: 3 }]);
		edits.addLine(page, { group: 'group-2', line: null }, added);
		expect(page.groups[1].lineIds).toEqual([4, 2]);
		expect(edits.undo(page)).toBeNull();
		edits.undo(page);
		expect(contentOf(page)).toMatchObject({ groups: before.groups, lines: before.lines });
		expect(edits.redo(page)).toEqual({ group: 'group-1', line: 3 });
		expect(page.groups[0].lineIds).toEqual([0, 3, 1]);
	});

	it('is one that no other line of the page is or has been', () => {
		edits.addLine(page, { group: 'group-1', line: 0 }, added);
		edits.undo(page);
		edits.addLine(page, { group: 'group-1', line: 1 }, added);
		expect([page.groups[0].lineIds, page.lineCounter]).toEqual([[0, 1, 4], 5]);
	});

	it('can say where the model looked', () => {
		const looked = { spot: [10, 10] as [number, number], at: new Float32Array([1, 2, 0.5]) };
		const words = [{ text: 'added', bbox: { x: 1, y: 1, w: 9, h: 9 }, looked }];
		edits.addLine(page, { group: 'group-1', line: 0 }, { ...added, words });
		edits.removeLine(page, page.lines.at(-1)!);
		edits.undo(page);
		expect(page.lines.at(-1)?.words).toEqual(words);
	});

	it('is none where its block is gone', () => {
		expect(edits.addLine(page, { group: 'group-9', line: null }, added)).toBeNull();
		expect([page.lines.length, edits.canUndo(page)]).toEqual([3, false]);
	});
});

describe('a box that is changed', () => {
	const box = { x: 90, y: 80, w: 500, h: 70 };

	it('is the block’s, whose text stays that of the box before', () => {
		const [group] = page.groups;
		group.rect = { x: 100, y: 100, w: 500, h: 40 };
		const before = contentOf(page);
		edits.reshape(page, { group: 'group-1', line: null }, box);
		expect(group).toMatchObject({ rect: box, reshaped: true, lineIds: [0, 1] });
		// Lines with places of their own stay where they are.
		expect(page.lines).toEqual(before.lines);
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: null });
		expect(contentOf(page)).toEqual({
			...before,
			groups: [{ ...before.groups[0], reshaped: undefined }, before.groups[1]],
		});
		edits.redo(page);
		expect(page.groups[0].rect).toEqual(box);
	});

	it('is none again after Undo where the block was kept without one', () => {
		const [group] = page.groups;
		group.rect = undefined;
		edits.reshape(page, { group: 'group-1', line: null }, box);
		expect(group.rect).toEqual(box);
		edits.undo(page);
		expect(group.rect).toBeUndefined();
	});

	it('is nobody’s where the line is gone by then', () => {
		const before = contentOf(page);
		edits.reshape(page, { group: 'group-1', line: 9 }, box);
		expect(contentOf(page)).toEqual(before);
		expect(edits.canUndo(page)).toBe(false);
	});

	it('is that of a page reader’s lines too, which have their block’s', () => {
		Object.assign(page.groups[0], { rect: { x: 100, y: 100, w: 500, h: 40 }, reader: true });
		edits.reshape(page, { group: 'group-1', line: null }, box);
		expect(page.lines.map(({ bbox: { x, w } }) => [x, w])).toEqual([
			[90, 500],
			[90, 500],
			[1300, 400],
		]);
	});

	it('is a line’s, whose outline goes along', () => {
		const [line] = page.lines;
		line.bbox.polygon = [
			{ x: 100, y: 100 },
			{ x: 500, y: 110 },
			{ x: 300, y: 140 },
		];
		const before = contentOf(page);
		edits.reshape(page, { group: 'group-1', line: 0 }, { x: 0, y: 200, w: 800, h: 80 });
		expect(page.lines[0]).toMatchObject({ text: 'line 0', reshaped: true });
		expect(page.lines[0].bbox).toEqual({
			x: 0,
			y: 200,
			w: 800,
			h: 80,
			confidence: 0.9,
			polygon: [
				{ x: 0, y: 200 },
				{ x: 800, y: 220 },
				{ x: 400, y: 280 },
			],
		});
		edits.undo(page);
		expect(page.lines[0].bbox).toEqual(before.lines[0].bbox);
		expect(page.lines[0].reshaped).toBeUndefined();
	});
});

describe('a scan that is made into other pages', () => {
	it('has its text on the two, which stand where the one stood', () => {
		edits.arrange(page, halves);
		expect(ids()).toEqual(['R1/1', 'R1/2', 'R1/2-right', 'R1/3']);
		const [, left, right] = volume.pages;
		expect([texts(left), texts(right)]).toEqual([['line 0', 'line 1'], ['line 2']]);
		expect(left.imageSize).toEqual({ width: 1000, height: 1000 });
		expect(right.lines[0].bbox.x).toBe(300);
		expect(library.page('R1/2-right')).toBe(right);
		expect(library.pagesBeside(right)).toEqual([left, right]);
	});

	it('goes back from either of them, and is cut again', () => {
		const before = contentOf(page);
		edits.arrange(page, halves);
		const cut = library.pagesBeside(page).map(contentOf);
		for (const side of [0, 1]) {
			edits.undo(library.pagesBeside(page)[side]);
			expect(ids()).toEqual(['R1/1', 'R1/2', 'R1/3']);
			expect(contentOf(library.page('R1/2')!)).toEqual(before);
			edits.redo(library.page('R1/2')!);
			expect(library.pagesBeside(page).map(contentOf)).toEqual(cut);
		}
	});

	it('takes the changes of a page back before the cut', () => {
		edits.arrange(page, halves);
		const right = library.page('R1/2-right')!;
		edits.write(right, right.lines[0], 'corrected');
		edits.undo(right);
		expect(texts(right)).toEqual(['line 2']);
		expect(ids()).toHaveLength(4);
		edits.undo(right);
		expect(ids()).toHaveLength(3);
	});

	it('has nothing of a right page to take back but the cut, once it is cut elsewhere', () => {
		edits.arrange(page, halves);
		const right = library.page('R1/2-right')!;
		edits.write(right, right.lines[0], 'corrected');
		edits.arrange(page, partsOf({ as: 'pages', turn: 0, at: 0.4 }, size));
		expect(right.part?.rect.x).toBe(800);
		edits.undo(right);
		expect(right.part?.rect.x).toBe(1000);
		expect(texts(right)).toEqual(['corrected']);
	});

	it('gives back the lines that stood outside of a crop', () => {
		const crop = partsOf({ as: 'crop', turn: 0, to: { x: 0, y: 0, w: 0.5, h: 1 } }, size);
		edits.arrange(page, crop);
		expect(texts(page)).toEqual(['line 0', 'line 1']);
		expect(page.arrangedByHand).toBe(true);
		edits.undo(page);
		expect(texts(page)).toEqual(['line 0', 'line 1', 'line 2']);
		expect(page.part).toBeUndefined();
	});

	it('leaves nothing to take back where nobody asked for it and nothing was read', () => {
		const blank = volume.pages[2];
		edits.arrange(blank, halves, false);
		expect(edits.canUndo(library.page('R1/3')!)).toBe(false);
		expect(edits.canUndo(library.page('R1/3-right')!)).toBe(false);
		edits.arrange(page, halves, false);
		expect(edits.canUndo(library.page('R1/2-right')!)).toBe(true);
		expect(library.page('R1/2')?.arrangedByHand).toBeUndefined();
	});
});
