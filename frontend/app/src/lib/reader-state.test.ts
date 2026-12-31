import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Block, type BlockReader, EndpointError, splitBlocks } from '@ra-atr/reading';
import type { PassedOverAnswer } from '../worker-passed-over.ts';
import type { withPart as WithPart } from './reader/again.ts';
import { PAGE_MODELS } from './reader-config.ts';
import { applyBlocks, beginRead, finishRead } from './reader-document.ts';
import type { ReaderClient } from './reader/reader.svelte';
import { PAGE_TOO_LARGE } from './reader/types.ts';
import { sheetRound, withSome } from './reader-size.ts';
import type { ImageDocument, Rect } from './types.ts';

type Client = Pick<ReaderClient, 'initialize' | 'prepare' | 'read' | 'loaded'>;

/** The model in this browser. */
const client = vi.hoisted(() => ({
	initialize: vi.fn<Client['initialize']>(),
	prepare: vi.fn<Client['prepare']>(),
	read: vi.fn<Client['read']>(),
	loaded: undefined as Client['loaded'],
}));
vi.mock('./reader/reader.svelte', () => ({
	ReaderClient: class {
		constructor() {
			return client;
		}
	},
}));
const { cutOut } = vi.hoisted(() => ({
	cutOut: vi.fn(async (_: Blob, _part: Rect, _sheet: Rect) => new Blob(['cut'])),
}));
vi.mock('./library/pictures', () => ({ cutOut }));
const { windowStays } = vi.hoisted(() => ({ windowStays: vi.fn(async () => {}) }));
vi.mock('./closing.ts', () => ({ windowStays }));
const again = vi.hoisted(() => ({
	leftOut: vi.fn(async (): Promise<PassedOverAnswer | undefined> => ({ share: 0, parts: [] })),
	sideForAgain: vi.fn((): number | undefined => undefined),
	gainOf: vi.fn(() => 0),
	withPart: vi.fn((): ReturnType<typeof WithPart> => undefined),
}));
vi.mock('./reader/again', () => again);
const { areAstray } = vi.hoisted(() => ({
	areAstray: vi.fn(async (_: Blob, _boxes: Rect[]) => true),
}));
vi.mock('./reader/astray', () => ({ areAstray }));
const { PageReaderState } = await import('./reader-state.svelte.ts');

beforeEach(() => {
	vi.stubGlobal('matchMedia', () => ({ matches: false }));
	vi.stubGlobal('requestAnimationFrame', () => 1);
	vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	client.loaded = undefined;
});

/** Nobody stops it. */
const { signal } = new AbortController();

/** A page whose picture comes when the test says so, and what reads it. */
function pageOnItsWay() {
	const page = {
		id: 'page',
		imageSize: { width: 100, height: 100 },
		groups: [],
		lines: [],
		lineCounter: 0,
		groupCounter: 0,
	} as unknown as ImageDocument;
	let hasCome = () => {};
	const picture = new Promise<Blob>((resolve) => (hasCome = () => resolve(new Blob())));
	const changed = vi.fn();
	const reader = new PageReaderState({ document: () => page, image: () => picture, changed });
	const read = vi.fn<BlockReader['read']>(async () => ({
		blocks: [],
		finish: 'stop',
	}));
	reader.remote = { model: 'model', read };
	return { reader, page, read, changed, hasCome };
}

/** The same with its picture there, and with what stood on it before. */
function pageThere({ regions = [] as Rect[] } = {}) {
	const { hasCome, ...rest } = pageOnItsWay();
	hasCome();
	for (const region of regions) {
		const { id } = beginRead(rest.page, region, false, [], { model: 'model' });
		const { blocks } = answer('former');
		applyBlocks(rest.page, id, blocks);
		finishRead(rest.page, id, { status: 'done' });
	}
	return rest;
}

/** What a reader answers: a block of one line over all of what it was shown. */
const answer = (text: string) => ({
	blocks: [
		{ cls: 'Text', box: [0, 0, 1, 1], isOpen: false, lines: [text] } satisfies Block as Block,
	],
	finish: 'stop' as const,
});
const textsOn = ({ lines }: ImageDocument) => lines.map(({ text }) => text);

