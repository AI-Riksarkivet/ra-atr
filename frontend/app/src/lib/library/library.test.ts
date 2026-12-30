/** What the browser keeps, and the app in more than one window, which share that. The shelf is a stand-in. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '@ra-atr/document';
import { t } from '#lib/i18n.svelte.ts';
import type { ImageDocument, Line } from '#lib/types.ts';
import { contentOf, type Content } from './content.ts';
import { scanName } from './library.svelte.ts';
import type { KeptScan, KeptVolume, Shelf, Windows } from './shelf.ts';
import type { SavedVolume } from './volume-file.ts';

const { db, shelf } = vi.hoisted(() => {
	const db = {
		volumes: new Map<string, KeptVolume>(),
		scans: new Map<string, KeptScan>(),
		pictures: new Map<string, Blob>(),
		/** What stands in the versions. */
		texts: new Map<string, Content>(),
		/** What the last window to open it is told of the others. */
		windows: null as Windows | null,
		isClosed: false,
		/** Which test it is. */
		test: 0,
		/** Whether it takes these scans. */
		takes: (_: readonly KeptScan[]): boolean => true,
		/** Called while a picture is being written. */
		onpicture: (_: Blob) => {},
		/** Called when a scan has been asked for, before it is given. */
		onscan: () => {},
	};
	const keyOf = (volumeId: string, number: number) => `${volumeId}/${number}`;
	const shelf = {
		volumes: async () => structuredClone([...db.volumes.values()]),
		volume: async (id: string) => structuredClone(db.volumes.get(id)),
		scans: async (id: string) =>
			structuredClone([...db.scans.values()].filter(({ volumeId }) => volumeId === id)),
		scan: async (id: string, number: number) => {
			const scan = structuredClone(db.scans.get(keyOf(id, number)));
			db.onscan();
			return scan;
		},
		thumbs: async () => new Map(),
		thumb: async () => undefined,
		picture: async (id: string, number: number) => db.pictures.get(keyOf(id, number)),
		files: async (id: string) =>
			[...db.pictures.keys()].flatMap((key) => {
				const [volume, number] = key.split('/');
				return volume === id ? Number(number) : [];
			}),
		keepVolume: async (volume: KeptVolume) =>
			void db.volumes.set(volume.id, structuredClone(volume)),
		keepScans: async (
			scans: readonly KeptScan[],
			texts: Parameters<Shelf['keepScans']>[1] = [],
		) => {
			if (!db.takes(scans)) throw new DOMException('No room', 'QuotaExceededError');
			for (const scan of scans)
				db.scans.set(keyOf(scan.volumeId, scan.pageNumber), structuredClone(scan));
			for (const { volumeId, pageNumber, id, text } of texts) {
				const key = `${keyOf(volumeId, pageNumber)}/${id}`;
				if (text) db.texts.set(key, structuredClone(text));
				else db.texts.delete(key);
			}
		},
		text: async (id: string, number: number, version: string) =>
			structuredClone(db.texts.get(`${keyOf(id, number)}/${version}`)),
		texts: async (volumeId: string, from: number, to: number) =>
			structuredClone(
				[...db.texts].flatMap(([key, text]) => {
					const [volume, number, id] = key.split('/');
					const isAsked = volume === volumeId && Number(number) >= from && Number(number) <= to;
					return isAsked ? { volumeId, pageNumber: Number(number), id, text } : [];
				}),
			),
		close: () => void (db.isClosed = true),
		keepPicture: async (id: string, number: number, picture: Blob) => {
			await Promise.resolve();
			db.pictures.set(keyOf(id, number), picture);
			db.onpicture(picture);
		},
		remove: async (id: string) => {
			db.volumes.delete(id);
			for (const store of [db.scans, db.pictures, db.texts])
				for (const key of store.keys()) if (key.startsWith(`${id}/`)) store.delete(key);
		},
	};
	return { db, shelf };
});
vi.mock('./shelf.ts', () => ({
	Shelf: {
		open: async (windows: Windows) => {
			db.windows = windows;
			const { test } = db;
			// A window keeps things a second later still. One of a test that is over does not reach into the next.
			return new Proxy(shelf, {
				get: (all, name: keyof typeof shelf) =>
					db.test === test ? all[name] : () => new Promise(() => {}),
			});
		},
	},
}));

/** What the windows tell each other through. */
let channels: Channel[];
class Channel {
	onmessage: ((e: { data: unknown }) => void) | null = null;
	constructor() {
		channels.push(this);
	}
	postMessage(data: unknown): void {
		for (const other of channels)
			if (other !== this) queueMicrotask(() => other.onmessage?.({ data: structuredClone(data) }));
	}
}

const size = { width: 1000, height: 1000 };
const line = (id: number, x: number, text: string): Line => ({
	id,
	bbox: { x, y: 100, w: 200, h: 40, confidence: 1 },
	text,
	confidence: 0.9,
	complete: true,
});

/** The app in another window. */
async function open() {
	vi.resetModules();
	const { library } = await import('./library.svelte.ts');
	const { edits } = await import('./edits.svelte.ts');
	await library.restore();
	const page = (id = 'R1/1'): ImageDocument => library.page(id)!;
	const texts = (id?: string) => page(id).lines.map(({ text }) => text);
	/** Write this for the line. */
	const write = (i: number, text: string) => edits.write(page(), page().lines[i], text);
	return { library, edits, page, texts, write };
}

