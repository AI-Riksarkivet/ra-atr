/** The files that a person has opened, until each of them is on the shelf. That is a stand-in, and so are the disks. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnyBlob, AnyFile } from '#lib/disk-file.ts';
import type { Disk } from '#lib/disk-file.fixtures.ts';
import { t } from '#lib/i18n.svelte.ts';
import { jpeg } from '#lib/transcriptions/fixtures.ts';
import type { Volume } from './library.svelte.ts';
import type { KeptVolume } from './shelf.ts';
import type { SavedVolume } from './volume-file.ts';

const { pictures, volumes, shelf, visits, small, letGo } = vi.hoisted(() => {
	const pictures = new Map<string, Blob>();
	/** Those of the visit before. */
	const volumes: KeptVolume[] = [];
	return {
		pictures,
		volumes,
		visits: { now: 0 },
		shelf: {
			volumes: async () => volumes,
			scans: async (id: string) =>
				volumes
					.find((volume) => volume.id === id)!
					.pages.map(({ number, size }) => ({
						pageNumber: number,
						name: `${number}.jpg`,
						imageSize: size,
						groups: [],
						lines: [],
					})),
			thumbs: async () => new Map(),
			files: async (id: string) =>
				[...pictures.keys()]
					.filter((at) => at.startsWith(`${id}/`))
					.map((at) => Number(at.split('/')[1])),
			keepVolume: async () => {},
			keepScans: vi.fn<(scans: unknown[]) => Promise<void>>(),
			keepThumb: async () => {},
			keepPicture: vi.fn<(id: string, number: number, picture: Blob) => Promise<void>>(),
			picture: async (id: string, number: number) => pictures.get(`${id}/${number}`),
			remove: async (id: string) => {
				for (const at of pictures.keys()) if (at.startsWith(`${id}/`)) pictures.delete(at);
			},
		},
		/** Called before a small picture is made, with the name of its file. */
		small: vi.fn<(name: string) => unknown>(),
		/** Called with a file whose pages nobody is to ask for any more. */
		letGo: vi.fn<(file: Blob | undefined) => void>(),
	};
});
vi.mock('./shelf.ts', () => ({
	Shelf: {
		open: async () => {
			const visit = ++visits.now;
			// What the library of an earlier test still does comes to nothing, and the next one does not count it.
			const names = Object.keys(shelf) as (keyof typeof shelf)[];
			const own =
				(name: keyof typeof shelf) =>
				(...given: never[]) =>
					visit === visits.now
						? (shelf[name] as (...given: never[]) => unknown)(...given)
						: new Promise(() => {});
			return Object.fromEntries(names.map((name) => [name, own(name)]));
		},
	},
}));
vi.mock('#lib/paged-files/index.ts', async () => {
	const actual = await vi.importActual<typeof import('#lib/paged-files/index.ts')>(
		'#lib/paged-files/index.ts',
	);
	return {
		...actual,
		letGo,
		smallOf: async (file: AnyBlob) => {
			await small((file as AnyFile).name);
			// It looks at how the file begins.
			await actual.lookInto(file as AnyFile);
			return { picture: new Blob(['small']), full: { width: 2000, height: 3000 } };
		},
	};
});

type Library = Awaited<ReturnType<typeof visit>>['library'];
const lost = vi.fn<(volume: Volume, names: string[]) => void>();

/** The app at a new visit, and disks that it can open files from. */
async function visit() {
	vi.resetModules();
	const { library } = await import('./library.svelte.ts');
	const { onDisk } = await import('#lib/disk-file.fixtures.ts');
	await library.restore();
	library.onlost = (volume) =>
		lost(
			volume,
			library.lostOf(volume).map(({ name }) => name),
		);
	const disksOf = (...names: string[]) => names.map((name) => onDisk(name, `All of ${name}`));
	return { library, disksOf };
}

const add = (library: Library, files: readonly (Disk | File)[]): Volume =>
	library.addFiles(
		files.map((each) => ({ file: each instanceof File ? each : each.file, pages: 1 })),
	);
/** A volume of one scan as it was saved, always the same one, whatever its picture is. */
const saved = (picture: AnyFile): SavedVolume => ({
	at: new Date(),
	volume: { id: 'files-1', title: 'Brev', kind: 'files', addedAt: 1, pages: [{ number: 1 }] },
	scans: [],
	texts: [],
	pictures: new Map([[1, picture]]),
	missing: { texts: [], versions: [], pictures: [] },
});
/** Whatever can be done by now is done. */
const done = async () => {
	for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve));
};
/** What is on the shelf, by the names of the files. */
const kept = () => [...pictures.values()].map((picture) => (picture as File).name);

const keepPicture = async (id: string, number: number, picture: Blob): Promise<void> =>
	void pictures.set(`${id}/${number}`, picture);