it('reads a page when its picture has come', async () => {
	const { reader, read, hasCome } = pageOnItsWay();
	const done = reader.readDocument('page', signal);
	hasCome();
	await done;
	expect(read).toHaveBeenCalledOnce();
	expect(reader.underWay('page')).toBeUndefined();
});

it('does not take what ends with the window for the end of the page', async () => {
	for (const ends of [
		async () => ({ ...answer('Stock'), finish: 'length' as const }),
		() => Promise.reject(new EndpointError('unreachable', 'http://gpu')),
	]) {
		const { reader, page, read } = pageThere();
		read.mockImplementationOnce(ends);
		let stays = () => {};
		windowStays.mockReturnValueOnce(new Promise<void>((resolve) => (stays = resolve)));
		const done = reader.readDocument('page', signal);
		await vi.waitUntil(() => windowStays.mock.calls.length > 0);
		await new Promise((resolve) => setTimeout(resolve));
		// This is what the next visit finds, and offers to go on with.
		expect(page.reads![0].status).toBe('reading');
		// The person has stayed after all.
		stays();
		await done;
		expect(page.reads![0].status).not.toBe('reading');
		windowStays.mockClear();
	}
});

it('reads it on the server that it was asked of, though another has come in its place since', async () => {
	const { reader, page, read, hasCome } = pageOnItsWay();
	const done = reader.readDocument('page', signal);
	reader.remote = null;
	hasCome();
	await done;
	expect(read).toHaveBeenCalledOnce();
	expect(page.reads![0].model).toBe('model');
});

it('notes what a person had the model asked, where that was not the usual', async () => {
	const { reader, page, read } = pageThere();
	const rect = { x: 0, y: 0, w: 50, h: 50 };
	await reader.readRegion('page', rect, signal);
	expect(page.reads!.at(-1)!.prompt).toBeUndefined();
	const prompt = { words: 'Läs sidan.', asRegions: true as const };
	reader.remote = { model: 'model', ownPrompt: () => prompt, read };
	await reader.readRegion('page', rect, signal);
	expect(page.reads!.at(-1)!.prompt).toEqual(prompt);
	// For a table it was asked in words that are made for one.
	await reader.readRegion('page', rect, signal, true);
	expect(page.reads!.at(-1)).toMatchObject({ asTable: true, status: 'done' });
	expect(page.reads!.at(-1)!.prompt).toBeUndefined();
});

it.each(['stop', 'gone'])(
	'notes nothing of it where the model turns out to heed no such words: %s',
	async (end) => {
		const { reader, page, read } = pageThere();
		let isKnown = false;
		reader.remote = {
			model: 'model',
			ownPrompt: () => (isKnown ? undefined : { words: 'Läs sidan.' }),
			read,
		};
		read.mockImplementation(async (_, { onWritten }) => {
			isKnown = true;
			onWritten(answer('ny').blocks);
			if (end === 'gone') throw new Error('gone');
			return answer('ny');
		});
		await reader.readDocument('page', signal);
		expect(textsOn(page)).toEqual(['ny']);
		expect(page.reads!.at(-1)!.prompt).toBeUndefined();
	},
);

it('makes a page ready for the model in this browser, and none for a server or of which regions are read', async () => {
	const { reader, page, hasCome } = pageOnItsWay();
	hasCome();
	await reader.prepare('page');
	expect(client.prepare).not.toHaveBeenCalled();
	reader.remote = null;
	await reader.prepare('page');
	expect(client.prepare).toHaveBeenCalledOnce();
	expect(client.prepare.mock.lastCall![0]).toBeInstanceOf(Blob);
	const { imageSize } = page;
	page.imageSize = undefined;
	await reader.prepare('page');
	page.imageSize = imageSize;
	const ofRegions = pageThere({ regions: [{ x: 0, y: 0, w: 50, h: 50 }] }).reader;
	ofRegions.remote = null;
	await ofRegions.prepare('page');
	expect(client.prepare).toHaveBeenCalledOnce();
});

