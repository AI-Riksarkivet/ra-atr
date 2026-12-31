/** A file of several pages in a volume. The shelf is a stand-in, and so is what draws a page. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeptScan, KeptVolume } from './shelf.ts';

const { db, shelf, pictureOf, smallOf } = vi.hoisted(() => {
	const db = {
		volumes: new Map<string, KeptVolume>(),
		scans: new Map<string, KeptScan>(),
		pictures: new Map<string, Blob>(),
		thumbs: new Map<string, Blob>(),
	};
	const of = <T>(store: Map<string, T>, id: string) =>
		[...store].filter(([key]) => key.startsWith(`${id}/`));
	const shelf = {
		volumes: async () => structuredClone([...db.volumes.values()]),
		scans: async (id: string) => structuredClone(of(db.scans, id).map(([, scan]) => scan)),
		thumbs: async (id: string) =>
			new Map(of(db.thumbs, id).map(([key, thumb]) => [Number(key.split('/')[1]), thumb])),
		files: async (id: string) => of(db.pictures, id).map(([key]) => Number(key.split('/')[1])),
		// Another object each time, as a browser gives it.
		picture: vi.fn(async (id: string, number: number) => {
			const file = db.pictures.get(`${id}/${number}`) as File | undefined;
			return file && new File([file], file.name);
		}),
		keepVolume: async (volume: KeptVolume) => void db.volumes.set(volume.id, volume),
		keepScans: async (scans: readonly KeptScan[]) => {
			for (const scan of scans) db.scans.set(`${scan.volumeId}/${scan.pageNumber}`, scan);
		},
		keepPicture: vi.fn(async (id: string, number: number, picture: Blob) => {
			db.pictures.set(`${id}/${number}`, picture);
		}),
		keepThumb: async (id: string, number: number, thumb: Blob) => {
			db.thumbs.set(`${id}/${number}`, thumb);
		},
		remove: async () => {},
	};
	const nameOf = (file: Blob, page: number) => `${(file as File).name}, page ${page}`;
	const pictureOf = vi.fn(async (file: Blob, page: number) => new Blob([nameOf(file, page)]));
	const smallOf = vi.fn(async (file: Blob, page: number, height: number) => ({
		picture: new Blob([`${nameOf(file, page)}, ${height} high`]),
		full: { width: 2000, height: 3000 },
	}));
	return { db, shelf, pictureOf, smallOf };
});
vi.mock('./shelf.ts', () => ({ Shelf: { open: async () => shelf } }));
vi.mock('#lib/paged-files/index.ts', async () => ({
	...(await vi.importActual('#lib/paged-files/index.ts')),
	pictureOf,
	smallOf,
}));

const { isOneFile, scanName } = await import('./library.svelte.ts');

/** The app at a new visit. */
async function visit() {
	vi.resetModules();
	const { library } = await import('./library.svelte.ts');
	await library.restore();
	return library;
}

const file = (name: string) => new File([name], name);
type Library = Awaited<ReturnType<typeof visit>>;

/** A volume of these files, with all its small pictures made and everything kept. */
async function opened(library: Library, files: Record<string, number> = { 'Brev.pdf': 3 }) {
	const volume = library.addFiles(
		Object.entries(files).map(([name, pages]) => ({ file: file(name), pages })),
	);
	await settled(library);
	return volume;
}

/** Its small pictures are made, and what is new is kept. */
async function settled(library: Library): Promise<void> {
	await vi.waitFor(() => {
		if (library.volumes.some((volume) => library.isTakingIn(volume))) throw new Error('At work');
	});
	await library.keepNow();
}

const smallOnes = async (pages: readonly { thumbUrl?: string }[]) =>
	Promise.all(pages.map(async ({ thumbUrl }) => thumbUrl && (await fetch(thumbUrl)).text()));