/** The first window, with a volume of two scans, the first of which has been read. */
async function first() {
	const window = await open();
	const pages = [1, 2].map((number) => ({ number, size }));
	const [page] = window.library.addArchive({ id: 'R1', title: 'Volume', pages }).pages;
	page.lines = [line(0, 100, 'one'), line(1, 700, 'two')];
	page.groups = [{ id: 'group-1', name: 'Text', lineIds: [0, 1], collapsed: false }];
	[page.lineCounter, page.groupCounter] = [2, 1];
	window.library.changed(page);
	await window.library.keepNow();
	return window;
}

/** All windows have done what they had to. */
const done = () => new Promise((resolve) => setTimeout(resolve));
const kept = (id = 'R1/1') => db.scans.get(id)?.lines.map(({ text }) => text);

beforeEach(() => {
	channels = [];
	db.test++;
	db.volumes.clear();
	db.scans.clear();
	db.pictures.clear();
	db.texts.clear();
	Object.assign(db, { takes: () => true, onpicture: () => {}, onscan: () => {}, isClosed: false });
	const notes = new Map([['ra-atr-examples', 'given']]);
	vi.stubGlobal('BroadcastChannel', Channel);
	vi.stubGlobal('addEventListener', () => {});
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => notes.get(name) ?? null,
		setItem: (name: string, value: string) => notes.set(name, value),
		removeItem: (name: string) => notes.delete(name),
	});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('two windows of the app', () => {
	it('have what a person corrects in either of them', async () => {
		const [one, other] = [await first(), await open()];
		one.write(0, 'ONE');
		await done();
		expect(other.texts()).toEqual(['ONE', 'two']);
		other.write(1, 'TWO');
		await done();
		expect([one.texts(), other.texts(), kept()]).toEqual(Array(3).fill(['ONE', 'TWO']));
		// What this one did was to a text that is not the page's any more.
		expect([one.edits.canUndo(one.page()), other.edits.canUndo(other.page())]).toEqual([
			false,
			true,
		]);
	});

	it('have the same volumes, by the same names', async () => {
		const [one, other] = [await first(), await open()];
		one.library.addArchive({ id: 'R2', title: 'Another', pages: [{ number: 1, size }] });
		await done();
		one.library.rename(one.library.volume('R1')!, 'Renamed');
		await done();
		expect(other.library.volumes.map(({ title }) => title)).toEqual(['Renamed', 'Another']);
		one.library.remove('R1');
		// It has something of its own to keep of it still.
		other.library.keep(other.page());
		await done();
		await other.library.keepNow();
		expect(other.library.volumes.map(({ id }) => id)).toEqual(['R2']);
		expect([...db.volumes.keys(), ...db.scans.keys()]).toEqual(['R2']);
	});

	it('have a scan cut into the same pages', async () => {
		const [one, other] = [await first(), await open()];
		one.edits.arrange(one.page(), partsOf({ as: 'pages', turn: 0, at: 0.5 }, size));
		await done();
		expect([other.texts(), other.texts('R1/1-right')]).toEqual([['one'], ['two']]);
		expect(other.library.volume('R1')!.pages).toHaveLength(3);
		one.edits.undo(one.page());
		await done();
		expect(other.texts()).toEqual(['one', 'two']);
		expect(other.library.volume('R1')!.pages).toHaveLength(2);
	});

	it('leave the page alone that one of them is reading, and what it had before is the other’s', async () => {
		const [one, other] = [await first(), await open()];
		other.library.hold(other.page());
		other.page().lines = [line(2, 100, 'half of')];
		one.write(0, 'ONE');
		await done();
		expect(other.texts()).toEqual(['half of']);
		expect(other.library.formerOf(other.page())?.lines[0].text).toBe('ONE');
		// The pages that it is reading stay the same ones.
		one.edits.arrange(one.page(), partsOf({ as: 'pages', turn: 0, at: 0.5 }, size));
		await done();
		expect(other.library.volume('R1')!.pages).toHaveLength(2);
		// It tells of its own when that is whole.
		other.library.keep(other.page());
		await other.library.keepNow();
		await done();
		expect(one.library.volume('R1')!.pages).toHaveLength(3);
		other.library.release(other.page());
		other.library.changed(other.page());
		await other.library.keepNow();
		await done();
		expect([one.texts(), kept()]).toEqual([['half of'], ['half of']]);
	});

	it('have what is corrected in either while the reading of the page waits for its server', async () => {
		const [one, other] = [await first(), await open()];
		one.library.hold(one.page());
		one.page().lines = [];
		one.library.showFormer(one.page());
		one.write(0, 'ONE');
		await done();
		expect(other.texts()).toEqual(['ONE', 'two']);
		other.write(1, 'TWO');
		await done();
		expect([one.texts(), other.texts(), kept()]).toEqual(Array(3).fill(['ONE', 'TWO']));
		expect(one.library.formerOf(one.page())?.lines.map(({ text }) => text)).toEqual(['ONE', 'TWO']);
	});

	it('write nothing over the other’s that was found out without a person', async () => {
		const [one, other] = [await first(), await open()];
		one.write(0, 'ONE');
		await done();
		other.page().lines[1].placed = true;
		other.library.keepFound(other.page());
		await other.library.keepNow();
		expect(db.scans.get('R1/1')!.lines[1].placed).toBeUndefined();
		other.write(0, 'one of its own');
		await done();
		other.page().lines[0].placed = true;
		other.library.keepFound(other.page());
		await other.library.keepNow();
		expect(db.scans.get('R1/1')!.lines[0].placed).toBe(true);
	});

	it('that write at the same moment have the later one’s', async () => {
		const [one, other] = [await first(), await open()];
		db.onscan = () => {
			db.onscan = () => {};
			other.write(1, 'TWO');
		};
		one.write(0, 'ONE');
		await done();
		expect([one.texts(), other.texts(), kept()]).toEqual(Array(3).fill(['one', 'TWO']));
	});
});

