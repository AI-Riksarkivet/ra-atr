import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImageDocument, Line, PageRead, Rect } from '#lib/types.ts';

const { engine, keptOf, reading, ask } = vi.hoisted(() => ({
	engine: {
		phase: 'ready',
		gives: 'blocks',
		model: null as object | null,
		kept: new Set<string>(),
		begun: new Set<string>(),
		computer: null as object | null,
		fit: null as object | null,
		answer: vi.fn((_: boolean) => {}),
		asked: null as object | null,
		askForRegions: vi.fn((_: boolean) => {}),
	},
	keptOf: vi.fn(async (_: string) => 'none'),
	reading: {
		readPage: vi.fn(),
		readPages: vi.fn(),
		readRegion: vi.fn(),
		readLine: vi.fn(),
		readSmaller: vi.fn(),
		unread: vi.fn((pages: readonly unknown[]) => [...pages]),
		readIn: vi.fn((_: readonly unknown[]) => 0),
	},
	ask: vi.fn(async (_: { title: string; body: string }) => true),
}));
vi.mock('#lib/engine/engine.svelte.ts', () => ({ engine }));
vi.mock('#lib/engine/engines.ts', () => ({ keptOf }));
vi.mock('#lib/engine/reading.svelte.ts', () => ({ reading }));
vi.mock('#lib/shell/question.svelte.ts', () => ({ ask }));

const {
	canBeTable,
	downloadFirst,
	canGiveRegions,
	mayBeTable,
	readBlock,
	readByRegions,
	readLine,
	readPage,
	readPages,
	readRegion,
	readSmaller,
	volumeLabel,
} = await import('./read.ts');

const model = {
	id: 'page-reader',
	name: { en: 'Page reader', sv: 'Sidläsare' },
	gives: 'blocks',
	megabytes: 1440,
	card: { loaded: 3, most: 6 },
	processor: { memory: 5, minutes: 2 },
};

/** A page with a block of these lines, one below another; `reader`: whose places nobody knows. */
function pageOf(lines: Partial<Line>[], reader = false): ImageDocument {
	const at = (y: number, h: number): Rect => ({ x: 0, y, w: 100, h });
	return {
		id: 'R1/1',
		groups: [{ id: 'g', lineIds: lines.map((_, i) => i), rect: at(0, 10 * lines.length), reader }],
		lines: lines.map((its, id) => ({ id, text: '', bbox: { ...at(10 * id, 10) }, ...its })),
	} as unknown as ImageDocument;
}
const corrected = { edited: true };
const checked = { checked: true };

beforeEach(() => {
	vi.clearAllMocks();
	Object.assign(engine, { phase: 'ready', gives: 'blocks', model: null });
	Object.assign(engine, { computer: null, fit: null });
	Object.assign(engine, { kept: new Set(), begun: new Set() });
	ask.mockResolvedValue(true);
	keptOf.mockResolvedValue('none');
});

describe('a page without places', () => {
	it('can have them from a model that nobody knows, whatever it is asked now', () => {
		for (const own of [undefined, { words: 'Läs.' }, { asRegions: true }] as const) {
			engine.asked = { words: 'Read', usual: { isKnown: false }, own };
			expect(canGiveRegions()).toBe(true);
		}
	});

	it('cannot have them from one that is known, which has a form of its own, nor from this computer', () => {
		engine.asked = { words: 'Read', usual: { isKnown: true }, own: undefined };
		expect(canGiveRegions()).toBe(false);
		// A page reader of the project, wherever it runs.
		engine.asked = null;
		expect(canGiveRegions()).toBe(false);
	});

	it('is read again by one that is asked for them from then on', async () => {
		const page = pageOf([{}]);
		await readByRegions(page);
		expect(engine.askForRegions).toHaveBeenCalledExactlyOnceWith(true);
		const [first] = engine.askForRegions.mock.invocationCallOrder;
		expect(reading.readPage).toHaveBeenCalledExactlyOnceWith(page, false);
		expect(first).toBeLessThan(reading.readPage.mock.invocationCallOrder[0]);
	});
});

