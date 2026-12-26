import type { Part } from '@ra-atr/document';
import { EndpointError, type Finding } from '@ra-atr/reading';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PageReader } from './model-server.ts';
import { BLUE, pictureOf } from './pictures.fixtures.ts';
import { readScan } from './read.ts';
import type { Scan } from './scans.ts';
import { readingSchema } from './wire.ts';

const finder = vi.hoisted(() => ({ findPages: vi.fn<() => Promise<Finding>>() }));
vi.mock('./finder.ts', () => finder);

const picture = pictureOf(8, 4, () => BLUE);
const size = { width: 800, height: 400 };
const { signal } = new AbortController();

const scan: Scan = {
	name: 'A0065848_00010',
	volume: { id: 'A0065848', title: 'Domböcker', scan: 10 },
	size,
	small: async () => picture,
	picture: async () => picture,
	address: ({ rect }: Part) => `https://archive.example/${rect.x}-${rect.w}`,
};
const line = (text: string) => [{ kind: 'Text', box: null, lines: [{ text }] }];
const read = vi.fn<PageReader['read']>();
const reader: PageReader = { model: 'Swemotron-HTR', kind: 'endpoint', read };

const two: Finding = { kind: 'two', opening: 0.99, fold: 0.5, turns: [0, 180] };

beforeEach(() => {
	vi.resetAllMocks();
	finder.findPages.mockResolvedValue(two);
	read.mockImplementation(async (_, { id }) => ({ blocks: line(id), isComplete: true }));
});

describe('reading a scan', () => {
	it('reads both pages of an opening at the same time, each as it is upright', async () => {
		const waits = Promise.withResolvers<void>();
		read.mockImplementation(async (_, { id }) => {
			await waits.promise;
			return { blocks: line(id), isComplete: true, spot: [16, 8] };
		});
		const reading = readScan(scan, reader, { signal });
		await vi.waitUntil(() => read.mock.calls.length === 2);
		waits.resolve();
		const { pages, ...about } = await reading;
		expect(about).toEqual({
			scan: {
				name: 'A0065848_00010',
				...size,
				volume: scan.volume,
				picture: 'https://archive.example/0-800',
			},
			model: 'Swemotron-HTR',
			notes: [],
		});
		expect(pages).toEqual([
			{
				side: 'left',
				part: { rect: { x: 0, y: 0, w: 400, h: 400 }, turn: 0 },
				width: 400,
				height: 400,
				picture: 'https://archive.example/0-400',
				isComplete: true,
				blocks: line('A0065848_00010_left'),
				spot: [16, 8],
			},
			{
				side: 'right',
				part: { rect: { x: 400, y: 0, w: 400, h: 400 }, turn: 180 },
				width: 400,
				height: 400,
				picture: 'https://archive.example/400-400',
				isComplete: true,
				blocks: line('A0065848_00010_right'),
				spot: [16, 8],
			},
		]);
		expect(readingSchema.safeParse(await reading).success).toBe(true);
	});

	it('reads one side where only that is wanted', async () => {
		const { pages } = await readScan(scan, reader, { side: 'right', signal });
		expect(pages.map(({ side }) => side)).toEqual(['right']);
		expect(read).toHaveBeenCalledTimes(1);
	});

	it('reads a scan with one page as it is, whichever side is wanted', async () => {
		finder.findPages.mockResolvedValue({ ...two, kind: 'one', opening: 0.01, turns: [0] });
		const { pages } = await readScan(scan, reader, { side: 'left', signal });
		expect(pages).toEqual([
			{
				...size,
				part: undefined,
				picture: 'https://archive.example/0-800',
				isComplete: true,
				blocks: line('A0065848_00010'),
			},
		]);
	});

	it('puts a page upright that lies on its side', async () => {
		finder.findPages.mockResolvedValue({ ...two, kind: 'one', opening: 0.01, turns: [90] });
		const { pages } = await readScan(scan, reader, { signal });
		expect(pages[0]).toMatchObject({
			part: { rect: { x: 0, y: 0, w: 800, h: 400 }, turn: 90 },
			width: 400,
			height: 800,
		});
		expect(pages[0]!.side).toBeUndefined();
	});

	it('goes on without the page finder, and says so', async () => {
		const told = vi.spyOn(console, 'error').mockImplementation(() => {});
		finder.findPages.mockRejectedValue(new Error('no network'));
		const { pages, notes } = await readScan(scan, reader, { signal });
		expect(pages).toHaveLength(1);
		expect(notes).toEqual([expect.stringContaining('uncut')]);
		expect(told).toHaveBeenCalledOnce();
	});

	it('has no addresses for a picture that is only here', async () => {
		const here = { ...scan, volume: undefined, address: () => undefined };
		const reading = await readScan(here, reader, { signal });
		expect([reading.scan, ...reading.pages].flatMap((of) => of.picture ?? [])).toEqual([]);
		expect(reading.scan.volume).toBeUndefined();
	});

	it('tells how much has been written on all its pages', async () => {
		const onwritten = vi.fn<(characters: number) => void>();
		read.mockImplementation(async (_, { id, onwritten }) => {
			onwritten?.(id.endsWith('left') ? 100 : 20);
			return { blocks: [], isComplete: true };
		});
		await readScan(scan, reader, { signal, onwritten });
		expect(onwritten.mock.calls).toEqual([[100], [120]]);
	});
});

describe('a page that cannot be read', () => {
	it('is said to be missing beside the one that could', async () => {
		read.mockImplementation(async (_, { id }) => {
			if (id.endsWith('left')) throw new EndpointError('busy');
			return { blocks: line(id), isComplete: true };
		});
		const { pages, notes } = await readScan(scan, reader, { signal });
		expect(pages.map(({ side }) => side)).toEqual(['right']);
		expect(notes).toEqual([
			'The left page is missing. The model server has too much to do right now. Try again in a minute.',
		]);
		read.mockImplementation(async (_, { id }) => {
			if (id.endsWith('right')) throw new Error('secret detail');
			return { blocks: line(id), isComplete: true };
		});
		expect((await readScan(scan, reader, { signal })).notes).toEqual([
			'The right page is missing. Something went wrong with it.',
		]);
	});

	it('is an error where nothing could be read', async () => {
		read.mockRejectedValue(new EndpointError('unreachable'));
		await expect(readScan(scan, reader, { signal })).rejects.toMatchObject({
			problem: 'unreachable',
		});
	});
});