it('leaves a page alone whose picture cannot be had', async () => {
	const { page, reader, changed } = pageThere();
	const without = new PageReaderState({ document: () => page, image: async () => null, changed });
	await without.prepare('page');
	expect(client.prepare).not.toHaveBeenCalled();
	// Something is wrong with it, of which it tells still.
	const { id } = beginRead(page, { x: 0, y: 0, w: 100, h: 100 }, true, [], { model: 'model' });
	finishRead(page, id, { status: 'error', failure: { detail: 'broken' } });
	without.remote = reader.remote;
	await without.readDocument('page', signal);
	page.imageSize = undefined;
	await reader.readDocument('page', signal);
	expect(page.reads).toMatchObject([{ id, status: 'error' }]);
	await reader.readRegion('page', { x: 0, y: 0, w: 50, h: 50 }, signal);
	expect(page.reads).toEqual([]);
});

describe('a region', () => {
	const region = { x: 20.4, y: 30, w: 40, h: 50.2 };

	it('is read as a picture of its own, and its text stands where it lies', async () => {
		const { reader, page, read } = pageThere();
		read.mockResolvedValue(answer('of the region'));
		await reader.readRegion('page', region, signal, true);
		const alone = { x: 20, y: 30, w: 40, h: 50 };
		expect(cutOut).toHaveBeenCalledExactlyOnceWith(expect.any(Blob), alone, alone);
		const [picture, { isRegion, asTable, maxSide }] = read.mock.lastCall!;
		expect(await picture.text()).toBe('cut');
		expect({ isRegion, asTable, maxSide }).toEqual({ isRegion: true, asTable: true });
		expect(textsOn(page)).toEqual(['of the region']);
		expect(page.groups[0].rect).toEqual({ x: 20, y: 30, w: 40, h: 50 });
		expect(page.reads).toMatchObject([
			{ status: 'done', whole: false, asTable: true, model: 'model' },
		]);
	});

	it('is shown on a blank sheet to a model that knows only whole pages', async () => {
		const { reader, page, read } = pageThere();
		page.imageSize = { width: 1500, height: 2400 };
		const line = { x: 140, y: 220, w: 1300, h: 140 };
		const seen: unknown[] = [];
		read.mockImplementation(async (_, { onWritten, onLooked }) => {
			const [, , sheet] = cutOut.mock.lastCall!;
			const [x, y] = [line.x - sheet.x, line.y - sheet.y];
			const box = [x / sheet.w, y / sheet.h, (x + line.w) / sheet.w, (y + line.h) / sheet.h];
			const blocks = [{ ...answer('one line').blocks[0], box: box as Block['box'] }];
			onWritten(blocks);
			onLooked!({ spot: [64, 16], at: Float32Array.of(x + 30, y + 20, 1) });
			seen.push(reader.underWay('page')!.looked);
			return {
				blocks,
				finish: 'stop',
				words: [{ text: 'one', block: 0, line: 0, certainty: 1, box: [x, y, x + 90, y + 50] }],
			};
		});
		const ours: BlockReader = { model: 'model', isOurs: async () => true, read };
		reader.remote = ours;
		await reader.readRegion('page', line, signal);
		const [, part, sheet] = cutOut.mock.lastCall!;
		expect(part).toEqual(line);
		expect(sheet).toEqual(sheetRound(line));
		expect(sheet.h).toBeGreaterThan(4 * line.h);
		expect(page.reads![0]).toMatchObject({ rect: line, status: 'done' });
		expect(page.groups[0].rect).toEqual(line);
		expect(page.lines[0].words![0].bbox).toEqual({ x: 140, y: 220, w: 90, h: 50 });
		expect(seen).toEqual([[{ spot: [64, 16], at: Float32Array.of(170, 240, 1) }]]);

		// A table fills what it is read from: its answer is begun for the model at the corner.
		reader.remote = ours;
		await reader.readRegion('page', line, signal, true);
		expect(cutOut.mock.lastCall![2]).toEqual(line);
		// Any other model is shown the region alone.
		reader.remote = { ...ours, isOurs: async () => false };
		await reader.readRegion('page', line, signal);
		expect(cutOut.mock.lastCall![2]).toEqual(line);
	});

	describe('in this browser', () => {
		const line = { x: 140, y: 220, w: 1000, h: 60 };
		const raw = '<x_0.1><y_0.1>över\nden rätta\nunder<x_0.9><y_0.9><class_Text>';

		/** A page of which a line is read, by a model that sees the lines over and under it too. */
		async function readLine() {
			const { reader, page } = pageThere();
			reader.remote = null;
			page.imageSize = { width: 1500, height: 2400 };
			client.loaded = { sessions: [], placesWords: true } as never;
			client.read.mockImplementation(async () => {
				const [, , sheet] = cutOut.mock.lastCall!;
				const wordOf = (text: string, line: number, y: number, x = 200) => {
					const [left, top] = [x - sheet.x, y - sheet.y];
					return { text, block: 0, line, certainty: 1, box: [left, top, left + 90, top + 40] };
				};
				const words = [wordOf('över', 0, 160), wordOf('den', 1, 230), wordOf('rätta', 1, 232, 300)];
				return {
					raw,
					finish: 'stop',
					page: {},
					words: [...words, wordOf('under', 2, 300)],
				} as never;
			});
			await reader.readRegion('page', line, signal);
			return page;
		}

		it('is shown with some of the page round it, which is left out again', async () => {
			const page = await readLine();
			const [, part, sheet] = cutOut.mock.lastCall!;
			expect(part).toEqual(withSome(line, page.imageSize!));
			expect(sheet).toEqual(sheetRound(part));
			expect(textsOn(page)).toEqual(['den rätta']);
			expect(page.lines[0].words!.map(({ text, bbox }) => [text, bbox.x, bbox.y])).toEqual([
				['den', 200, 230],
				['rätta', 300, 232],
			]);
			expect(page.reads).toMatchObject([{ rect: line, status: 'done' }]);
			expect(page.reads![0]).not.toHaveProperty('gained');
		});

		it('gets the region alone where its words would have no place', async () => {
			const { reader, page } = pageThere();
			reader.remote = null;
			page.imageSize = { width: 1500, height: 2400 };
			client.loaded = { sessions: [], placesWords: false } as never;
			client.read.mockResolvedValue({ raw, finish: 'stop', page: {} } as never);
			await reader.readRegion('page', line, signal);
			expect(cutOut.mock.lastCall!.slice(1)).toEqual([line, sheetRound(line)]);
			expect(textsOn(page)).toEqual(['över', 'den rätta', 'under']);
		});
	});

	it('is not read where the server cannot say what it has', async () => {
		const { reader, page, read } = pageThere();
		const isOurs = async () => {
			throw new EndpointError('unreachable', 'http://localhost');
		};
		reader.remote = { model: 'model', isOurs, read };
		await reader.readRegion('page', region, signal);
		expect(read).not.toHaveBeenCalled();
		expect(page.reads).toMatchObject([{ status: 'error' }]);
	});

	it('is read as far as it lies on the page', async () => {
		const { reader, page } = pageThere();
		await reader.readRegion('page', { x: -10, y: 80, w: 60, h: 60 }, signal);
		await reader.readRegion('page', { x: 200, y: -50, w: 60, h: 20 }, signal);
		await reader.readRegion('page', { x: -90, y: 200, w: 60, h: 20 }, signal);
		expect(cutOut.mock.calls.map(([, at]) => at)).toEqual([
			{ x: 0, y: 80, w: 50, h: 20 },
			{ x: 99, y: 0, w: 1, h: 1 },
			{ x: 0, y: 99, w: 1, h: 1 },
		]);
		expect(page.reads!.every(({ asTable }) => !asTable)).toBe(true);
	});
});