describe('the words of a line, and its outline, are lists that nothing changes', () => {
	const areFrozen = ({ lines }: ImageDocument): boolean =>
		lines.length > 0 &&
		lines.every(({ words, bbox }) =>
			[words, bbox.polygon].every((list) => list && Object.isFrozen(list)),
		);
	/** Lines as they are read from what was kept, or from a file. */
	const withWords = (lines: readonly Line[]): Line[] =>
		lines.map((line) => {
			const { x, y, w, h } = line.bbox;
			const polygon = [
				{ x, y },
				{ x: x + w, y },
				{ x: x + w, y: y + h },
			];
			const words = [{ text: line.text, bbox: { x, y, w, h } }];
			return { ...line, bbox: { ...line.bbox, polygon }, words };
		});

	it('at the next visit, and in another window', async () => {
		const [one, other] = [await first(), await open()];
		one.page().lines = withWords([line(0, 100, 'one'), line(1, 700, 'two')]);
		one.library.changed(one.page());
		await one.library.keepNow();
		await done();
		expect(areFrozen(other.page())).toBe(true);
		expect(areFrozen((await open()).page())).toBe(true);
	});

	it('once the scan is made into other pages, and when that is taken back', async () => {
		const one = await first();
		one.page().lines = withWords([line(0, 100, 'one'), line(1, 700, 'two')]);
		one.edits.arrange(one.page(), partsOf({ as: 'pages', turn: 0, at: 0.5 }, size));
		expect([one.texts(), one.texts('R1/1-right')]).toEqual([['one'], ['two']]);
		expect(['R1/1', 'R1/1-right'].map((id) => areFrozen(one.page(id)))).toEqual([true, true]);
		one.edits.undo(one.page());
		expect([one.texts(), areFrozen(one.page())]).toEqual([['one', 'two'], true]);
	});
});

describe('what the browser does not take', () => {
	it('is tried again, and a warning stands there until then', async () => {
		const { library, write } = await first();
		vi.useFakeTimers();
		db.takes = () => false;
		write(0, 'ONE');
		expect(await library.keepNow()).toBe(true);
		await vi.advanceTimersByTimeAsync(5000);
		expect([library.keeps, kept()]).toEqual([false, ['one', 'two']]);
		db.takes = () => true;
		await vi.advanceTimersByTimeAsync(10_000);
		expect([library.keeps, kept()]).toEqual([true, ['ONE', 'two']]);
	});

	it('is no more than the page that it cannot take', async () => {
		const { library, page } = await first();
		const together: number[] = [];
		db.takes = (scans) => {
			together.push(scans.length);
			return scans.every(({ pageNumber }) => pageNumber !== 1);
		};
		page('R1/2').lines = [line(0, 100, 'three')];
		page().lines = [];
		for (const id of ['R1/1', 'R1/2']) library.changed(page(id));
		expect(await library.keepNow()).toBe(false);
		expect([kept(), kept('R1/2')]).toEqual([['one', 'two'], ['three']]);
		// All at once first: a window that is being closed gets no more than that done.
		expect(together).toEqual([2, 1, 1]);
	});

	it('is nobody’s loss once the volume is closed', async () => {
		const { library, write } = await first();
		db.takes = () => false;
		write(0, 'ONE');
		await done();
		expect(library.keeps).toBe(false);
		library.remove('R1');
		await done();
		expect(library.keeps).toBe(true);
	});
});

describe('what is new on many pages', () => {
	/** A volume of twenty scans, and how many of them are written at a time from now on. */
	async function many() {
		const window = await open();
		const pages = Array.from({ length: 20 }, (_, i) => ({ number: i + 1, size }));
		const volume = window.library.addArchive({ id: 'R1', title: 'Volume', pages });
		await done();
		const written: number[] = [];
		db.takes = ({ length }) => written.push(length) > 0;
		return { ...window, volume, written };
	}

	it('is kept some at a time, each once, and the window is not held', async () => {
		const { library, volume, written } = await many();
		vi.useFakeTimers();
		for (const page of volume.pages) library.changed(page);
		await vi.advanceTimersByTimeAsync(1500);
		expect(written).toEqual([8, 8, 4]);
		expect(db.scans.size).toBe(20);
	});

	it('is kept all at once where the window may be gone in a moment', async () => {
		const { library, volume, written } = await many();
		for (const page of volume.pages) library.changed(page);
		expect(await library.keepNow()).toBe(true);
		expect(written).toEqual([20]);
	});

	it('counts as kept once the browser has it all, after it has refused one of them', async () => {
		const { library, volume } = await many();
		db.takes = () => false;
		library.changed(volume.pages[0]);
		await library.keepNow();
		expect(library.keeps).toBe(false);
		db.takes = () => true;
		for (const page of volume.pages.slice(0, 2)) library.changed(page);
		await library.keepNow();
		expect(library.keeps).toBe(true);
	});
});