beforeEach(() => {
	pictures.clear();
	volumes.length = 0;
	shelf.keepPicture.mockImplementation(keepPicture);
	shelf.keepScans.mockResolvedValue(undefined);
	vi.stubGlobal('addEventListener', () => {});
	// Each visit is the only window.
	vi.stubGlobal(
		'BroadcastChannel',
		class {
			postMessage(): void {}
		},
	);
	vi.stubGlobal('localStorage', { getItem: () => 'given', setItem: () => {} });
	vi.stubGlobal('createImageBitmap', async () => ({ width: 2000, height: 3000, close: () => {} }));
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	vi.resetAllMocks();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('files on the disk', () => {
	it('are read one after the other, each once the one before it is on the shelf', async () => {
		const { library, disksOf } = await visit();
		const disks = disksOf('a.jpg', 'b.jpg', 'c.jpg');
		const read: number[][] = [];
		shelf.keepPicture.mockImplementation(async (...picture) => {
			read.push(disks.map(({ reads }) => reads.length));
			await done();
			await keepPicture(...picture);
		});
		add(library, disks);
		await vi.waitFor(() => expect(library.isCopying).toBe(false));
		expect(read).toEqual([
			[1, 0, 0],
			[1, 1, 0],
			[1, 1, 1],
		]);
		expect(await pictures.values().next().value!.text()).toBe('All of a.jpg');
	});

	it('are had from there until they are on the shelf', async () => {
		shelf.keepPicture.mockImplementation(() => new Promise(() => {}));
		const { library, disksOf } = await visit();
		const [, b] = disksOf('a.jpg', 'b.jpg');
		const { pages } = add(library, [...disksOf('a.jpg'), b]);
		await done();
		expect([library.isCopying, b.reads]).toEqual([true, []]);
		expect(await (await library.picture(pages[1]))!.text()).toBe('All of b.jpg');
		expect(library.isCopying).toBe(true);
	});

	it('are waited for by a volume that is saved as a file, which reads none of them again', async () => {
		let goOn = () => {};
		shelf.keepPicture.mockImplementationOnce(async (...picture) => {
			await new Promise<void>((resolve) => (goOn = resolve));
			await keepPicture(...picture);
		});
		const { library, disksOf } = await visit();
		const disks = disksOf('a.jpg', 'b.jpg');
		const saving = vi.fn<(names: string[]) => void>();
		const volume = add(library, disks);
		void Array.fromAsync(library.scansOf(volume)).then((scans) =>
			saving(scans.map(({ picture }) => (picture as File).name)),
		);
		await done();
		expect(saving).not.toHaveBeenCalled();
		goOn();
		await vi.waitFor(() => expect(saving).toHaveBeenCalledWith(['a.jpg', 'b.jpg']));
		const isWhole = ([from, to]: [number, number]) => to - from > 5;
		expect(disks.map(({ reads }) => reads.filter(isWhole).length)).toEqual([1, 1]);
	});

	it('go before the small pictures of other volumes, which nobody loses', async () => {
		const { library, disksOf } = await visit();
		let goOn = () => {};
		small.mockImplementationOnce(() => new Promise<void>((resolve) => (goOn = resolve)));
		add(library, disksOf('a.jpg', 'b.jpg'));
		await vi.waitFor(() => expect(small).toHaveBeenCalledWith('a.jpg'));

		let isTaken = () => {};
		shelf.keepPicture.mockImplementation(async (...picture) => {
			await new Promise<void>((resolve) => (isTaken = resolve));
			await keepPicture(...picture);
		});
		add(library, disksOf('c.jpg'));
		goOn();
		await done();
		expect(small).toHaveBeenCalledTimes(1);
		isTaken();
		await vi.waitFor(() => expect(small).toHaveBeenCalledWith('b.jpg'));
		expect(kept()).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
	});

	it('have their size from the start where it is known, and it is kept with their volume', async () => {
		const { library, disksOf } = await visit();
		const [a, b] = disksOf('a.jpg', 'b.pdf');
		const size = { width: 300, height: 200 };
		const volume = library.addFiles([
			{ file: a.file, pages: 1, size },
			{ file: b.file, pages: 2 },
		]);
		expect(volume.pages.map(({ imageSize }) => imageSize)).toEqual([size, undefined, undefined]);
		expect(library.keptVolume(volume).pages[0]).toEqual({ number: 1, size });
		// The next test counts its own.
		await vi.waitFor(() => expect(small).toHaveBeenCalledTimes(3));
	});

	it('come after their volume, without which the next visit would not have them', async () => {
		const { library, disksOf } = await visit();
		let goOn = () => {};
		const keepVolume = vi.spyOn(shelf, 'keepVolume');
		keepVolume.mockImplementationOnce(() => new Promise<void>((resolve) => (goOn = resolve)));
		add(library, disksOf('a.jpg'));
		await done();
		expect([keepVolume.mock.calls.length, kept()]).toEqual([1, []]);
		goOn();
		await vi.waitFor(() => expect(kept()).toEqual(['a.jpg']));
	});

	it('say how large a page is before its picture is there, but not of a part of its scan', async () => {
		small.mockImplementation(() => new Promise(() => {}));
		const { library } = await visit();
		const scan = { width: 2000, height: 3000 };
		const files = ['a.jpg', 'b.jpg'].map((name) => new File([jpeg(2000, 3000)], name));
		const [whole, part] = add(library, files).pages;
		part.part = { rect: { x: 0, y: 0, w: 1000, h: 3000 }, turn: 0, scan, side: 'left' };
		for (const page of [whole, part]) expect(await library.sizeOfScan(page)).toEqual(scan);
		expect([whole.imageSize, part.imageSize]).toEqual([scan, undefined]);
	});

	it('are not put on the shelf any more once their volume was closed', async () => {
		const { library, disksOf } = await visit();
		const [a] = disksOf('a.jpg');
		const { promise, resolve: goOn } = Promise.withResolvers<void>();
		a.until = () => promise;
		const volume = add(library, [a]);
		await done();
		expect(a.reads).toHaveLength(1);
		library.remove(volume.id);
		goOn();
		await done();
		expect(kept()).toEqual([]);
	});

	it('do not take the place of those that the volume was opened with again', async () => {
		const { library, disksOf } = await visit();
		const [before, now] = disksOf('before.jpg', 'now.jpg');
		const { promise, resolve: goOn } = Promise.withResolvers<void>();
		before.until = () => promise;
		library.addSaved(saved(before.file));
		await done();
		library.addSaved(saved(now.file));
		await done();
		expect(kept()).toEqual(['now.jpg']);
		goOn();
		await done();
		expect(kept()).toEqual(['now.jpg']);
	});

	it('are not held open once they are on the shelf, or their volume is closed', async () => {
		const { library, disksOf } = await visit();
		const [taken, closed] = disksOf('taken.pdf', 'closed.pdf');
		const letGoOf = (disk: Disk) =>
			letGo.mock.calls.some(([file]) => file === (disk.file as unknown));
		closed.until = () => new Promise(() => {});
		const volume = add(library, [taken, closed]);
		await done();
		expect([taken, closed].map(letGoOf)).toEqual([true, false]);
		library.remove(volume.id);
		expect(letGoOf(closed)).toBe(true);
	});

	it('go into a file of their own before their small pictures are made', async () => {
		const { library, disksOf } = await visit();
		let goOn = () => {};
		small.mockImplementationOnce(() => new Promise<void>((resolve) => (goOn = resolve)));
		const volume = add(library, disksOf('a.jpg', 'b.jpg', 'c.jpg'));
		await vi.waitFor(() => expect(small).toHaveBeenCalledWith('a.jpg'));

		const scans = library.scansOf(volume);
		await scans.next();
		goOn();
		await done();
		expect(small).toHaveBeenCalledTimes(1);
		// Where the file cannot be written, the rest of them is not asked for.
		await scans.return(undefined);
		await vi.waitFor(() => expect(small.mock.calls).toEqual([['a.jpg'], ['b.jpg'], ['c.jpg']]));
	});
});

describe('the small pictures that a person looks at', () => {
	const inView = () => new AbortController().signal;

	it('are made before the others, also while files are being copied', async () => {
		let isTaken = () => {};
		shelf.keepPicture.mockImplementation(async (...picture) => {
			await new Promise<void>((resolve) => (isTaken = resolve));
			await keepPicture(...picture);
		});
		const { library, disksOf } = await visit();
		const { pages } = add(library, disksOf('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'));
		await done();
		library.hurry(pages[2], inView());
		library.hurry(pages[1], inView());
		await done();
		expect(small.mock.calls).toEqual([['c.jpg'], ['b.jpg']]);
		expect(pages.map(({ thumbUrl }) => !!thumbUrl)).toEqual([false, true, true, false]);
		expect(kept()).toEqual([]);
		await vi.waitFor(() => {
			isTaken();
			expect(library.isCopying).toBe(false);
		});
		await vi.waitFor(() =>
			expect(small.mock.calls).toEqual([['c.jpg'], ['b.jpg'], ['a.jpg'], ['d.jpg']]),
		);
	});

	it('keep the others waiting, and each is made once', async () => {
		const { library, disksOf } = await visit();
		const goOn: (() => void)[] = [];
		small.mockImplementation(() => new Promise<void>((resolve) => goOn.push(resolve)));
		const { pages } = add(library, disksOf('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'));
		await vi.waitFor(() => expect(small.mock.calls).toEqual([['a.jpg']]));
		for (const i of [0, 3, 2]) library.hurry(pages[i], inView());
		await done();
		// It is being made already.
		expect(small).toHaveBeenCalledTimes(1);
		for (let i = 0; i < 4; i++) {
			goOn[i]();
			await done();
		}
		const once = [['a.jpg'], ['d.jpg'], ['c.jpg'], ['b.jpg']];
		expect(small.mock.calls).toEqual(once);
		expect(pages.every(({ thumbUrl }) => thumbUrl)).toBe(true);
		library.hurry(pages[0], inView());
		await done();
		expect(small.mock.calls).toEqual(once);
	});

	it('are made in their turn where the person looks elsewhere before', async () => {
		const { library, disksOf } = await visit();
		let goOn = () => {};
		small.mockImplementationOnce(() => new Promise<void>((resolve) => (goOn = resolve)));
		const { pages } = add(library, disksOf('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'));
		await vi.waitFor(() => expect(small).toHaveBeenCalledWith('a.jpg'));
		const passing = new AbortController();
		library.hurry(pages[3], passing.signal);
		library.hurry(pages[2], inView());
		passing.abort();
		goOn();
		await vi.waitFor(() => expect(small).toHaveBeenCalledTimes(4));
		expect(small.mock.calls).toEqual([['a.jpg'], ['c.jpg'], ['b.jpg'], ['d.jpg']]);
	});

	it('are made for the volume that is open, also while those of the one before it are', async () => {
		const { library, disksOf } = await visit();
		const [before, now] = disksOf('before.jpg', 'now.jpg');
		let goOn = () => {};
		small.mockImplementationOnce(() => new Promise<void>((resolve) => (goOn = resolve)));
		library.addSaved(saved(before.file));
		await vi.waitFor(() => expect(small).toHaveBeenCalledWith('before.jpg'));
		const { pages } = library.addSaved(saved(now.file));
		await done();
		goOn();
		await done();
		expect(small.mock.calls).toEqual([['before.jpg'], ['now.jpg']]);
		expect(pages[0].thumbUrl).toBeTruthy();
	});

	it('say how large their scans are, which is kept', async () => {
		const { library, disksOf } = await visit();
		let goOn = () => {};
		small.mockImplementationOnce(() => new Promise<void>((resolve) => (goOn = resolve)));
		const [page] = add(library, disksOf('a.jpg')).pages;
		await vi.waitFor(() => expect(small).toHaveBeenCalled());
		// The scan is kept without its size by then.
		await library.keepNow();
		goOn();
		const imageSize = { width: 2000, height: 3000 };
		await vi.waitFor(() => expect(page.imageSize).toEqual(imageSize));
		await library.keepNow();
		const scan = expect.objectContaining({ name: 'a.jpg', imageSize });
		expect(shelf.keepScans.mock.lastCall?.[0]).toEqual([scan]);
	});

	it('are not kept once their volume was closed, nor made where the scan is not here', async () => {
		const { library, disksOf } = await visit();
		const keepThumb = vi.spyOn(shelf, 'keepThumb');
		const { pages } = library.addSaved({ ...saved(disksOf('a.jpg')[0].file), pictures: new Map() });
		await done();
		expect([small.mock.calls, pages[0].thumbUrl]).toEqual([[], undefined]);
		let goOn = () => {};
		small.mockImplementationOnce(() => new Promise<void>((resolve) => (goOn = resolve)));
		const { id } = add(library, disksOf('b.jpg'));
		await vi.waitFor(() => expect(small).toHaveBeenCalledWith('b.jpg'));
		library.remove(id);
		goOn();
		await done();
		expect(keepThumb).not.toHaveBeenCalled();
	});

	it('are not asked for any more once their volume is closed', async () => {
		shelf.keepPicture.mockImplementation(() => new Promise(() => {}));
		const { library, disksOf } = await visit();
		const { id, pages } = add(library, disksOf('a.jpg'));
		const [page] = pages;
		library.remove(id);
		library.hurry(page, inView());
		await done();
		expect(small).not.toHaveBeenCalled();
	});
});

describe('files that the browser has no room for', () => {
	const noRoom = () => Promise.reject(new DOMException('No room', 'QuotaExceededError'));
	const names = ['1.jpg', '2.jpg', '3.jpg', '4.jpg'];

	it('are tried again one at a time, each in its turn, until there is room', async () => {
		const { library, disksOf } = await visit();
		const disks = disksOf(...names);
		/** How often each was read as a whole. */
		const readOf = () => disks.map(({ reads }) => reads.filter(([, to]) => to > 1).length);
		shelf.keepPicture.mockImplementation(noRoom);
		vi.useFakeTimers();
		add(library, disks);
		await vi.advanceTimersByTimeAsync(1000);
		const atFirst = readOf();
		const tried = () => readOf().map((times, i) => times - atFirst[i]);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(tried()).toEqual([1, 0, 0, 0]);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(tried()).toEqual([1, 1, 0, 0]);
		expect(library.keeps).toBe(false);
		shelf.keepPicture.mockImplementation(keepPicture);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(library.keeps).toBe(true);
		expect(kept().sort()).toEqual(names);
		// Nothing is left to be tried.
		await vi.advanceTimersByTimeAsync(10_000);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('are not tried again for a volume that is closed meanwhile', async () => {
		const { library, disksOf } = await visit();
		const keepVolume = vi.spyOn(shelf, 'keepVolume').mockImplementation(noRoom);
		vi.useFakeTimers();
		const [first, second] = disksOf('a.jpg', 'b.jpg').map((disk) => add(library, [disk]));
		await vi.advanceTimersByTimeAsync(1000);
		let goOn = () => {};
		keepVolume.mockReset();
		keepVolume.mockImplementation(() => new Promise<void>((resolve) => (goOn = resolve)));
		await vi.advanceTimersByTimeAsync(10_000);
		library.remove(second.id);
		goOn();
		await vi.advanceTimersByTimeAsync(10_000);
		// It would be back at the next visit.
		expect(keepVolume.mock.calls).toEqual([[expect.objectContaining({ id: first.id })]]);
	});

	it('are read one after the other, however slow their disk is', async () => {
		const { library, disksOf } = await visit();
		const disks = disksOf(...names);
		shelf.keepPicture.mockImplementation(noRoom);
		vi.useFakeTimers();
		add(library, disks);
		await vi.advanceTimersByTimeAsync(1000);
		let [now, most] = [0, 0];
		const slowly = async () => {
			most = Math.max(most, ++now);
			await new Promise((resolve) => setTimeout(resolve, 60_000));
			now--;
		};
		for (const disk of disks) disk.until = slowly;
		await vi.advanceTimersByTimeAsync(600_000);
		expect(most).toBe(1);
	});

	it('hold up nothing else that is to be kept', async () => {
		const { library, disksOf } = await visit();
		shelf.keepPicture.mockImplementation(noRoom);
		shelf.keepScans.mockImplementation(noRoom);
		vi.useFakeTimers();
		add(library, disksOf(...names));
		await vi.advanceTimersByTimeAsync(1000);
		shelf.keepScans.mockReset().mockResolvedValue(undefined);
		await vi.advanceTimersByTimeAsync(10_000);
		const scans = shelf.keepScans.mock.calls.flatMap(([scans]) => scans as { name: string }[]);
		expect(new Set(scans.map(({ name }) => name))).toEqual(new Set(names));
	});
});

describe('a page that has no picture', () => {
	const without = (library: Library, { pages }: Volume) =>
		pages.map((page) => library.hasNoPicture(page));

	it('is one whose picture cannot be drawn, until it can', async () => {
		small.mockImplementation((name) => {
			if (name === 'b.jpg') throw new DOMException('no picture', 'InvalidStateError');
		});
		const { library, disksOf } = await visit();
		const volume = add(library, disksOf('a.jpg', 'b.jpg'));
		await done();
		expect(without(library, volume)).toEqual([false, true]);
		expect(volume.pages[1].imageError).toBe(t('page.unreadable'));
		// Drawn after all, as where there was no room for it before.
		expect(await library.picture(volume.pages[1])).not.toBeNull();
		expect(without(library, volume)).toEqual([false, false]);
	});

	it('is found out as well where it is opened', async () => {
		vi.stubGlobal('createImageBitmap', () => Promise.reject(new DOMException('no picture')));
		small.mockImplementation(() => new Promise(() => {}));
		const { library, disksOf } = await visit();
		const volume = add(library, disksOf('a.jpg'));
		expect(without(library, volume)).toEqual([false]);
		expect(await library.picture(volume.pages[0])).toBeNull();
		expect(without(library, volume)).toEqual([true]);
	});

	it('is one whose file is gone', async () => {
		const { library, disksOf } = await visit();
		const disks = disksOf('a.jpg', 'b.jpg');
		disks[1].isGone = true;
		const volume = add(library, disks);
		await done();
		expect(without(library, volume)).toEqual([false, true]);
		disks[1].isGone = false;
		await library.copyAgain(volume);
		expect(without(library, volume)).toEqual([false, false]);
	});

	it('is none that only could not be fetched, or what draws it', async () => {
		vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
		small.mockImplementation(async (name) => {
			const { PagesError } = await import('#lib/paged-files/index.ts');
			throw new PagesError('unreachable', new File([], name));
		});
		const { library, disksOf } = await visit();
		const own = add(library, disksOf('a.pdf'));
		await done();
		const archive = library.addArchive({ id: 'R1', title: '', pages: [{ number: 1 }] });
		expect(await library.picture(archive.pages[0])).toBeNull();
		expect([own, archive].map(({ pages }) => !!pages[0].imageError)).toEqual([true, true]);
		expect([own, archive].map((volume) => without(library, volume))).toEqual([[false], [false]]);
	});

	it('is none of an archive’s, which may send it whole the next time', async () => {
		vi.stubGlobal('fetch', async () => new Response('half a picture'));
		vi.stubGlobal('createImageBitmap', () => Promise.reject(new DOMException('no picture')));
		const { library } = await visit();
		const archive = library.addArchive({ id: 'R1', title: '', pages: [{ number: 1 }] });
		expect(await library.picture(archive.pages[0])).toBeNull();
		expect(without(library, archive)).toEqual([false]);
	});
});

describe('a file that is gone before it is on the shelf', () => {
	it('is told of, and keeps none of the others from it', async () => {
		const { library, disksOf } = await visit();
		const disks = disksOf('a.jpg', 'b.jpg', 'c.jpg');
		disks[1].isGone = true;
		const volume = add(library, disks);
		await done();
		expect(kept()).toEqual(['a.jpg', 'c.jpg']);
		expect(lost.mock.calls).toEqual([[volume, ['b.jpg']]]);
		// The shelf itself is all right, and nothing is on its way there any more.
		expect([library.keeps, library.isCopying]).toEqual([true, false]);
		expect(volume.pages.map(({ imageError }) => imageError)).toEqual([
			undefined,
			t('page.gone'),
			undefined,
		]);
		const saved = await Array.fromAsync(library.scansOf(volume));
		expect(saved.map(({ isMissing }) => isMissing)).toEqual([false, true, false]);
	});

	it('is not taken for one that is gone where it is damaged', async () => {
		const { library } = await visit();
		// The library's own class: each visit has the modules anew.
		const { DamagedError, DiskFile } = await import('#lib/disk-file.ts');
		const file = new DiskFile({ name: 'a.jpg', type: 'image/jpeg', size: 9 }, async function* () {
			yield new Uint8Array(9);
			throw new DamagedError('Damaged: "a.jpg"');
		});
		const volume = library.addFiles([{ file, pages: 1 }]);
		await done();
		expect([kept(), library.lostOf(volume)]).toEqual([[], []]);
	});

	it('is told of while the others are still being copied, and not they', async () => {
		const { library, disksOf } = await visit();
		const disks = disksOf('a.jpg', 'b.jpg', 'c.jpg');
		disks[0].isGone = true;
		shelf.keepPicture.mockImplementation(() => new Promise(() => {}));
		const volume = add(library, disks);
		await done();
		expect(library.isCopying).toBe(true);
		expect(library.lostOf(volume).map(({ name }) => name)).toEqual(['a.jpg']);
		expect(volume.pages.map((page) => library.isLost(page))).toEqual([true, false, false]);
	});

	it('is copied after all where it is tried again and is there', async () => {
		const { library, disksOf } = await visit();
		const disks = disksOf('a.jpg', 'b.jpg');
		for (const disk of disks) disk.isGone = true;
		const volume = add(library, disks);
		await done();
		expect(lost.mock.calls).toEqual([[volume, ['a.jpg', 'b.jpg']]]);
		disks[1].isGone = false;
		const copying = library.copyAgain(volume);
		expect([library.isCopying, library.lostOf(volume)]).toEqual([true, []]);
		await copying;
		expect(kept()).toEqual(['b.jpg']);
		expect(lost.mock.calls.slice(1)).toEqual([
			[volume, []],
			[volume, ['a.jpg']],
		]);
		expect([library.isCopying, volume.pages[1].imageError]).toEqual([false, undefined]);
		expect(volume.pages.map(({ thumbUrl }) => !!thumbUrl)).toEqual([false, true]);
	});

	it('is no reason not to ask for its pictures while it is tried again', async () => {
		const { library, disksOf } = await visit();
		const [disk, other] = disksOf('a.pdf', 'b.jpg');
		disk.isGone = true;
		const volume = library.addFiles([
			{ file: other.file, pages: 1 },
			{ file: disk.file, pages: 2 },
		]);
		await done();
		const seen = () =>
			volume.pages.map((page) => [library.isLost(page), page.imageError ?? !!page.thumbUrl]);
		const before = [
			[false, true],
			[true, t('page.gone')],
			[true, t('page.gone')],
		];
		expect(seen()).toEqual(before);
		const trying = library.copyAgain(volume);
		expect(seen()).toEqual([
			[false, true],
			[false, false],
			[false, false],
		]);
		await trying;
		expect(seen()).toEqual(before);
	});

	it('is copied with those beside it once a person has seen one of them again', async () => {
		const { library, disksOf } = await visit();
		const disks = disksOf('a.jpg', 'b.jpg');
		for (const disk of disks) disk.isGone = true;
		const { pages } = add(library, disks);
		await done();
		expect(await library.picture(pages[0])).toBeNull();
		expect(pages[0].imageError).toBe(t('page.gone'));
		for (const disk of disks) disk.isGone = false;
		expect(await (await library.picture(pages[0]))!.text()).toBe('All of a.jpg');
		await done();
		expect(kept()).toEqual(['a.jpg', 'b.jpg']);
	});

	it('is copied after the others where it is seen again meanwhile', async () => {
		const { library, disksOf } = await visit();
		const [a, b, c] = disksOf('a.jpg', 'b.jpg', 'c.jpg');
		a.isGone = true;
		const { promise, resolve: goOn } = Promise.withResolvers<void>();
		b.until = () => promise;
		const volume = add(library, [a, b, c]);
		await done();
		a.isGone = false;
		expect(await library.picture(volume.pages[0])).not.toBeNull();
		await done();
		const saving = vi.fn();
		void Array.fromAsync(library.scansOf(volume)).then(saving);
		await done();
		// All are still on their way: none is to be asked for by anybody else.
		expect([library.isCopying, small.mock.calls, saving.mock.calls]).toEqual([true, [], []]);
		goOn();
		await vi.waitFor(() => expect(saving).toHaveBeenCalled());
		expect([library.isCopying, kept()]).toEqual([false, ['b.jpg', 'c.jpg', 'a.jpg']]);
		await vi.waitFor(() => expect(small).toHaveBeenCalledTimes(3));
	});

	it('goes before all small pictures also where it is copied by itself', async () => {
		const { library, disksOf } = await visit();
		const [a, b] = disksOf('a.jpg', 'b.jpg');
		a.isGone = true;
		const [ofB, again] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
		b.until = () => ofB.promise;
		const volume = add(library, [a, b]);
		await done();
		a.isGone = false;
		await library.picture(volume.pages[0]);
		a.until = () => again.promise;
		ofB.resolve();
		await vi.waitFor(() => expect(kept()).toEqual(['b.jpg']));
		await done();
		expect(small).not.toHaveBeenCalled();
		again.resolve();
		await vi.waitFor(() => expect(small).toHaveBeenCalledTimes(2));
		expect(kept()).toEqual(['b.jpg', 'a.jpg']);
	});

	it('is missing with all of its pages from a volume that is saved', async () => {
		const { library, disksOf } = await visit();
		const [a, gone, b] = disksOf('a.jpg', 'gone.pdf', 'b.pdf');
		gone.isGone = true;
		const volume = library.addFiles(
			[a, gone, b].map(({ file }) => ({ file, pages: file.name.endsWith('pdf') ? 3 : 1 })),
		);
		await done();
		const scans = await Array.fromAsync(library.scansOf(volume));
		const [there, missing] = [Array(3).fill(false), Array(3).fill(true)];
		expect(scans.map(({ isMissing }) => isMissing)).toEqual([false, ...missing, ...there]);
	});

	it('is told of also where it is a browser’s own, which is read only then', async () => {
		const { library } = await visit();
		const [gone, there] = ['a.jpg', 'b.jpg'].map((name) => new File([name], name));
		const unreadable = { arrayBuffer: () => Promise.reject(new DOMException('', 'NotFoundError')) };
		vi.spyOn(gone, 'slice').mockReturnValue({
			...unreadable,
			text: unreadable.arrayBuffer,
		} as never);
		shelf.keepPicture.mockImplementation(async (...picture) => {
			if (picture[2] === gone) throw new DOMException('Failed to write blobs', 'DataError');
			await keepPicture(...picture);
		});
		const volume = add(library, [gone, there]);
		await done();
		expect([library.keeps, library.isCopying, kept()]).toEqual([true, false, ['b.jpg']]);
		expect(lost.mock.calls).toEqual([[volume, ['a.jpg']]]);
	});

	it('is told of also where there was no room for it at first', async () => {
		const { library, disksOf } = await visit();
		const [disk] = disksOf('a.jpg');
		shelf.keepPicture.mockRejectedValueOnce(new DOMException('No room', 'QuotaExceededError'));
		vi.useFakeTimers();
		const volume = add(library, [disk]);
		await vi.advanceTimersByTimeAsync(1000);
		expect([library.keeps, library.lostOf(volume)]).toEqual([false, []]);
		disk.isGone = true;
		await vi.advanceTimersByTimeAsync(10_000);
		expect(library.keeps).toBe(true);
		expect(lost).toHaveBeenLastCalledWith(volume, ['a.jpg']);
	});

	it('is forgotten with its volume', async () => {
		const { library, disksOf } = await visit();
		const [gone, other] = disksOf('a.jpg', 'b.jpg');
		gone.isGone = true;
		const volume = add(library, [gone]);
		await done();
		library.remove(volume.id);
		expect(lost.mock.calls).toEqual([
			[volume, ['a.jpg']],
			[volume, []],
		]);
		shelf.keepPicture.mockImplementation(() => new Promise(() => {}));
		add(library, [other]);
		expect(library.isCopying).toBe(true);
	});
});

describe('files that are not in the file of a volume', () => {
	it('are missing from the start, as they are at the next visit, and that is told', async () => {
		const { library, disksOf } = await visit();
		const { volume: of, ...rest } = saved(disksOf('1.jpg')[0].file);
		const pages = [1, 2, 3, 4].map((number) => ({ number }));
		const documents = [{ first: 2, pages: 2 }];
		const volume = library.addSaved({ ...rest, volume: { ...of, pages, documents } });
		expect(library.missingOf(volume).map(({ pageNumber }) => pageNumber)).toEqual([2, 4]);
		expect(volume.pages.map(({ imageError }) => !!imageError)).toEqual([false, true, true, true]);
		await done();
		expect(lost).toHaveBeenCalledExactlyOnceWith(volume, []);
	});

	it('are none of an archive, whose pictures come from there', async () => {
		const { library, disksOf } = await visit();
		const { volume: of, ...rest } = saved(disksOf('1.jpg')[0].file);
		const about = { ...of, id: 'R1', kind: 'archive' } as const;
		const volume = library.addSaved({ ...rest, volume: about, pictures: new Map() });
		expect(library.missingOf(volume)).toEqual([]);
	});
});

describe('files that the visit before had not copied yet when it ended', () => {
	const size = { width: 2000, height: 3000 };
	/** That one had opened so many scans, and copied these of them. */
	function before(scans: number, copied: number[], documents?: KeptVolume['documents']): void {
		const pages = Array.from({ length: scans }, (_, i) => ({ number: i + 1, size }));
		volumes.push({ id: 'files-1', title: 'Brev', kind: 'files', addedAt: 1, pages, documents });
		for (const n of copied) pictures.set(`files-1/${n}`, new File([`${n}`], `${n}.jpg`));
	}
	/** This one, once it knows what is there. */
	async function next() {
		const { library, disksOf } = await visit();
		await done();
		const volume = library.volume('files-1')!;
		const missing = () => library.missingOf(volume).map(({ name }) => name);
		return { library, disksOf, volume, missing };
	}
	const opened = (disks: readonly Disk[], its = size) =>
		disks.map(({ file }) => ({ file, pages: 1, size: its }));

	it('are missing, which their pages say too', async () => {
		before(4, [1, 3]);
		const { library, volume, missing } = await next();
		expect(missing()).toEqual(['2.jpg', '4.jpg']);
		expect(volume.pages.map((page) => library.isLost(page))).toEqual([false, true, false, true]);
		expect(volume.pages.map(({ imageError }) => imageError)).toEqual([
			undefined,
			t('page.noFile'),
			undefined,
			t('page.noFile'),
		]);
		expect(await library.picture(volume.pages[1])).toBeNull();
		expect(volume.pages[1].imageError).toBe(t('page.noFile'));
		// Nothing of it is on its way.
		expect([library.isCopying, library.lostOf(volume)]).toEqual([false, []]);
	});

	it('are missing with all of their pages', async () => {
		before(5, [1], [{ first: 2, pages: 3 }]);
		const { library, volume, missing } = await next();
		expect(missing()).toEqual(['2.jpg', '5.jpg']);
		expect(volume.pages.filter((page) => library.isLost(page))).toHaveLength(4);
	});

	it('are none of a volume that has them all, nor of an archive', async () => {
		before(2, [1, 2]);
		volumes.push({ ...volumes[0], id: 'R1', kind: 'archive' });
		const { library, volume, missing } = await next();
		expect([missing(), library.missingOf(library.volume('R1')!)]).toEqual([[], []]);
		expect(volume.pages.some(({ imageError }) => imageError)).toBe(false);
	});

	it('take their places again when a person chooses them once more', async () => {
		before(4, [1, 3]);
		const { library, disksOf, volume, missing } = await next();
		// All of the folder, as they opened it.
		const disks = disksOf('1.jpg', '2.jpg', '3.jpg', '4.jpg', 'other.jpg');
		expect(library.bringBack(volume, opened(disks))).toBe(2);
		expect([missing(), library.isCopying]).toEqual([[], true]);
		await done();
		expect([...pictures.keys()].toSorted()).toEqual([1, 2, 3, 4].map((n) => `files-1/${n}`));
		expect(await (await library.picture(volume.pages[3]))!.text()).toBe('All of 4.jpg');
		expect(volume.pages.map(({ imageError, thumbUrl }) => [imageError, !!thumbUrl])).toEqual(
			Array(4).fill([undefined, true]),
		);
		expect(library.isCopying).toBe(false);
	});

	it('are not taken for others of the same name', async () => {
		before(2, [1]);
		const { library, disksOf, volume, missing } = await next();
		expect(library.bringBack(volume, opened(disksOf('2.jpg'), { width: 10, height: 10 }))).toBe(0);
		expect(library.bringBack(volume, [{ ...opened(disksOf('2.jpg'))[0], pages: 2 }])).toBe(0);
		expect(missing()).toEqual(['2.jpg']);
	});

	it('are forgotten with their volume', async () => {
		before(2, [1]);
		const { library, volume } = await next();
		library.remove('files-1');
		expect(library.missingOf(volume)).toEqual([]);
	});

	it('are waited for while another window is copying them', async () => {
		const held = Promise.withResolvers<void>();
		const request = vi.fn(async (_: string, then: () => unknown) => {
			await held.promise;
			await then();
		});
		vi.stubGlobal('navigator', { locks: { request } });
		before(2, [1]);
		const { missing } = await next();
		expect(missing()).toEqual([]);
		pictures.set('files-1/2', new File(['2'], '2.jpg'));
		held.resolve();
		await done();
		expect(missing()).toEqual([]);
	});
});

it('what a list says of a file is said of all its pages, and of both halves of one that is cut', async () => {
	const { library } = await visit();
	const about = { title: 'Brev' };
	const volume = library.addFiles([
		{ file: new File(['a'], '1.jpg'), pages: 1, size: { width: 200, height: 100 }, about },
		{ file: new File(['b'], 'b.pdf'), pages: 2, about },
		{ file: new File(['c'], 'c.jpg'), pages: 1 },
	]);
	const scan = { width: 200, height: 100 };
	const half = (side: 'left' | 'right', x: number) =>
		({ scan, side, turn: 0, rect: { x, y: 0, w: 100, h: 100 } }) as const;
	library.arrange(volume.pages[0], [half('left', 0), half('right', 100)]);
	expect(volume.pages.map((page) => page.about?.title ?? '')).toEqual(
		'Brev Brev Brev Brev '.split(' '),
	);
});