beforeEach(() => {
	for (const store of Object.values(db)) store.clear();
	vi.stubGlobal('addEventListener', () => {});
	const notes = new Map([['ra-atr-examples', 'given']]);
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => notes.get(name) ?? null,
		setItem: (name: string, value: string) => notes.set(name, value),
	});
	vi.stubGlobal('createImageBitmap', async () => ({ width: 2000, height: 3000, close: () => {} }));
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
	vi.clearAllMocks();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('a file of several pages', () => {
	it('is a page for each of them, named after it and numbered so that they stay in order', async () => {
		const library = await visit();
		const volume = library.addFiles([
			{ file: file('omslag.jpg'), pages: 1 },
			{ file: file('Brev.pdf'), pages: 12 },
			{ file: file('karta.tif'), pages: 2 },
		]);
		const names = volume.pages.map(({ pageNumber, name }) => `${pageNumber} ${name}`);
		expect(names).toHaveLength(15);
		expect(names.slice(0, 3)).toEqual(['1 omslag.jpg', '2 Brev-01.jpg', '3 Brev-02.jpg']);
		expect(names.slice(-3)).toEqual(['13 Brev-12.jpg', '14 karta-1.jpg', '15 karta-2.jpg']);
		expect(volume.title).toBe('omslag.jpg + 2');
		// What is said of the files that hold several pages is said of these alone.
		expect(library.keptVolume(volume).documents).toEqual([
			{ first: 2, pages: 12 },
			{ first: 14, pages: 2 },
		]);
		const pictures = library.addFiles([{ file: file('omslag.jpg'), pages: 1 }]);
		expect(library.keptVolume(pictures)).not.toHaveProperty('documents');
		await settled(library);
	});

	it('may be the volume as a whole, however its pages are cut', async () => {
		const library = await visit();
		const alone = library.addFiles([{ file: file('Brev.pdf'), pages: 12 }]);
		expect(alone.title).toBe('Brev.pdf');
		const [first, ...others] = alone.pages;
		const cut = { ...alone, pages: [first, first, ...others] };
		const beside = library.addFiles([
			{ file: file('Brev.pdf'), pages: 12 },
			{ file: file('omslag.jpg'), pages: 1 },
		]);
		expect([alone, cut, beside].map(isOneFile)).toEqual([true, true, false]);
		await settled(library);
	});

	it('has no names for its pages but their numbers, unlike pictures of their own', async () => {
		const library = await visit();
		const names = (files: Record<string, number>) => {
			const volume = library.addFiles(
				Object.entries(files).map(([name, pages]) => ({ file: file(name), pages })),
			);
			return volume.pages.map((page) => scanName(page, volume));
		};
		expect(names({ 'Brev.pdf': 2 })).toEqual([undefined, undefined]);
		expect(names({ 'omslag.jpg': 1, 'Brev.pdf': 1 })).toEqual(['omslag.jpg', 'Brev.pdf']);
		const about = { title: 'Omslaget' };
		const told = library.addFiles([{ file: file('omslag.jpg'), pages: 1, about }]);
		expect(scanName(told.pages[0], told)).toBe('Omslaget');
		await settled(library);
	});

	it('is kept once, and each page has a small picture', async () => {
		const library = await visit();
		const { id, pages } = await opened(library, { 'omslag.jpg': 1, 'Brev.pdf': 3 });
		expect([...db.pictures].map(([key, picture]) => [key, (picture as File).name])).toEqual([
			[`${id}/1`, 'omslag.jpg'],
			[`${id}/2`, 'Brev.pdf'],
		]);
		const small = [
			'omslag.jpg, page 1, 440 high',
			'Brev.pdf, page 1, 440 high',
			'Brev.pdf, page 2, 440 high',
			'Brev.pdf, page 3, 440 high',
		];
		expect(await smallOnes(pages)).toEqual(small);
		expect(await Promise.all([...db.thumbs.values()].map((thumb) => thumb.text()))).toEqual(small);
		expect(pages.map(({ imageSize }) => imageSize)).toEqual(
			Array.from({ length: 4 }, () => ({ width: 2000, height: 3000 })),
		);
	});

	it('has its pages at the next visit, too, and is taken from the shelf once', async () => {
		const { id } = await opened(await visit(), { 'omslag.jpg': 1, 'Brev.pdf': 3 });
		const library = await visit();
		await settled(library);
		vi.clearAllMocks();
		const { pages } = library.volume(id)!;
		expect(await (await library.picture(pages[3]))!.text()).toBe('Brev.pdf, page 3');
		expect(await (await library.picture(pages[1]))!.text()).toBe('Brev.pdf, page 1');
		expect(shelf.picture.mock.calls).toEqual([[id, 2]]);
		const [[first], [second]] = pictureOf.mock.calls;
		// What was read of it is known by the object.
		expect(second).toBe(first);
		expect(await (await library.picture(pages[0]))!.text()).toBe('omslag.jpg, page 1');
	});

	it('is not taken for another one that lies before it', async () => {
		const { id } = await opened(await visit(), { 'a.pdf': 2, 'b.pdf': 2, 'karta.jpg': 1 });
		const library = await visit();
		await settled(library);
		const texts = [];
		for (const page of library.volume(id)!.pages)
			texts.push(await (await library.picture(page))!.text());
		expect(texts).toEqual([
			'a.pdf, page 1',
			'a.pdf, page 2',
			'b.pdf, page 1',
			'b.pdf, page 2',
			'karta.jpg, page 1',
		]);
	});

	it('is forgotten with its volume: Safari loses a file that is taken off the shelf', async () => {
		const library = await visit();
		const volume = await opened(library);
		await library.picture(volume.pages[1]);
		const [[gone]] = pictureOf.mock.calls.slice(-1);
		const kept = library.keptVolume(volume);
		const saved = await Array.fromAsync(library.scansOf(volume));
		const scans = saved.map(({ scan }) => scan);
		const pictures = new Map([[1, file('Brev.pdf')]]);
		const again = library.addSaved({
			at: new Date(),
			volume: kept,
			scans,
			pictures,
			texts: [],
			missing: { texts: [], versions: [], pictures: [] },
		});
		await settled(library);
		await library.picture(again.pages[1]);
		expect(pictureOf.mock.calls.at(-1)![0]).not.toBe(gone);
	});

	it('gets the small pictures that an earlier visit had no time for', async () => {
		const { id } = await opened(await visit());
		for (const number of [2, 3]) db.thumbs.delete(`${id}/${number}`);
		const library = await visit();
		vi.clearAllMocks();
		await settled(library);
		expect(await smallOnes(library.volume(id)!.pages)).toEqual([
			'Brev.pdf, page 1, 440 high',
			'Brev.pdf, page 2, 440 high',
			'Brev.pdf, page 3, 440 high',
		]);
		expect(smallOf.mock.calls.map(([, page]) => page)).toEqual([2, 3]);
		// Safari loses a file that is written over with itself.
		expect(shelf.keepPicture).not.toHaveBeenCalled();
	});

	it('is had from the browser as soon as that has it: the person may move their own', async () => {
		const library = await visit();
		const mine = file('Brev.pdf');
		const volume = library.addFiles([{ file: mine, pages: 3 }]);
		await settled(library);
		vi.clearAllMocks();
		await library.picture(volume.pages[2]);
		expect(pictureOf.mock.calls[0][0]).not.toBe(mine);
	});

	it('says of a page why it is not shown, and goes on with the others', async () => {
		const library = await visit();
		const { PagesError } = await import('#lib/paged-files/index.ts');
		const [another, away] = [new Error('Lab'), new PagesError('unreachable', file('Brev.pdf'))];
		smallOf.mockRejectedValueOnce(another).mockRejectedValueOnce(away);
		const { onNote } = await import('#lib/log/note.ts');
		const noted: unknown[] = [];
		onNote(({ name, fault }) => void noted.push([name, fault?.message.split(' ← ')[1]]));
		const { pages } = await opened(library);
		const why = [
			expect.stringMatching(/^It is not a picture that can be shown here/),
			expect.stringMatching(/^The picture could not be fetched. Check the network/),
		];
		expect(pages.map(({ imageError }) => imageError)).toEqual([...why, undefined]);
		expect((await smallOnes(pages))[2]).toBe('Brev.pdf, page 3, 440 high');
		pictureOf.mockRejectedValueOnce(away).mockRejectedValueOnce(another);
		expect(await library.picture(pages[0])).toBe(null);
		expect(await library.picture(pages[1])).toBe(null);
		expect(pages.map(({ imageError }) => imageError)).toEqual([...why.toReversed(), undefined]);
		const causes = ['Lab', 'unreachable', 'unreachable', 'Lab'];
		expect(noted).toEqual(causes.map((cause) => ['page.picture', cause]));
	});

	it('has a larger copy of a page made where that is asked for, one after the other', async () => {
		const library = await visit();
		const { pages } = await opened(library);
		const steps: string[] = [];
		const slowly = async (_: Blob, page: number, height: number) => {
			steps.push(`${page} begins`);
			await new Promise((resolve) => setTimeout(resolve));
			steps.push(`${page} is there`);
			return { picture: new Blob([`${page}, ${height} high`]), full: { width: 2, height: 3 } };
		};
		smallOf.mockImplementationOnce(slowly).mockImplementationOnce(slowly);
		const never = new AbortController().signal;
		const [first, second] = await Promise.all(
			[0, 1].map((i) => library.largerPicture(pages[i], 880, never)),
		);
		expect(steps).toEqual(['1 begins', '1 is there', '2 begins', '2 is there']);
		expect(await (await fetch(first!.src)).text()).toBe('1, 880 high');
		first!.free();
		await expect(fetch(first!.src)).rejects.toThrow();
		expect(await (await fetch(second!.src)).text()).toBe('2, 880 high');
	});

	it('has none made that is not wanted any more, and goes on after one that cannot be', async () => {
		const library = await visit();
		const { pages } = await opened(library);
		smallOf.mockClear();
		smallOf.mockRejectedValueOnce(new Error('Broken'));
		const never = new AbortController().signal;
		const [given, late] = [new AbortController(), new AbortController()];
		const copies = [never, given.signal, late.signal, never].map((signal, i) =>
			library.largerPicture(pages[i % 3], 880, signal),
		);
		given.abort();
		// It goes out of view while its copy is made.
		smallOf.mockImplementationOnce(async () => {
			late.abort();
			return { picture: new Blob(), full: { width: 2000, height: 3000 } };
		});
		const made = (await Promise.all(copies)).map((copy) => copy !== null);
		expect(made).toEqual([false, false, false, true]);
		expect(smallOf.mock.calls.map(([, page]) => page)).toEqual([1, 3, 1]);
	});

	it('is saved with the first of its pages, and opened again as it was', async () => {
		const library = await visit();
		const volume = await opened(library, { 'omslag.jpg': 1, 'Brev.pdf': 3 });
		const saved = await Array.fromAsync(library.scansOf(volume));
		expect(saved.map(({ picture }) => (picture as File | null)?.name)).toEqual([
			'omslag.jpg',
			'Brev.pdf',
			undefined,
			undefined,
		]);
		expect(saved.some(({ isMissing }) => isMissing)).toBe(false);

		const pictures = new Map(
			saved.flatMap(({ scan, picture }) => (picture ? [[scan.pageNumber, picture as File]] : [])),
		);
		const kept = library.keptVolume(volume);
		for (const store of Object.values(db)) store.clear();
		const other = await visit();
		const scans = saved.map(({ scan }) => scan);
		const again = other.addSaved({
			at: new Date(),
			volume: kept,
			scans,
			pictures,
			texts: [],
			missing: { texts: [], versions: [], pictures: [] },
		});
		await settled(other);
		expect(await (await other.picture(again.pages[2]))!.text()).toBe('Brev.pdf, page 2');
		expect(await smallOnes(again.pages)).toHaveLength(4);
	});

	it('is missing as a whole where it cannot be had', async () => {
		const { id } = await opened(await visit(), { 'omslag.jpg': 1, 'Brev.pdf': 3 });
		db.pictures.delete(`${id}/2`);
		const library = await visit();
		const saved = await Array.fromAsync(library.scansOf(library.volume(id)!));
		expect(saved.map(({ isMissing }) => isMissing)).toEqual([false, true, true, true]);
	});

	it('is a volume of its own beside one that was opened in the same moment', async () => {
		const library = await visit();
		vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
		const ids = ['a.pdf', 'b.pdf', 'c.pdf'].map(
			(name) => library.addFiles([{ file: file(name), pages: 2 }]).id,
		);
		expect(new Set(ids).size).toBe(3);
		await settled(library);
	});
});