describe('before a page is read', () => {
	it('nothing is asked where nothing is lost and nothing is downloaded', async () => {
		const page = pageOf([{}, {}]);
		await readPage(page, true);
		expect(ask).not.toHaveBeenCalled();
		expect(reading.readPage).toHaveBeenCalledExactlyOnceWith(page, true);
	});

	it('nothing is asked of the text that is there, which is kept as a version', async () => {
		const page = pageOf([corrected, {}, checked]);
		await readPage(page);
		expect(ask).not.toHaveBeenCalled();
		expect(reading.readPage).toHaveBeenCalledOnce();
	});

	it('is asked whether a model may be downloaded of which nothing is here', async () => {
		Object.assign(engine, { phase: 'off', model });
		ask.mockResolvedValue(false);
		await readPage(pageOf([]));
		const [{ title, body }] = ask.mock.calls[0];
		expect([title, body.includes('1.4 GB')]).toEqual([`Download ${model.name.en}?`, true]);
		expect(reading.readPage).not.toHaveBeenCalled();
	});

	it('nothing is asked where a server reads that is not connected yet', async () => {
		engine.phase = 'off';
		await readPage(pageOf([]));
		expect(ask).not.toHaveBeenCalled();
		expect(reading.readPage).toHaveBeenCalledOnce();
	});

	it('is asked about the new version of a model that is here, and told what it replaces', async () => {
		Object.assign(engine, { phase: 'off', model });
		keptOf.mockResolvedValue('former');
		ask.mockResolvedValue(false);
		await readPage(pageOf([]));
		const [{ title, body }] = ask.mock.calls[0];
		expect(title).toMatch(/^Download the new version of /);
		expect(body).toContain('1.4 GB');
		expect(body).toContain('takes the place of the one on this computer');
		expect(reading.readPage).not.toHaveBeenCalled();
	});

	describe('and told how the model will do here', () => {
		const withoutCard = { graphics: 'noWebGpu', memory: 32, isPhone: false };
		const bodyFor = async (computer: object, fit: object) => {
			Object.assign(engine, { phase: 'off', model, computer, fit });
			await readPage(pageOf([]));
			return ask.mock.lastCall?.[0].body ?? '';
		};

		it('which is not much to say where that is well', async () => {
			const graphics = { maker: 'NVIDIA', isBuiltIn: false };
			const body = await bodyFor({ ...withoutCard, graphics }, { on: 'card' });
			expect(body).not.toContain('\n');
			expect(body).not.toContain('Runs');
			expect(engine.answer).not.toHaveBeenCalled();
		});

		it('slowly, which is not asked about once more then', async () => {
			const body = await bodyFor(withoutCard, { on: 'processor' });
			expect(body).toContain(
				'\n\nRuns slowly here, on the processor. A page takes about 2 minutes on an ordinary laptop.',
			);
			expect(engine.answer).toHaveBeenCalledExactlyOnceWith(true);
			expect(reading.readPage).toHaveBeenCalledOnce();
		});

		it('or perhaps not at all', async () => {
			ask.mockResolvedValue(false);
			const fit = { on: 'processor', why: 'memory' };
			const body = await bodyFor({ ...withoutCard, memory: 8 }, fit);
			expect(body).toContain('May not run here: the computer has little memory (about 8 GB).');
			expect(engine.answer).not.toHaveBeenCalled();
			expect(reading.readPage).not.toHaveBeenCalled();
		});

		it('but not to download one that does not run here, which is told instead of its text', async () => {
			expect(await bodyFor(withoutCard, { on: null, why: 'noWebGpu' })).toBe('');
			expect(reading.readPage).toHaveBeenCalledOnce();
			expect(downloadFirst()).toBeNull();
		});
	});

	it.each(['some', 'all'])('is not asked about a model of which %s is here', async (kept) => {
		Object.assign(engine, { phase: 'off', model });
		keptOf.mockResolvedValue(kept);
		await readPage(pageOf([]));
		expect(ask).not.toHaveBeenCalled();
		expect(reading.readPage).toHaveBeenCalledOnce();
	});

	it('is asked about the model whatever of the page is read', async () => {
		Object.assign(engine, { phase: 'off', model });
		ask.mockResolvedValue(false);
		const page = pageOf([{}, {}]);
		const rect = { x: 0, y: 0, w: 100, h: 12 };
		await readSmaller(page, { rect } as PageRead);
		await readLine(page, page.lines[0]);
		await readRegion(page, rect);
		await readBlock(page, page.groups[0]);
		expect(await readPages([page])).toBe(false);
		expect(ask.mock.calls.map(([{ body }]) => body.includes('1.4 GB'))).toEqual(
			Array.from({ length: 5 }, () => true),
		);
		for (const read of Object.values(reading).slice(0, 5)) expect(read).not.toHaveBeenCalled();
	});

	it('is not asked about a model that is being loaded', async () => {
		Object.assign(engine, { phase: 'loading', model });
		await readPage(pageOf([]));
		expect(ask).not.toHaveBeenCalled();
	});
});

