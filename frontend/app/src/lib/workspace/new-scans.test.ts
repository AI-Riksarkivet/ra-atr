/** What is done with the files that come into a folder. The folder and the reading are stand-ins. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AnyFile } from '#lib/disk-file.ts';
import { library, type OpenedFile, type Volume } from '#lib/library/library.svelte.ts';
import { matchTexts } from '#lib/transcriptions/match.ts';
import { textsIn } from '#lib/transcriptions/take.ts';
import type { ImageDocument } from '#lib/types.ts';
import { BESIDE, newScans } from './new-scans.svelte.ts';

const { folder, asked, reading, said } = vi.hoisted(() => {
	const asked = new Set<unknown>();
	return {
		asked,
		folder: { files: new Map<string, number>(), isAway: false, broken: new Set<string>() },
		said: [] as string[],
		reading: {
			unread: (pages: readonly ImageDocument[]) =>
				pages.filter((page) => page.groups.length === 0 && !asked.has(page)),
			isAsked: (page: unknown) => asked.has(page),
			readPages: (pages: readonly unknown[]) => pages.forEach((page) => asked.add(page)),
		},
	};
});
const put = vi.hoisted(() => new Map<string, string>());

vi.mock('#lib/engine/reading.svelte.ts', () => ({ reading }));
vi.mock('#lib/engine/engine.svelte.ts', () => ({ engine: { phase: 'off' } }));
vi.mock('#lib/scans/scans.svelte.ts', () => ({ PATIENCE: 1000, scans: {} }));
vi.mock('./read.ts', () => ({
	readPages: async (pages: readonly unknown[]) => {
		reading.readPages(pages);
		return true;
	},
}));
vi.mock('@ui-kit/core/toast', () => ({
	toast: { warning: (text: string) => said.push(text), error: (text: string) => said.push(text) },
}));
vi.mock('#lib/paged-files/index.ts', async (original) => ({
	...(await original<object>()),
	lookInto: async ({ name }: AnyFile) => {
		if (folder.broken.has(name)) throw new Error('broken');
		return { pages: name.endsWith('.pdf') ? 2 : 1, size: { width: 100, height: 100 } };
	},
}));
vi.mock('#lib/computer.ts', () => ({
	lookAgain: async () => {
		if (folder.isAway) throw new Error('away');
		const paths = new Map<AnyFile, string>();
		for (const [path, size] of folder.files)
			paths.set({ name: path.split('/').at(-1)!, type: '', size } as AnyFile, path);
		return { files: [...paths.keys()], paths };
	},
	putBeside: async (scan: string, name: string, text: string) => {
		const place = scan.replace(/[^/]+$/, name);
		if (put.has(place)) return false;
		put.set(place, text);
		return true;
	},
}));

let volume: Volume;

/** The model has read them all, each with its own name. */
function readAll(): void {
	for (const page of asked as Set<ImageDocument>) {
		const bbox = { x: 0, y: 0, w: 90, h: 5, confidence: 1 };
		page.lines = [{ id: 0, bbox, text: `on ${page.name}`, confidence: 1, complete: true }];
		page.groups = [{ id: 'a', name: '', lineIds: [0], collapsed: false }];
	}
	asked.clear();
}
const look = () => vi.advanceTimersByTimeAsync(5000);
const names = () => volume.pages.map(({ name }) => name);

beforeEach(() => {
	vi.useFakeTimers();
	folder.files = new Map([['/scans/1.jpg', 10]]);
	folder.isAway = false;
	folder.broken.clear();
	put.clear();
	asked.clear();
	said.length = 0;
	const file = { name: '1.jpg', type: '', size: 10 } as AnyFile;
	const opened: OpenedFile[] = [{ file, pages: 1, size: { width: 100, height: 100 } }];
	volume = library.addFiles(opened, 'scans');
	newScans.remember(volume, '/scans', opened, new Map([[file, '/scans/1.jpg']]));
});
afterEach(async () => {
	newScans.stop(volume);
	library.remove(volume.id);
	await vi.advanceTimersByTimeAsync(10_000);
	vi.useRealTimers();
});