describe('what a page takes at the size that fits', () => {
	const former = { x: 0, y: 0, w: 100, h: 50 };

	it('is all of it, in place of what stood there', async () => {
		const { reader, page, read } = pageThere({ regions: [former] });
		read.mockResolvedValue({ ...answer('smaller'), scaledTo: 80 });
		const rect = { x: 0, y: 0, w: 100, h: 100 };
		await reader.readScaledDown('page', { rect, whole: true, fitSide: 80 }, signal);
		expect(read.mock.lastCall![1].maxSide).toBe(80);
		expect(cutOut).not.toHaveBeenCalled();
		expect(textsOn(page)).toEqual(['smaller']);
		expect(page.reads).toMatchObject([{ whole: true, requestedSide: 80, scaledTo: 80 }]);
	});

	it('is one region of it, beside what stands there', async () => {
		const { reader, page, read } = pageThere({ regions: [former] });
		read.mockResolvedValue(answer('smaller'));
		const rect = { x: 0, y: 50, w: 100, h: 50 };
		await reader.readScaledDown('page', { rect, whole: false, fitSide: 80, asTable: true }, signal);
		expect(read.mock.lastCall![1]).toMatchObject({ maxSide: 80, asTable: true });
		expect(textsOn(page)).toEqual(['former', 'smaller']);
	});
});