describe('the versions of a page', () => {
	/** A window whose first page has been read twice. */
	async function twice() {
		const window = await first();
		const { library, page } = window;
		library.putVersion(page(), { ...contentOf(page()), made: { at: 7 } });
		page().lines[0].text = 'again';
		library.changed(page());
		return window;
	}
	const idIn = ({ library, page }: Awaited<ReturnType<typeof open>>) =>
		library.versionsOf(page())[0]?.id;
	const said = async ({ library, page }: Awaited<ReturnType<typeof open>>, id: string) =>
		(await library.versionText(page(), { id }))?.lines.map(({ text }) => text);

	it('are kept with it, and are there at the next visit', async () => {
		const window = await twice();
		await window.library.keepNow();
		const id = idIn(window)!;
		expect(db.scans.get('R1/1')?.versions).toMatchObject([{ id, made: { at: 7 }, lines: 2 }]);
		expect([...db.texts.keys()]).toEqual([`R1/1/${id}`]);
		const next = await open();
		expect([next.texts(), idIn(next)]).toEqual([['again', 'two'], id]);
		expect(await said(next, id)).toEqual(['one', 'two']);
	});

	it('are in the other windows too, also where the page is being read there', async () => {
		const other = await open();
		const window = await first();
		await done();
		other.library.hold(other.page());
		window.library.putVersion(window.page(), contentOf(window.page()));
		window.library.changed(window.page());
		await window.library.keepNow();
		await done();
		const id = idIn(window)!;
		expect(idIn(other)).toBe(id);
		expect(await said(other, id)).toEqual(['one', 'two']);
		window.library.putVersion(window.page(), null, { id });
		window.library.changed(window.page());
		await window.library.keepNow();
		await done();
		expect([idIn(other), db.texts.size]).toEqual([undefined, 0]);
	});

	it('are there without the browser, which gets them as soon as it takes them', async () => {
		const window = await twice();
		const id = idIn(window)!;
		vi.useFakeTimers();
		db.takes = () => false;
		await window.library.keepNow();
		expect([window.library.keeps, db.texts.size]).toEqual([false, 0]);
		expect(await said(window, id)).toEqual(['one', 'two']);
		db.takes = () => true;
		await vi.advanceTimersByTimeAsync(10_000);
		expect([window.library.keeps, [...db.texts.keys()]]).toEqual([true, [`R1/1/${id}`]]);
	});

	it('are given for several pages at once, those that are kept and those that are not yet', async () => {
		const { library, page } = await first();
		const { pages } = library.volume('R1')!;
		const put = (on: number, at: number) =>
			library.putVersion(pages[on], { ...contentOf(page()), made: { at } })!;
		const keep = () => {
			for (const page of pages) library.changed(page);
			return library.keepNow();
		};
		const [one, gone] = [put(0, 1), put(1, 2)];
		await keep();
		library.putVersion(pages[1], null, gone);
		const [two, three] = [put(0, 3), put(1, 4)];
		const asked = library.versionTexts(pages);
		// They come to the others while those are being fetched.
		await keep();
		const textOf = await asked;
		const at = (on: number, version: { id: string }) => textOf(pages[on], version)?.made?.at;
		expect([at(0, one), at(0, two), at(1, three), at(1, gone)]).toEqual([1, 3, 4, undefined]);
		expect((await library.versionTexts([]))(page(), one)).toBeNull();
	});

	it('go with their volume', async () => {
		const window = await twice();
		await window.library.keepNow();
		window.library.remove('R1');
		await done();
		expect(db.texts.size).toBe(0);
	});

	it('each have an id of their own, also those that are gone', async () => {
		const { library, page } = await first();
		vi.spyOn(Date, 'now').mockReturnValue(1000);
		const text = contentOf(page());
		const [one, two] = [library.putVersion(page(), text)!, library.putVersion(page(), text)!];
		library.putVersion(page(), null, two);
		const three = library.putVersion(page(), text, one)!;
		expect(new Set([one.id, two.id, three.id]).size).toBe(3);
		expect(library.versionsOf(page()).map(({ id }) => id)).toEqual([three.id]);
	});
});

describe('windows with different versions of the app', () => {
	it('have what is new kept before the newer one gets it all, and say so', async () => {
		const { library, write } = await first();
		write(0, 'ONE');
		db.windows!.onoutdated();
		await done();
		expect([kept(), db.isClosed, library.outdated, library.keeps]).toEqual([
			['ONE', 'two'],
			true,
			true,
			false,
		]);
		// Closing it loses nothing until something is new in it.
		expect(library.isAhead).toBe(false);
		write(1, 'TWO');
		await done();
		expect([kept(), library.isAhead]).toEqual([['ONE', 'two'], true]);
	});

	it('wait for the older ones to be closed', async () => {
		vi.resetModules();
		const { Shelf } = await import('./shelf.ts');
		const { library } = await import('./library.svelte.ts');
		let give: () => void = () => {};
		vi.spyOn(Shelf, 'open').mockImplementation(({ onwait }) => {
			onwait();
			return new Promise((resolve) => (give = () => resolve(shelf as unknown as Shelf)));
		});
		const restoring = library.restore();
		expect([library.waits, library.restored]).toEqual([true, false]);
		give();
		await restoring;
		expect([library.waits, library.restored]).toEqual([false, true]);
	});
});