it('reads what is unread and what comes, and puts each text beside its scan', async () => {
	await newScans.start(volume, 'txt');
	readAll();
	await look();
	expect([...put]).toEqual([['/scans/1.txt', expect.stringContaining('on 1.jpg')]]);

	folder.files.set('/scans/box/2.pdf', 20);
	await look();
	expect(names()).toEqual(['1.jpg']);
	await look();
	expect(names()).toEqual(['1.jpg', '2-1.jpg', '2-2.jpg']);
	expect(newScans.of(volume)?.came).toBe(2);
	expect(put.size).toBe(1);
	readAll();
	await look();
	expect(put.get('/scans/box/2.txt')).toMatch(/on 2-1\.jpg[^]*on 2-2\.jpg/);
	expect(said).toEqual([]);
});

it.each(BESIDE)(
	'puts texts there as %s that find their scans when the folder is opened again',
	async (way) => {
		await newScans.start(volume, way);
		folder.files.set('/scans/box/2.pdf', 20);
		await look();
		await look();
		readAll();
		await look();
		const { texts } = await textsIn({
			files: [...put].map(([path, text]) => new File([text], path.split('/').at(-1)!)),
		});
		const scans = volume.pages.map((page) => ({ name: page.name, page }));
		const { matches, others } = matchTexts(texts, scans);
		expect(others).toEqual([]);
		expect(matches.map(({ scan }) => scan.name)).toEqual(['1.jpg', '2-1.jpg', '2-2.jpg']);
	},
);

it('shows an empty folder, and what comes into it', async () => {
	const empty = library.addFiles([], 'empty');
	newScans.remember(empty, '/scans', []);
	folder.files.clear();
	await newScans.start(empty, 'txt');
	folder.files.set('/scans/1.jpg', 5);
	await look();
	await look();
	expect(empty.pages.map(({ id, name }) => [id, name])).toEqual([[`${empty.id}/1`, '1.jpg']]);
	// More may come: it is no volume of one page.
	expect(library.isOnePage(empty)).toBe(false);
	readAll();
	await look();
	expect([...put.keys()]).toEqual(['/scans/1.txt']);
	library.remove(empty.id);
});

it('waits for a file that is still being written', async () => {
	await newScans.start(volume, null);
	for (const size of [0, 0, 5, 9]) {
		folder.files.set('/scans/2.jpg', size);
		await look();
		expect(names()).toEqual(['1.jpg']);
	}
	await look();
	expect(names()).toEqual(['1.jpg', '2.jpg']);
	readAll();
	await look();
	expect(put.size).toBe(0);
});

it('leaves a text that is there, and says so', async () => {
	put.set('/scans/1.txt', 'by hand');
	await newScans.start(volume, 'txt');
	readAll();
	await look();
	expect(put.get('/scans/1.txt')).toBe('by hand');
	expect(said).toEqual([expect.stringContaining('1.txt')]);
});

it('tells once of a file that cannot be opened, and tries it some times before', async () => {
	await newScans.start(volume, null);
	folder.broken.add('2.jpg');
	folder.files.set('/scans/2.jpg', 5);
	for (let i = 0; i < 5; i++) await look();
	expect(said).toEqual([]);
	for (let i = 0; i < 5; i++) await look();
	expect(said).toEqual([expect.stringContaining('2.jpg')]);
	expect(names()).toEqual(['1.jpg']);
});

it('goes on when the folder can be reached again', async () => {
	await newScans.start(volume, null);
	folder.isAway = true;
	await look();
	expect(newScans.of(volume)?.isAway).toBe(true);
	folder.isAway = false;
	folder.files.set('/scans/2.jpg', 5);
	await look();
	await look();
	expect(newScans.of(volume)?.isAway).toBe(false);
	expect(names()).toEqual(['1.jpg', '2.jpg']);
});

it('takes nothing more once it is stopped, and still puts the texts of what came', async () => {
	await newScans.start(volume, 'page');
	newScans.stop(volume);
	folder.files.set('/scans/2.jpg', 5);
	readAll();
	await look();
	await look();
	expect(names()).toEqual(['1.jpg']);
	expect([...put.keys()]).toEqual(['/scans/1.page.xml']);
});