describe('the end of a reading', () => {
	const regions = [0, 50].map((y) => ({ x: 0, y, w: 100, h: 50 }));

	it('has the words of the lines', async () => {
		const { reader, page, read } = pageThere();
		const word = { text: 'ord', block: 0, line: 0, box: [10, 20, 30, 40], certainty: 0.5 };
		read.mockResolvedValue({ ...answer('ord'), words: [word] } as never);
		await reader.readDocument('page', signal);
		expect(page.lines[0].words).toMatchObject([{ text: 'ord', certainty: 0.5 }]);
	});

	it('is where the longest answer was cut off, without what ran in circles', async () => {
		const { reader, page } = pageThere();
		reader.remote = null;
		const loop = 'och '.repeat(400);
		const raw = `<x_0><y_0>Kära Syster\n${loop}`;
		client.read.mockResolvedValue({ raw, finish: 'length', page: {} } as never);
		await reader.readDocument('page', signal);
		expect(page.reads![0].status).toBe('incomplete');
		expect(page.lines[0].text).toBe('Kära Syster');
		expect(textsOn(page).join().length).toBeLessThan(loop.length / 2);
	});

	it('is that of a page of which not all was known', async () => {
		const { reader, page, read } = pageThere();
		read.mockResolvedValue({ ...answer('halv'), finish: 'stopped' });
		await reader.readDocument('page', signal);
		expect(read.mock.lastCall![1].isRegion).toBe(false);
		expect(page.reads).toMatchObject([{ status: 'stopped' }]);
		expect(textsOn(page)).toEqual(['halv']);
	});

	it('goes on with the next region after one that the reader has something against', async () => {
		const { reader, page, read } = pageThere({ regions });
		read.mockRejectedValueOnce(
			Object.assign(new Error('large'), { name: PAGE_TOO_LARGE, fitSide: 60 }),
		);
		read.mockResolvedValueOnce(answer('second'));
		await reader.readDocument('page', signal);
		expect(page.reads).toMatchObject([
			{ status: 'error', fitSide: 60, failure: { detail: 'large' } },
			{ status: 'done' },
		]);
		expect(textsOn(page)).toEqual(['second']);
	});

	it('is that of all of it where the reader is gone, or the person stops it', async () => {
		const stopped = Object.assign(new Error(''), { name: 'AbortError' });
		for (const error of [new EndpointError('unreachable', 'gone'), stopped]) {
			const { reader, page, read } = pageThere({ regions });
			read.mockRejectedValue(error);
			await reader.readDocument('page', signal);
			expect(read).toHaveBeenCalledOnce();
			// What was not begun stands as it was.
			expect(textsOn(page)).toEqual(['former']);
		}
	});
});

it('says where the model looks while it reads, on the page', async () => {
	const { reader, read } = pageThere();
	const looked = (x: number) => ({
		spot: [4, 2] as [number, number],
		at: Float32Array.of(x, 5, 1),
	});
	const seen: unknown[] = [];
	const note = () => seen.push(reader.underWay('page')?.looked.map(({ at }) => [...at]));
	read.mockImplementation(async (_, { onLooked }) => {
		note();
		for (const x of [1, 2]) onLooked!(looked(x));
		note();
		return answer('');
	});
	await reader.readRegion('page', { x: 20, y: 30, w: 40, h: 50 }, signal);
	note();
	expect(seen).toEqual([
		[],
		[
			[21, 35, 1],
			[22, 35, 1],
		],
		undefined,
	]);
});

it('says that the boxes of a page lie beside its writing, where another model gave them', async () => {
	const { reader, page } = pageThere();
	const read = vi.fn<BlockReader['read']>(async () =>
		answer('<x_0.1><y_0.1>Kära<x_0.5><y_0.5><class_Text>'),
	);
	reader.remote = { model: 'model', read };
	await reader.readDocument('page', signal);
	expect([areAstray.mock.lastCall![1].length, page.reads![0]!.astray]).toEqual([1, true]);
	reader.remote = { model: 'ours', isOurs: async () => true, read };
	await reader.readDocument('page', signal);
	expect([areAstray.mock.calls.length, page.reads!.at(-1)!.astray]).toEqual([1, undefined]);
});