it('pages are asked about together, and it is told what the person said', async () => {
	const pages = [pageOf([corrected]), pageOf([{}, checked])];
	expect(await readPages(pages)).toBe(true);
	expect(ask.mock.calls[0][0].body).toMatch(/2 lines .*Each page keeps its former text/);
	expect(reading.readPages).toHaveBeenCalledExactlyOnceWith(pages, false);
	ask.mockResolvedValue(false);
	expect(await readPages(pages, true)).toBe(false);
	expect(reading.readPages).toHaveBeenCalledOnce();
	ask.mockResolvedValue(true);
	expect(await readPages(pages, true)).toBe(true);
	expect(reading.readPages).toHaveBeenLastCalledWith(pages, true);
});

describe('before a region is read', () => {
	const region = { x: 0, y: 0, w: 100, h: 12 };

	it('is asked about the lines in it alone', async () => {
		await readRegion(pageOf([{}, corrected, corrected]), region);
		expect(ask).not.toHaveBeenCalled();
		expect(reading.readRegion).toHaveBeenCalledOnce();
		ask.mockResolvedValue(false);
		await readRegion(pageOf([corrected, corrected, {}]), region);
		expect(ask.mock.calls[0][0].body).toContain('The line you corrected');
		expect(reading.readRegion).toHaveBeenCalledOnce();
	});

	it('is asked about its whole block where nobody knows which lines are in it', async () => {
		ask.mockResolvedValue(false);
		await readRegion(pageOf([{}, {}, {}], true), { ...region, y: 10 });
		expect(ask.mock.calls[0][0].title).toContain('3 lines');
		expect(reading.readRegion).not.toHaveBeenCalled();
	});
});

it('a region is offered to be read as a table where that would be new, and the engine can', () => {
	const [group] = pageOf([{}]).groups;
	expect(canBeTable(group)).toBe(true);
	expect(canBeTable({ ...group, blockClass: 'Text' })).toBe(true);
	expect(canBeTable({ ...group, blockClass: 'Table' })).toBe(false);
	expect(canBeTable({ ...group, rect: undefined })).toBe(false);
	engine.gives = 'lines';
	expect(canBeTable(group)).toBe(false);
});

describe('lines that stand in columns', () => {
	/** Four rows of two cells, each cell a line; the model looked at the middle of each. */
	const cells = Array.from({ length: 8 }, (_, i) => ({
		text: 'ord',
		words: [
			{
				text: 'ord',
				bbox: { x: 0, y: 0, w: 0, h: 0 },
				looked: { spot: [20, 5], at: Float32Array.of((i % 2) * 60, (i >> 1) * 20, 1) },
			},
		],
	})) as Partial<Line>[];
	const offered = (page: ImageDocument) => mayBeTable(page, page.groups[0]!);

	it('are offered to be read as a table, and running text is not', () => {
		expect(offered(pageOf(cells, true))).toBe(true);
		expect(offered(pageOf([{ text: 'ord' }, { text: 'ord' }], true))).toBe(false);
	});

	it('are not, once a person has worked on them or said what they are', () => {
		expect(offered(pageOf([{ ...cells[0], ...checked }, ...cells.slice(1)], true))).toBe(false);
		const page = pageOf(cells, true);
		page.groups[0]!.kindByHand = true;
		expect(offered(page)).toBe(false);
	});
});