describe('a volume that was saved as a file', () => {
	const scan = (volumeId: string, pageNumber: number, text?: string): KeptScan => ({
		volumeId,
		pageNumber,
		name: `${pageNumber}.jpg`,
		imageSize: size,
		groups: text ? [{ id: 'group-1', name: 'Text', lineIds: [0], collapsed: false }] : [],
		groupCounter: 1,
		lines: text ? [line(0, 100, text)] : [],
		lineCounter: 1,
	});
	const savedOf = (id: string, ...texts: string[]): SavedVolume => ({
		at: new Date(),
		volume: {
			id,
			title: 'Brev',
			kind: id.startsWith('files') ? 'files' : 'archive',
			addedAt: 1,
			pages: texts.map((_, i) => ({ number: i + 1, size })),
		},
		scans: texts.map((text, i) => scan(id, i + 1, text)),
		pictures: new Map(texts.map((text, i) => [i + 1, new File([text], `${i + 1}.jpg`)] as const)),
		texts: [],
		missing: { texts: [], versions: [], pictures: [] },
	});

	it('is there with its text and its pictures, and at the next visit too', async () => {
		const { library } = await open();
		const volume = library.addSaved(savedOf('files-a1', 'ett', 'två'));
		expect(library.volumes).toEqual([volume]);
		expect(volume.pages.map(({ lines }) => lines[0].text)).toEqual(['ett', 'två']);
		expect(volume.addedAt).toBeGreaterThan(1);
		await library.keepNow();
		await done();
		const next = await open();
		const [page] = next.library.volume('files-a1')!.pages;
		expect(page.lines[0].text).toBe('ett');
		expect(await db.pictures.get('files-a1/2')!.text()).toBe('två');
	});

	it('takes the place of the same one, and nothing is left of that', async () => {
		const { library, write } = await first();
		write(0, 'Corrected here');
		const before = library.volume('R1')!;
		const volume = library.addSaved(savedOf('R1', 'From the file'));
		await library.keepNow();
		await done();
		expect(library.volumes).toEqual([volume]);
		expect(volume).not.toBe(before);
		expect([...db.scans.keys()]).toEqual(['R1/1']);
		expect(kept()).toEqual(['From the file']);
	});

	it('does so while the pictures of that are still being copied, of which no more come', async () => {
		const { library } = await open();
		library.addSaved(savedOf('files-a1', 'ett', 'två', 'tre'));
		const written: Blob[] = [];
		db.onpicture = (picture) => {
			if (written.push(picture) === 1) library.addSaved(savedOf('files-a1', 'ny', 'andra'));
		};
		await done();
		await done();
		expect(await Promise.all(written.map((each) => each.text()))).toEqual(['ett', 'ny', 'andra']);
		expect(library.volumes.map((volume) => library.isTakingIn(volume))).toEqual([false]);
	});

	it('is the newer one in the other windows too', async () => {
		const [one, other] = [await first(), await open()];
		one.library.addSaved(savedOf('R1', 'From the file'));
		await one.library.keepNow();
		await done();
		await done();
		expect(other.library.volume('R1')!.pages).toHaveLength(1);
		expect(other.texts()).toEqual(['From the file']);
	});

	const saving = async (window: Awaited<ReturnType<typeof open>>, id: string) => {
		const scans = [];
		for await (const each of window.library.scansOf(window.library.volume(id)!)) scans.push(each);
		return scans;
	};

	it('is made of its scans as they are now, each with its picture', async () => {
		const window = await open();
		const { id, pages } = window.library.addSaved(savedOf('files-a1', 'ett', 'två'));
		window.edits.write(pages[0], pages[0].lines[0], 'ETT');
		// The first is from the memory, the second from the shelf.
		const scans = await saving(window, id);
		expect(scans.map(({ scan }) => scan.lines[0].text)).toEqual(['ETT', 'två']);
		expect(await Promise.all(scans.map(({ picture }) => picture!.text()))).toEqual(['ett', 'två']);
		// Nothing in it holds in this window only.
		const own = ['id', 'imageUrl', 'imageError', 'thumbUrl'];
		expect(Object.keys(scans[1].scan).filter((key) => own.includes(key))).toEqual([]);
		expect(window.library.keptVolume(window.library.volume(id)!).pages).toEqual([
			{ number: 1, size },
			{ number: 2, size },
		]);
	});

	it('has both pages of an opening in one scan', async () => {
		const window = await first();
		const { library, page } = window;
		library.arrange(page(), partsOf({ as: 'pages', turn: 0, at: 0.5 }, size));
		const [scan] = await saving(window, 'R1');
		expect([scan.scan.part?.side, scan.scan.right?.part?.side]).toEqual(['left', 'right']);
		expect(library.keptVolume(library.volume('R1')!).pages[0]).toEqual({ number: 1, size });
	});

	it('comes with its versions one by one, but for a damaged one, and is saved with them', async () => {
		const window = await open();
		const { library } = window;
		const saved = savedOf('files-a1', 'ett', 'två');
		const text = (said: string) => scan('files-a1', 2, said);
		const versionOf = (id: string) => ({ id, models: ['First model'], lines: 1, seen: 0 });
		let give: ((text: Content) => void) | null = null as ((text: Content) => void) | null;
		saved.texts = [
			{ pageNumber: 2, version: versionOf('v-1'), open: async () => text('tva') },
			{
				pageNumber: 2,
				version: versionOf('v-2'),
				open: () => Promise.reject(new Error('It is damaged')),
			},
			{
				pageNumber: 1,
				version: versionOf('v-3'),
				open: () => new Promise((resolve) => (give = resolve)),
			},
		];
		const { pages } = library.addSaved(saved);
		const ids = () => pages.map((page) => library.versionsOf(page).map(({ id }) => id));
		// What is not there yet is no version yet, and the window is not to be closed over it.
		await vi.waitFor(() => expect([ids(), give !== null]).toEqual([[[], ['v-1']], true]));
		expect(library.isCopying).toBe(true);
		give!(text('et'));
		await vi.waitFor(() => expect([ids(), library.isCopying]).toEqual([[['v-3'], ['v-1']], false]));
		expect([...db.texts.keys()]).toEqual(['files-a1/2/v-1', 'files-a1/1/v-3']);
		const scans = await saving(window, 'files-a1');
		expect(scans.map(({ texts }) => texts!.map(({ text }) => text.lines[0].text))).toEqual([
			['et'],
			['tva'],
		]);
		expect(scans[0].scan.versions).toEqual([versionOf('v-3')]);
	});

	it('goes without the pictures of an archive, and says which of one’s own is missing', async () => {
		const window = await first();
		const fetched = vi.spyOn(globalThis, 'fetch');
		expect((await saving(window, 'R1')).map(({ picture }) => picture)).toEqual([null, null]);
		expect(fetched).not.toHaveBeenCalled();
		window.library.addSaved(savedOf('files-a1', 'ett', 'två'));
		await window.library.keepNow();
		await done();
		db.pictures.delete('files-a1/1');
		const scans = await saving(window, 'files-a1');
		expect(scans.map(({ picture }) => picture === null)).toEqual([true, false]);
	});

	it('is not saved in part where it is closed meanwhile', async () => {
		const window = await first();
		const scans = window.library.scansOf(window.library.volume('R1')!);
		expect((await scans.next()).value?.scan.pageNumber).toBe(1);
		window.library.addSaved(savedOf('R1', 'From the file', 'and more'));
		await expect(scans.next()).rejects.toThrow();
	});
});