describe('the model in this browser', () => {
	/** What it was asked for, once a page is read: `fits` is how large the picture was read. */
	async function asked(maxSide: number | undefined, fits = 3000) {
		const { reader, page } = pageThere();
		page.imageSize = { width: 2000, height: 3000 };
		reader.remote = null;
		client.read.mockImplementation(async (_image, _options, tell) => {
			tell!.onTokens?.({ raw: '<x_0><y_0>Kä' } as never);
			const isAgain = client.read.mock.calls.length > 1 && again.sideForAgain.mock.calls.length > 0;
			const raw = `<x_0><y_0>Kära${isAgain ? ' Syster' : ''}<x_1><y_1><class_Text>`;
			const read = { readWidth: (fits * 2) / 3, readHeight: fits };
			return { raw, finish: 'stop', page: { width: 2000, height: 3000, ...read } } as never;
		});
		const rect = { x: 0, y: 0, w: 2000, h: 3000 };
		if (maxSide)
			await reader.readScaledDown('page', { rect, whole: true, fitSide: maxSide }, signal);
		else await reader.readDocument('page', signal);
		return { page, options: client.read.mock.lastCall![1] };
	}

	it('reads by the published rule, and says how large it read the page', async () => {
		const { page, options } = await asked(undefined);
		expect(options).toMatchObject({
			rule: 'published',
			maxNewTokens: PAGE_MODELS['page-reader'].maxNewTokens,
		});
		expect(page.reads![0].model).toBe(PAGE_MODELS['page-reader'].repo);
		expect(page.reads![0].scaledTo).toBeUndefined();
		expect(textsOn(page)).toEqual(['Kära']);
		expect((await asked(undefined, 1536)).page.reads![0].scaledTo).toBe(1536);
	});

	it('reads a page once more that was not read in full, and takes that answer where it has more', async () => {
		const text = async () => {
			vi.clearAllMocks();
			const { page } = await asked(undefined);
			return [client.read.mock.calls.length, textsOn(page)[0], page.reads![0].gained];
		};
		expect(await text()).toEqual([1, 'Kära', undefined]);
		again.sideForAgain.mockReturnValueOnce(1536);
		expect(await text()).toEqual([2, 'Kära', undefined]);
		again.sideForAgain.mockReturnValueOnce(1536);
		again.gainOf.mockReturnValueOnce(40);
		expect(await text()).toEqual([2, 'Kära Syster', 40]);
		expect(client.read.mock.lastCall![1]).toMatchObject({ maxSide: 1536 });
	});

	it('has the second answer on the page also where the regions of the first were written to their end', async () => {
		const { reader, page } = pageThere();
		page.imageSize = { width: 2000, height: 3000 };
		reader.remote = null;
		vi.stubGlobal('requestAnimationFrame', (draw: (now: number) => void) =>
			setTimeout(() => draw(performance.now())),
		);
		const region = (top: number, text: string) =>
			`<x_0.1><y_${top}>${text}<x_0.9><y_${top + 0.1}><class_Text>`;
		const answers = [
			region(0.5, 'Vän') + region(0.7, 'Lund'),
			region(0.1, 'Kära') + region(0.5, 'Vän') + region(0.7, 'Lund'),
		];
		again.sideForAgain.mockReturnValueOnce(1536);
		again.gainOf.mockReturnValueOnce(1);
		client.read.mockImplementation(async (_image, _options, tell) => {
			// The first one has long been on the page when the second comes.
			if (answers.length === 1)
				await vi.waitFor(() => expect(textsOn(page)).toEqual(['Vän', 'Lund']));
			const raw = answers.shift()!;
			tell!.onTokens?.({ raw } as never);
			const size = { width: 2000, height: 3000, readWidth: 2000, readHeight: 3000 };
			return { raw, finish: 'stop', page: size } as never;
		});
		await reader.readDocument('page', signal);
		expect(textsOn(page)).toEqual(['Kära', 'Vän', 'Lund']);
		expect(page.groups.map(({ rect }) => rect!.y)).toEqual([300, 1500, 2100]);
	});

	describe('a part beside other text that was passed over', () => {
		const sheet = new Blob(['the part alone']);
		const part = { x: 0, y: 0.1, w: 0.2, h: 0.1 };
		const word = { text: 'Besvarat', block: 0, line: 0, certainty: 0.8 };
		const fuller = {
			blocks: splitBlocks(
				'<x_0><y_0.1>Besvarat<x_0.2><y_0.2><class_Text><x_0.3><y_0.1>Vän<x_1><y_1><class_Text>',
				{ finish: 'stop' },
			),
			words: [word],
			gained: 1,
		};
		async function readWith(meanwhile?: (page: ImageDocument) => void) {
			const { reader, page } = pageThere();
			page.imageSize = { width: 2000, height: 3000 };
			page.part = { rect: { x: 0, y: 0, w: 2000, h: 3000 }, turn: 0, side: 'left' } as never;
			reader.remote = null;
			vi.stubGlobal('requestAnimationFrame', (draw: (now: number) => void) =>
				setTimeout(() => draw(performance.now())),
			);
			again.leftOut.mockResolvedValueOnce({ share: 0, parts: [{ part, sheet }] });
			client.read.mockClear();
			client.read.mockImplementation(async (picture, _options, tell) => {
				if (picture === sheet) {
					await vi.waitFor(() => expect(textsOn(page)).toEqual(['Vän']));
					meanwhile?.(page);
				}
				const raw = '<x_0.3><y_0.1>Vän<x_1><y_1><class_Text>';
				tell!.onTokens?.({ raw } as never);
				const size = { width: 2000, height: 3000, readWidth: 2000, readHeight: 3000 };
				const words = [{ ...word, text: 'Vän' }];
				return { raw, finish: 'stop', page: size, words } as never;
			});
			await reader.readDocument('page', signal);
			return page;
		}

		it('is read by itself and stands on the page, with its words', async () => {
			again.withPart.mockReturnValueOnce(fuller);
			const page = await readWith();
			expect(client.read.mock.lastCall![0]).toBe(sheet);
			expect(again.withPart.mock.lastCall).toMatchObject([{}, part, {}, {}, { side: 'left' }]);
			expect(textsOn(page)).toEqual(['Besvarat', 'Vän']);
			expect(page.lines[0]!.words![0]).toMatchObject({ text: 'Besvarat', certainty: 0.8 });
			expect(page.lines.find(({ text }) => text === 'Vän')!.words).toBeUndefined();
			expect(page.reads![0]).toMatchObject({ status: 'done', gained: 1 });
		});

		it('changes nothing where it brings nothing, or a person has corrected the text meanwhile', async () => {
			const page = await readWith();
			expect([textsOn(page), page.reads![0]!.gained]).toEqual([['Vän'], undefined]);
			again.withPart.mockReturnValueOnce(fuller);
			const corrected = await readWith(({ lines }) => {
				Object.assign(lines[0]!, { text: 'Vännen', edited: true });
			});
			expect([textsOn(corrected), corrected.reads![0]!.gained]).toEqual([['Vännen'], undefined]);
		});
	});

	it('reads as small as is asked for, and on the processor no larger than it can', async () => {
		const sideFor = async (side?: number) => (await asked(side)).options?.maxSide;
		expect([await sideFor(), await sideFor(2000)]).toEqual([0, 2000]);
		client.loaded = { sessions: [{ graph: 'vision_encoder', backend: 'wasm' }] } as never;
		expect([await sideFor(), await sideFor(2000), await sideFor(700)]).toEqual([1152, 1152, 700]);
		// A graphics card on which a whole page takes half a minute.
		client.loaded = { sessions: [], speed: { estimate: 30 } } as never;
		expect([await sideFor(), await sideFor(2000)]).toEqual([1536, 2000]);
	});
});

