/** What the browser keeps, and the app in more than one window, which share that. The shelf is a stand-in. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '@ra-atr/document';
import type { ImageDocument, Line } from '#lib/types.ts';
import { scanName } from './library.svelte.ts';
import type { KeptScan, KeptVolume } from './shelf.ts';

const { db, shelf } = vi.hoisted(() => {
	const db = {
		volumes: new Map<string, KeptVolume>(),
		scans: new Map<string, KeptScan>(),
		pictures: new Map<string, Blob>(),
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
		keepVolume: async (volume: KeptVolume) =>
			void db.volumes.set(volume.id, structuredClone(volume)),
		keepScans: async (scans: readonly KeptScan[]) => {
			if (!db.takes(scans)) throw new DOMException('No room', 'QuotaExceededError');
			for (const scan of scans)
				db.scans.set(keyOf(scan.volumeId, scan.pageNumber), structuredClone(scan));
		},
		keepPicture: async (id: string, number: number, picture: Blob) => {
			await Promise.resolve();
			db.pictures.set(keyOf(id, number), picture);
			db.onpicture(picture);
		},
		remove: async (id: string) => {
			db.volumes.delete(id);
			for (const store of [db.scans, db.pictures])
				for (const key of store.keys()) if (key.startsWith(`${id}/`)) store.delete(key);
		},
	};
	return { db, shelf };
});
vi.mock('./shelf.ts', () => ({ Shelf: { open: async () => shelf } }));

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
	db.volumes.clear();
	db.scans.clear();
	db.pictures.clear();
	Object.assign(db, { takes: () => true, onpicture: () => {}, onscan: () => {} });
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
	const savedOf = (id: string, ...texts: string[]) => ({
		at: new Date(),
		volume: {
			id,
			title: 'Brev',
			kind: id.startsWith('files') ? ('files' as const) : ('archive' as const),
			addedAt: 1,
			pages: texts.map((_, i) => ({ number: i + 1, size })),
		},
		scans: texts.map((text, i) => scan(id, i + 1, text)),
		pictures: new Map(texts.map((text, i) => [i + 1, new File([text], `${i + 1}.jpg`)] as const)),
		damaged: [],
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
	db.onpicture = () => library.remove(id);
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