it('has all files that were opened before it makes small pictures of them, which takes far longer', async () => {
	// The visit breaks off before the first of those is made.
	vi.stubGlobal('createImageBitmap', () => new Promise(() => {}));
	const { library } = await open();
	const files = ['a', 'b', 'c'].map((name) => new File([name], `${name}.jpg`));
	const volume = library.addFiles(files.map((file) => ({ file, pages: 1 })));
	await done();
	expect([...db.pictures.keys()]).toEqual([1, 2, 3].map((number) => `${volume.id}/${number}`));
	expect([library.isCopying, library.isTakingIn(volume)]).toEqual([false, true]);
});

it('a volume that is closed while its pictures are copied leaves nothing behind', async () => {
	const { library } = await open();
	const files = ['a', 'b'].map((name) => new File([name], `${name}.jpg`));
	const { id } = library.addFiles(files.map((file) => ({ file, pages: 1 })));
	let copied = 0;
	db.onpicture = () => {
		copied++;
		library.remove(id);
	};
	await vi.waitFor(() => expect([copied > 0, library.isCopying]).toEqual([true, false]));
	await done();
	expect([library.keeps, library.volumes]).toEqual([true, []]);
	expect([db.volumes, db.scans, db.pictures].map(({ size }) => size)).toEqual([0, 0, 0]);
});

it('says that files are being copied until the browser has them all, or has no room for them', async () => {
	const { library } = await open();
	const add = (name: string) =>
		library.addFiles([{ file: new File([name], `${name}.jpg`), pages: 1 }]);
	expect(library.isCopying).toBe(false);
	add('a');
	expect(library.isCopying).toBe(true);
	await done();
	expect(library.isCopying).toBe(false);

	vi.spyOn(console, 'error').mockImplementation(() => {});
	db.onpicture = () => {
		throw new DOMException('No room', 'QuotaExceededError');
	};
	add('b');
	await done();
	expect([library.keeps, library.isCopying]).toEqual([false, false]);
});

it('the volumes stand in the order in which they were opened, at every visit', async () => {
	for (const [id, addedAt] of [
		['b', 3],
		['c', 1],
		['a', 2],
	] as const)
		db.volumes.set(id, { id, title: id, kind: 'archive', addedAt, pages: [] });
	const { library } = await open();
	expect(library.volumes.map(({ id }) => id)).toEqual(['c', 'a', 'b']);
});