it('does not begin with a page that was stopped while its picture was fetched', async () => {
	const { reader, read, changed, hasCome } = pageOnItsWay();
	const stop = new AbortController();
	const done = reader.readDocument('page', stop.signal);
	stop.abort();
	hasCome();
	await done;
	expect(read).not.toHaveBeenCalled();
	expect(changed).not.toHaveBeenCalled();
});

it('nor with one that is stopped as it is made ready for its reading', async () => {
	const { reader, read, changed, hasCome } = pageOnItsWay();
	const stop = new AbortController();
	changed.mockImplementationOnce(() => stop.abort());
	const done = reader.readDocument('page', stop.signal);
	hasCome();
	await done;
	expect(read).not.toHaveBeenCalled();
});

describe('the text of a page that is being read', () => {
	const written = (text: string) => splitBlocks(`<x_0.1><y_0.1>${text}`);
	const textOf = (page: ImageDocument) => page.lines.map(({ text }) => text).join('|');

	/** A page that is being read, and what the reader has to say of it. */
	async function whileRead() {
		const frames: ((now: number) => void)[] = [];
		vi.stubGlobal('requestAnimationFrame', (call: (now: number) => void) => frames.push(call));
		vi.stubGlobal('cancelAnimationFrame', () => (frames.length = 0));
		const { reader, page, read, hasCome } = pageOnItsWay();
		let say = (_blocks: Block[]) => {};
		let end = (_blocks: Block[]) => {};
		let fail = (_error: Error) => {};
		const began = new Promise<void>((resolve) => {
			read.mockImplementation((_image, { onWritten }) => {
				say = onWritten;
				resolve();
				return new Promise((answer, reject) => {
					end = (blocks) => answer({ blocks, finish: 'stop' });
					fail = reject;
				});
			});
		});
		const done = reader.readDocument('page', signal);
		hasCome();
		await began;
		const draw = (after: number) => {
			for (const call of frames.splice(0)) call(performance.now() + after);
		};
		return { page, done, draw, say, end, fail };
	}

	it('flows, and is whole when the reading ends', async () => {
		const { page, done, draw, say, end } = await whileRead();
		say(written('Kära Syster och Svåger'));
		expect(textOf(page)).toBe('');
		draw(50);
		expect('Kära Syster och Svåger').toMatch(new RegExp(`^${textOf(page)}`));
		expect(textOf(page).length).toBeGreaterThan(1);
		expect(textOf(page).length).toBeLessThan(20);
		end(written('Kära Syster och Svåger<x_0.9><y_0.2><class_Text>'));
		await done;
		expect(textOf(page)).toBe('Kära Syster och Svåger');
		expect(page.lines[0].complete).toBe(true);
		expect(page.reads![0].status).toBe('done');
	});

	it.each([
		['that is stopped', Object.assign(new Error('stopped'), { name: 'AbortError' }), 'stopped'],
		['that fails', new Error('broken'), 'error'],
	])('has all that had come of a reading %s', async (_, error, status) => {
		const { page, done, say, fail } = await whileRead();
		say(written('Kära Syster'));
		fail(error);
		await done;
		expect(textOf(page)).toBe('Kära Syster');
		expect(page.reads![0].status).toBe(status);
	});
});