it('what the person says of a region goes along to its reading', async () => {
	const page = pageOf([{}]);
	const region = { x: 0, y: 0, w: 100, h: 10 };
	await readRegion(page, region, true);
	expect(reading.readRegion).toHaveBeenCalledExactlyOnceWith(page, region, true);
});

it('a region that is there is read again in the frame that was drawn for it', async () => {
	const page = pageOf([{}, corrected]);
	const drawn = { x: 0, y: 0, w: 140, h: 25 };
	page.groups[0].readId = 'r';
	page.reads = [{ id: 'r', rect: drawn, whole: false, status: 'done', groupIds: ['g'] }];
	await readBlock(page, page.groups[0], true);
	expect(ask).toHaveBeenCalledOnce();
	expect(reading.readRegion).toHaveBeenCalledExactlyOnceWith(page, drawn, true);
});

it('a line that the person corrected is asked about before it is read again', async () => {
	const page = pageOf([{}, corrected]);
	await readLine(page, page.lines[0]);
	expect(ask).not.toHaveBeenCalled();
	expect(reading.readLine).toHaveBeenCalledExactlyOnceWith(page, page.lines[0]);
	ask.mockResolvedValue(false);
	await readLine(page, page.lines[1]);
	expect(ask.mock.calls[0][0].body).toContain('The line you corrected');
	expect(reading.readLine).toHaveBeenCalledOnce();
	Object.assign(engine, { phase: 'off', model });
	await readLine(page, page.lines[0]);
	expect(ask.mock.calls[1][0].title).toContain('Page reader');
	expect(reading.readLine).toHaveBeenCalledOnce();
});

it('what was too large is asked about like any reading, before it is read smaller', async () => {
	const page = pageOf([corrected, {}, {}]);
	page.lines.forEach(
		(line, i) => (line.words = [{ text: 'x', bbox: { x: 0, y: 10 * i, w: 9, h: 9 } }]),
	);
	const whole = { id: 'read-1', whole: true, rect: { x: 0, y: 0, w: 100, h: 30 } } as PageRead;
	const lower = { ...whole, whole: false, rect: { x: 0, y: 10, w: 100, h: 20 } };
	const upper = { ...lower, rect: { x: 0, y: 0, w: 100, h: 20 } };
	ask.mockResolvedValue(false);
	await readSmaller(page, lower);
	expect(reading.readSmaller).toHaveBeenCalledExactlyOnceWith(page, lower);
	// The text of the page is kept, that of a region is not.
	await readSmaller(page, whole);
	expect(ask).not.toHaveBeenCalled();
	expect(reading.readSmaller).toHaveBeenLastCalledWith(page, whole);
	await readSmaller(page, upper);
	expect(ask).toHaveBeenCalledOnce();
	expect(reading.readSmaller).toHaveBeenCalledTimes(2);
});

it('a button says how much is downloaded first, where it is all still to come', () => {
	expect(downloadFirst()).toBeNull();
	Object.assign(engine, { phase: 'off', model });
	expect(downloadFirst()).toBe('1.4 GB');
	engine.begun = new Set([model.id]);
	expect(downloadFirst()).toBeNull();
	Object.assign(engine, { begun: new Set(), kept: new Set([model.id]) });
	expect(downloadFirst()).toBeNull();
	Object.assign(engine, { phase: 'loading', kept: new Set() });
	expect(downloadFirst()).toBeNull();
});

it('a button says how much of the volume it has read', () => {
	const pages = [pageOf([]), pageOf([]), pageOf([])];
	expect(volumeLabel(pages)).toBe('Read all 3 pages');
	// The others are covers.
	reading.unread.mockReturnValue(pages.slice(1));
	expect(volumeLabel(pages)).toBe('Read 2 pages');
	reading.readIn.mockReturnValue(1);
	expect(volumeLabel(pages)).toBe('Read the 2 left');
});