describe('a picture that the archive does not give', () => {
	/** With what the archive answers when it is asked for a scan's picture, by the scan's number. */
	const answers = new Map<number, number>();

	/** The app with a volume of so many scans, and the first of its pages. */
	async function volumeOf(length: number) {
		const window = await open();
		const pages = Array.from({ length }, (_, i) => ({ number: i + 1, size }));
		const [page] = window.library.addArchive({ id: 'R1', title: 'Volume', pages }).pages;
		return { ...window, page };
	}

	/** The scans whose pictures it was asked for, by their numbers. */
	const asked = () =>
		vi.mocked(fetch).mock.calls.map(([url]) => Number(/_(\d+)\/full/.exec(String(url))![1]));

	beforeEach(() => {
		answers.clear();
		vi.stubGlobal('createImageBitmap', async () => ({ ...size, close: () => {} }));
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string) => {
				const status = answers.get(Number(/_(\d+)\/full/.exec(url)![1])) ?? 200;
				return new Response('picture', { status, headers: { 'content-type': 'image/jpeg' } });
			}),
		);
	});

	it('is still to come where it gives none at all now', async () => {
		const { library, page } = await volumeOf(3);
		for (const number of [1, 2, 3]) answers.set(number, 503);
		expect(await library.isStillToCome(page)).toBe(true);
		expect(page.imageError).toBe(t('page.unsent'));
		vi.stubGlobal('navigator', { onLine: false });
		expect(await library.isStillToCome(page)).toBe(true);
		expect(page.imageError).toBe(t('page.unreachable'));
		answers.clear();
		expect(await library.isStillToCome(page)).toBe(false);
		expect(page.imageError).toBeUndefined();
		expect(await library.picture(page)).not.toBeNull();
	});

	it('is not told by more than a few others of a long volume, wherever they are in it', async () => {
		const { library, page } = await volumeOf(10);
		for (const { pageNumber } of library.volumes[0].pages) answers.set(pageNumber, 503);
		const random = vi.spyOn(Math, 'random');
		for (const at of [0, 0.5, 0.99]) random.mockReturnValueOnce(at);
		expect(await library.isStillToCome(page)).toBe(true);
		expect(asked()).toEqual([1, 2, 6, 10]);
		random.mockRestore();
	});

	it('is still to come where the volume is closed while the archive is asked', async () => {
		const { library, page } = await volumeOf(2);
		vi.mocked(fetch).mockImplementationOnce(async () => {
			library.remove('R1');
			return new Response('', { status: 503 });
		});
		expect(await library.isStillToCome(page)).toBe(true);
	});

	it('is asked for once more where it gives that of another scan, and never again', async () => {
		const { library, page } = await volumeOf(2);
		answers.set(1, 500);
		expect(await library.isStillToCome(page)).toBe(false);
		expect(asked()).toEqual([1, 2, 1]);
		expect(page.imageError).toBe(t('page.unsent'));
	});

	it('is there the second time where only it was held up', async () => {
		const { library, page } = await volumeOf(2);
		vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));
		expect(await library.isStillToCome(page)).toBe(false);
		expect(page.imageError).toBeUndefined();
		expect(asked()).toEqual([1, 2, 1]);
	});

	it('will never come where it says that it has none', async () => {
		const { library, page } = await volumeOf(3);
		for (const number of [1, 2, 3]) answers.set(number, 503);
		await library.isStillToCome(page);
		answers.set(1, 404);
		vi.mocked(fetch).mockClear();
		expect(await library.isStillToCome(page)).toBe(false);
		expect(asked()).toEqual([1]);
		expect(page.imageError).toBe(t('page.missing'));
	});

	it('is still to come where the volume has no other scan to ask for', async () => {
		const { library, page } = await volumeOf(1);
		answers.set(1, 503);
		expect(await library.isStillToCome(page)).toBe(true);
		expect(await library.givesAgain(page)).toBe(false);
		expect(asked()).toEqual([1, 1]);
		answers.clear();
		expect(await library.givesAgain(page)).toBe(true);
	});

	it('is not the only one that tells whether the archive gives pictures again', async () => {
		const { library, page } = await volumeOf(2);
		answers.set(1, 500);
		expect(await library.givesAgain(page)).toBe(true);
		expect(asked()).toEqual([1, 2]);
		answers.set(2, 503);
		expect(await library.givesAgain(page)).toBe(false);
	});

	it('is had from the whole one where that is here and the small one does not come', async () => {
		const { library, page } = await volumeOf(1);
		const came = Promise.withResolvers<Response>();
		vi.mocked(fetch).mockReturnValueOnce(came.promise).mockRejectedValue(new TypeError('gone'));
		const whole = library.picture(page);
		expect(await library.smallPicture(page)).toBeNull();
		came.resolve(new Response('whole', { headers: { 'content-type': 'image/jpeg' } }));
		await whole;
		expect(await (await library.smallPicture(page))!.text()).toBe('whole');
		page.part = { rect: { x: 0, y: 0, w: 5, h: 10 }, turn: 0, scan: { width: 10, height: 10 } };
		expect(await library.smallPicture(page)).toBeNull();
	});

	it('is none where a small one is refused, breaks off, or takes too long', async () => {
		const { library, page } = await volumeOf(1);
		answers.set(1, 503);
		expect(await library.smallPicture(page)).toBeNull();
		const body = new ReadableStream({ start: (to) => to.error(new TypeError('network error')) });
		vi.mocked(fetch).mockResolvedValueOnce(new Response(body));
		expect(await library.smallPicture(page)).toBeNull();
		answers.clear();
		const over = AbortSignal.abort();
		vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(over);
		expect(await (await library.smallPicture(page))!.text()).toBe('picture');
		expect(vi.mocked(fetch).mock.lastCall![1]).toEqual({ signal: over });
		vi.mocked(AbortSignal.timeout).mockRestore();
	});

	it('is noted once until it has come', async () => {
		const { library, page } = await volumeOf(11);
		const { hearNotes } = await import('#lib/log/note.fixtures.ts');
		const notes = hearNotes();
		answers.set(1, 503);
		await library.picture(page);
		await library.picture(page);
		expect(notes.map(({ name }) => name)).toEqual(['page.picture']);
		answers.clear();
		// After so many others it is not held any longer.
		for (const each of library.volumes[0].pages) await library.picture(each);
		answers.set(1, 503);
		await library.picture(page);
		expect(notes).toHaveLength(2);
		// That there is none is something else.
		answers.set(1, 404);
		await library.picture(page);
		expect(notes).toHaveLength(3);
	});
});