it('loads a model while the browser asks the person whether it may keep things', async () => {
	vi.stubGlobal('location', new URL('http://app.example/'));
	const persist = vi.fn(() => new Promise(() => {}));
	vi.stubGlobal('navigator', { storage: { persist } });
	const { reader } = pageOnItsWay();
	await reader.load(PAGE_MODELS['page-reader']);
	expect(persist).toHaveBeenCalledOnce();
	expect(client.initialize).toHaveBeenCalledOnce();
	const { decodersBase, own } = client.initialize.mock.lastCall![0];
	expect(decodersBase).toBe('http://app.example/decoders/');
	expect(own).toBeUndefined();
	await reader.load(PAGE_MODELS['print-reader']);
	const ofPrint = client.initialize.mock.lastCall![0];
	expect(ofPrint.decodersBase).toBeUndefined();
	expect(ofPrint.own?.graphs).toBe('http://app.example/nemotron-parse/');
});

it('loads it where the browser refuses to be asked, or cannot be', async () => {
	vi.stubGlobal('location', new URL('http://app.example/'));
	for (const storage of [undefined, {}, { persist: () => Promise.reject(new Error('no')) }]) {
		vi.stubGlobal('navigator', { storage });
		await pageOnItsWay().reader.load(PAGE_MODELS['page-reader']);
	}
});