it('the picture of an example that is not to be had points to the network', async () => {
	const { library } = await open();
	vi.stubGlobal('fetch', async () => {
		throw new TypeError('Failed to fetch');
	});
	const [page] = (await library.addExamples()).pages;
	expect(await library.picture(page)).toBeNull();
	expect(page.imageError).toBe(t('page.unreachable'));
});

it('a larger copy of an archive’s scan is asked of the archive, no larger than what it has', async () => {
	const { library } = await open();
	const sizes = [2000, 600, 440].map((height) => ({ width: 1000, height }));
	const pages = sizes.map((size, i) => ({ number: i + 7, size }));
	const volume = library.addArchive({ id: 'R1', title: 'Volume', pages });
	const never = new AbortController().signal;
	const copies = await Promise.all(
		volume.pages.map((page) => library.largerPicture(page, 880, never)),
	);
	expect(copies.map((copy) => /_\d+\/full\/[^/]+/.exec(copy?.src ?? '')?.[0])).toEqual([
		'_00007/full/,880',
		'_00008/full/,600',
		// Its small picture is all there is.
		undefined,
	]);
	// The archive knows no other name for it either.
	expect(scanName(volume.pages[0], volume)).toBeUndefined();
});

describe('a volume of another library', () => {
	const server = 'https://pictures.example/iiif/a1';
	const found = {
		address: 'https://library.example/iiif/1/manifest',
		title: 'Cod. Sang. 390',
		rights: 'https://creativecommons.org/licenses/by-nc/4.0/',
		credit: 'A library',
		pages: [
			{
				number: 1,
				label: 'f. 1r',
				size,
				image: `${server}/full/full/0/default.jpg`,
				service: server,
			},
			{ number: 2, size, image: 'https://pictures.example/2.png' },
		],
	};

	it('is there at the next visit, with where its pictures are and what may be done with them', async () => {
		const { library } = await open();
		const { id } = library.addLibrary(found);
		expect(id).toMatch(/^iiif-\w+$/);
		expect(library.addLibrary(found)).toBe(library.volumes[0]);
		await vi.waitFor(() => expect(db.volumes.has(id)).toBe(true));

		const next = (await open()).library;
		await vi.waitFor(() => expect(next.restored).toBe(true));
		const volume = next.volume(id)!;
		expect(volume).toMatchObject({ kind: 'library', title: found.title });
		expect(volume.origin).toMatchObject({ rights: found.rights, credit: found.credit });
		expect(volume.pages.map((page) => scanName(page, volume))).toEqual(['f. 1r', undefined]);
		expect(volume.pages.map(({ source }) => source)).toEqual(found.pages.map((p) => p.image));
		// The second one's server scales nothing.
		expect(volume.pages.map(({ thumbUrl }) => thumbUrl)).toEqual([
			expect.stringMatching(/a1\/full\/,\d+\/0\/default\.jpg$/),
			found.pages[1].image,
		]);
	});

	it('may be opened in part, and takes more of its pages later, in their order', async () => {
		const one = await open();
		const two = await open();
		const [first, second] = found.pages;
		const { id } = one.library.addLibrary({ ...found, pages: [second] });
		await vi.waitFor(() => expect(two.library.volume(id)?.pages).toHaveLength(1));
		const volume = one.library.volume(id)!;
		const [page] = volume.pages;
		page.nothingFound = true;

		expect(one.library.addLibrary({ ...found, pages: [first, second] })).toBe(volume);
		expect(volume.pages.map(({ pageNumber }) => pageNumber)).toEqual([1, 2]);
		expect(volume.pages[1]).toBe(page);
		expect(one.library.page(volume.pages[0].id)).toBe(volume.pages[0]);
		expect(volume.pages[0].source).toBe(first.image);
		// The app in another window has them too.
		await vi.waitFor(() => expect(two.library.volume(id)?.pages).toHaveLength(2));
		const next = (await open()).library;
		await vi.waitFor(() => expect(next.restored).toBe(true));
		expect(next.volume(id)!.pages.map(({ source }) => source)).toEqual([first.image, second.image]);
	});

	it('says who did not send a picture', async () => {
		vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
		const { library } = await open();
		const [page] = library.addLibrary(found).pages;
		expect(await library.picture(page)).toBeNull();
		expect(page.imageError).toBe(t('page.library.unsent', { host: 'pictures.example' }));
		// Riksarkivet's being away is waited for; another library is not asked again and again.
		expect(await library.isStillToCome(page)).toBe(false);
	});
});
