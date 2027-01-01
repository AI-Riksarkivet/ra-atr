import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '@ra-atr/document';
import type { Block } from '@ra-atr/reading';
import {
	applyBlocks,
	beginRead,
	clearFailedReads,
	finishRead,
	rereadPlan,
	type PlannedRead,
} from '#lib/reader-document.ts';
import { t } from '#lib/i18n.svelte.ts';
import type { Volume } from '#lib/library/library.svelte.ts';
import { hearNotes } from '#lib/log/note.fixtures.ts';
import { MEMORY_FULL, named } from '#lib/trouble.ts';
import type { ImageDocument, PageRead, Rect } from '#lib/types.ts';
import { failureOf } from './failure.ts';
import { foundNothing } from './page-status.ts';

const size = { width: 1000, height: 1000 };
const full = failureOf(named(MEMORY_FULL, 'WebGPU device error(3)'));

/** A page reader that writes what `answers` says of the page, one after another, or fails with it. */
const { engine, answers, scans, notePace, watchScreen, waits } = vi.hoisted(() => {
	const answers = new Map<string, unknown[]>();
	const engine = {
		phase: 'off',
		failure: null as object | null,
		gives: 'blocks',
		served: null as object | null,
		/** The model on this computer; null for a server. */
		model: null as { id: string } | null,
		fit: null as { on: string | null } | null,
		starts: 0,
		/** How often it can be started. */
		can: Infinity,
		/** Pages that it reads at once. */
		atOnce: 1,
		/** Its server has too much to do. */
		serverIsBusy: false,
		/** Counts up when it is let go of. */
		round: 0,
		/** Set: its server is away, and with this it is back, or given up. */
		away: null as PromiseWithResolvers<boolean> | null,
		async ready() {
			if (engine.phase === 'ready') return true;
			if (engine.away) {
				engine.phase = 'away';
				return engine.away.promise;
			}
			if (engine.starts === engine.can) {
				engine.fail({});
				return false;
			}
			engine.starts++;
			engine.phase = 'ready';
			return true;
		},
		unload: vi.fn(() => {
			engine.phase = 'off';
			engine.away?.resolve(false);
			engine.away = null;
		}),
		/** After a breakdown. */
		letGo() {
			engine.round++;
			engine.phase = 'off';
		},
		fail: vi.fn((failure: object) => {
			Object.assign(engine, { phase: 'failed', failure });
		}),
		id: '',
		facts: { engine: 'Swemotron-HTR', on: 'card' },
		recordName: 'model',
		lines: {
			error: null as Error | null,
			stopAll: vi.fn(),
			cancelRegion: vi.fn(),
			addImage() {},
			removeImage() {},
			run: vi.fn((_page: string) => {}),
			whenIdle: async () => {},
			transcribeLine: vi.fn(),
			transcribeRegion: vi.fn((..._: unknown[]) => 'region'),
			/** Set by the reading, which it tells what it has found and read. */
			onLayoutDetected: null as unknown as (page: string, regions: object[]) => void,
			onRegionDetected: null as unknown as (
				page: string,
				region: string,
				start: number,
				found: object[],
			) => number[],
			onLineComplete: null as unknown as (
				page: string,
				line: number,
				read: { text: string; confidence: number; words?: number[]; failed?: string },
			) => void,
		},
		blocks: {
			readDocument: async (_id: string, _stop: AbortSignal): Promise<void> => {},
			readRegion: async (
				_id: string,
				_rect: Rect,
				_stop: AbortSignal,
				_asTable?: boolean,
			): Promise<void> => {},
			readScaledDown: vi.fn(async (_id: string, _read: PlannedRead, _stop: AbortSignal) => {}),
			prepare: vi.fn(async (_id: string) => {}),
			underWay: (_id: string): object | undefined => undefined,
			client: { state: {} as { step?: string; since?: number; progress?: number | undefined } },
		},
	};
	const scans = {
		/** False: there was no picture to look at. */
		settle: vi.fn(async (_page: unknown, _tooLong: AbortSignal): Promise<void | false> => {}),
		/** The pages that nothing is written on, by their ids. */
		empty: new Set<string>(),
		leftOutAs: ({ id, finding }: { id: string; finding?: { kind: string } }) =>
			finding?.kind === 'card' ? 'cover' : scans.empty.has(id) ? 'empty' : null,
	};
	/** Before the archive is asked again: after how many tries each wait was, and what ends the last one. */
	const waits = { after: [] as number[], end: () => {} };
	const watchScreen = vi.fn((_on: string | null | undefined) => () => ({}));
	return { engine, answers, scans, notePace: vi.fn(), watchScreen, waits };
});
vi.mock('./engine.svelte.ts', () => ({ engine }));
vi.mock('./pace.ts', () => ({ notePace }));
vi.mock('./standstill.ts', () => ({ watchScreen }));
vi.mock('./pause.ts', () => ({
	waitAfter: (tries: number) => tries,
	pause: (tries: number, signal: AbortSignal) =>
		new Promise<void>((resolve) => {
			waits.after.push(tries);
			waits.end = resolve;
			signal.addEventListener('abort', () => resolve());
		}),
}));
vi.mock('#lib/scans/scans.svelte.ts', () => ({
	scans: {
		leftOutAs: scans.leftOutAs,
		settle: async (page: unknown, tooLong: AbortSignal) =>
			(await scans.settle(page, tooLong)) !== false,
	},
}));

const { edits } = await import('#lib/library/edits.svelte.ts');
const { library } = await import('#lib/library/library.svelte.ts');
const { EndpointError } = await import('@ra-atr/reading');
const { reading } = await import('./reading.svelte.ts');

/** A block over all of what was read, but for its text. */
const BLOCK: Omit<Block, 'lines'> = { cls: 'Text', box: [0, 0, 1, 1], isOpen: false };

function answerFor(id: string, { rect, whole, replaces }: PlannedRead): void {
	const page = library.page(id)!;
	const answer = answers.get(id)?.shift();
	const read = beginRead(page, rect, whole, replaces, { model: 'model' });
	const text = typeof answer === 'string' ? answer : 'half of';
	const lines = text.split('\n').filter(Boolean);
	applyBlocks(page, read.id, [{ ...BLOCK, lines }]);
	const failure = typeof answer === 'string' ? undefined : (answer as typeof full);
	finishRead(page, read.id, { status: failure ? 'error' : 'done', failure });
}
engine.blocks.readDocument = async (id) => {
	const page = library.page(id)!;
	const plan = rereadPlan(page, size);
	clearFailedReads(page);
	for (const planned of plan) answerFor(id, planned);
};
engine.blocks.readRegion = async (id, rect) => answerFor(id, { rect, whole: false, replaces: [] });

let pages: ImageDocument[];
const halves = partsOf({ as: 'pages', turn: 0, at: 0.5 }, size);
const card = { kind: 'card', opening: 0, fold: 0.5, turns: [0] } as const;
const textOf = ({ lines }: ImageDocument) => lines.map(({ text }) => text).join(' ');
/** Have the lines know where their words are, one line under the other. */
function placeWords({ lines }: ImageDocument): void {
	for (const [i, line] of lines.entries())
		line.words = [{ text: line.text, bbox: { x: 100, y: 100 + 100 * i, w: 300, h: 60 } }];
}
const read = async (which: ImageDocument[]) => {
	reading.readPages(which);
	await vi.waitUntil(() => !reading.busy);
};

beforeEach(() => {
	library.remove('R1');
	answers.clear();
	Object.assign(engine, { phase: 'off', failure: null, starts: 0, can: Infinity, away: null });
	vi.restoreAllMocks();
	vi.clearAllMocks();
	vi.spyOn(library, 'picture').mockResolvedValue(new Blob());
	scans.settle.mockReset();
	pages = library.addArchive({
		id: 'R1',
		title: 'Volume',
		pages: [1, 2, 3, 4].map((number) => ({ number, size })),
	}).pages;
});

describe('an engine that breaks down over a page', () => {
	it('is started anew, and reads the page the second time', async () => {
		answers.set(pages[0].id, [full, 'the whole page']);
		answers.set(pages[1].id, ['the next']);
		await read(pages.slice(0, 2));
		expect(engine.starts).toBe(2);
		// That would give up a server, too, that the person is just connecting.
		expect(engine.unload).not.toHaveBeenCalled();
		expect(textOf(pages[0])).toBe('the whole page');
		expect(pages[0].reads).toMatchObject([{ status: 'done' }]);
		expect(reading.statusOf(pages[0])).toBe('read');
		expect(textOf(pages[1])).toBe('the next');
	});

	it('twice leaves the page, and the next one gets an engine that is started anew', async () => {
		answers.set(pages[0].id, [full, full]);
		answers.set(pages[1].id, ['the next']);
		await read(pages.slice(0, 2));
		expect(pages[0].reads).toMatchObject([{ status: 'error', failure: full }]);
		expect(textOf(pages[1])).toBe('the next');
		expect(engine.fail).not.toHaveBeenCalled();
	});

	it('gives up what waits when the next page breaks it too', async () => {
		for (const { id } of pages) answers.set(id, [full, full]);
		await read(pages);
		expect(engine.fail).toHaveBeenCalledExactlyOnceWith(full);
		expect(pages.map((page) => page.reads?.length ?? 0)).toEqual([1, 1, 0, 0]);
		expect(reading.busy).toBe(false);
		// Nor is it started for what is not read any more.
		expect([engine.starts, engine.phase]).toEqual([4, 'failed']);
	});

	it('goes on when a page between two of these is read', async () => {
		for (const [i, { id }] of pages.entries()) answers.set(id, i % 2 ? [id] : [full, full]);
		await read(pages);
		expect(engine.fail).not.toHaveBeenCalled();
		expect(textOf(pages[3])).toBe('R1/4');
	});

	it('says why it cannot be started again, though it broke down twice before', async () => {
		engine.can = 3;
		for (const { id } of pages) answers.set(id, [full, full]);
		await read(pages);
		expect(engine.fail).toHaveBeenCalledExactlyOnceWith({});
	});

	it('is not started again for a page that the person has stopped', async () => {
		const { readDocument } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (id, stop) => {
			reading.stop();
			await readDocument(id, stop);
		});
		answers.set(pages[0].id, [full]);
		await read(pages);
		expect(engine.starts).toBe(1);
	});

	it('may do so over a page whose volume another window has removed', async () => {
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async () => {
			library.remove('R1');
			throw named(MEMORY_FULL, 'WebGPU device error(3)');
		});
		await read(pages.slice(0, 1));
		expect(engine.blocks.readDocument).toHaveBeenCalledTimes(2);
		expect(reading.done).toEqual([]);
	});

	it('and cannot be started again gives up what waits', async () => {
		engine.can = 1;
		answers.set(pages[0].id, [full]);
		await read(pages);
		expect(engine.phase).toBe('failed');
		expect(textOf(pages[0])).toBe('half of');
		expect(pages[1].reads).toBeUndefined();
	});

	it('goes on with what was left when it is tried again', async () => {
		engine.can = 1;
		answers.set(pages[0].id, ['first']);
		answers.set(pages[1].id, [full, 'second']);
		answers.set(pages[2].id, ['third']);
		await read(pages.slice(0, 3));
		expect(engine.phase).toBe('failed');
		engine.can = Infinity;
		expect(reading.goOn()).toBe(true);
		await vi.waitUntil(() => !reading.busy);
		expect(pages.map(textOf)).toEqual(['first', 'second', 'third', '']);
		expect(reading.goOn()).toBe(false);
	});

	it('goes on with every page that it broke down over in a row', async () => {
		answers.set(pages[0].id, [full, full, 'first']);
		answers.set(pages[1].id, [full, full, 'second']);
		answers.set(pages[2].id, ['third']);
		await read(pages.slice(0, 3));
		reading.goOn();
		await vi.waitUntil(() => !reading.busy);
		expect(pages.map(textOf)).toEqual(['first', 'second', 'third', '']);
	});

	it('goes on with nothing that a former failure left undone', async () => {
		engine.can = 0;
		await read(pages);
		engine.fail({});
		expect(reading.goOn()).toBe(false);
	});

	it('goes on with what was asked for last, where it could not be started for that', async () => {
		engine.can = 0;
		await read(pages);
		await read(pages.slice(2));
		expect(pages.map((page) => reading.statusOf(page))).toEqual(Array(4).fill('unread'));
		engine.can = Infinity;
		for (const { id } of pages) answers.set(id, [id]);
		expect(reading.goOn()).toBe(true);
		await vi.waitUntil(() => !reading.busy);
		expect(pages.map(textOf)).toEqual(['', '', 'R1/3', 'R1/4']);
	});

	it('goes on with nothing where the person does not want the engine that they have', async () => {
		vi.spyOn(engine, 'ready').mockResolvedValue(false);
		await read(pages);
		expect(reading.goOn()).toBe(false);
	});

	it('takes no text that was there', async () => {
		answers.set(pages[0].id, ['first', full, full]);
		await read(pages.slice(0, 1));
		await read(pages.slice(0, 1));
		expect(textOf(pages[0])).toBe('first');
		expect(reading.setbackOf(pages[0])).toMatchObject({ why: 'failed', failure: full });
	});
});

describe('what is still to be read', () => {
	const owed = () => reading.owed.map(({ page, picked }) => [page.id, picked]);

	it('is each whole page that is read or waits, and nothing once they are done', async () => {
		const { promise, resolve } = Promise.withResolvers<boolean>();
		vi.spyOn(engine, 'ready').mockReturnValueOnce(promise as never);
		reading.readPages(pages.slice(0, 2));
		reading.readPages(pages.slice(2, 3), true);
		reading.readRegion(pages[3], { x: 0, y: 0, w: 100, h: 100 });
		expect(owed()).toEqual([
			['R1/1', false],
			['R1/2', false],
			['R1/3', true],
		]);
		resolve(true);
		await vi.waitUntil(() => !reading.busy);
		expect(owed()).toEqual([]);
	});

	it('is nothing where the person has stopped it', () => {
		reading.readPages(pages);
		expect(owed()).toHaveLength(4);
		reading.stop();
		expect(owed()).toEqual([]);
	});

	it('is what a failure of the engine left undone', async () => {
		engine.can = 0;
		await read(pages.slice(0, 2));
		expect(owed()).toEqual([
			['R1/1', false],
			['R1/2', false],
		]);
	});
});

describe('what is noted of a reading', () => {
	const facts = { engine: 'Swemotron-HTR', on: 'card' };

	it('is what was read and how long that took, and nothing of what stands there', async () => {
		const notes = hearNotes();
		answers.set(pages[0].id, ['one\ntwo', 'three']);
		answers.set(pages[1].id, ['']);
		await read(pages.slice(0, 2));
		reading.readRegion(pages[0], { x: 0, y: 0, w: 100, h: 100 });
		await vi.waitUntil(() => !reading.busy);
		const more = { level: 'info', name: 'page.read', took: expect.any(Number) };
		expect(notes).toMatchObject([
			{
				...more,
				what: 'A page was read',
				facts: { ...facts, of: 'page', outcome: 'read', lines: 2 },
			},
			{
				...more,
				what: 'A page was read, and has no text',
				facts: { ...facts, of: 'page', outcome: 'nothing', lines: 0 },
			},
			{
				...more,
				what: 'A region was read',
				facts: { ...facts, of: 'region', outcome: 'read', lines: 1 },
			},
		]);
		expect(JSON.stringify(notes)).not.toMatch(/one|two|three|R1/);
	});

	it('is how long the screen stood still, where a model on this computer read', async () => {
		const notes = hearNotes();
		watchScreen.mockImplementation((on) => () => (on ? { stillSeconds: 2.1 } : {}));
		for (const { id } of pages) answers.set(id, ['one']);
		Object.assign(engine, { model: { id: 'page-reader' }, fit: { on: 'builtIn' } });
		await read([pages[0]]);
		// A server's card is another one than that which draws the screen.
		engine.model = null;
		await read([pages[1]]);
		engine.fit = null;
		watchScreen.mockReset();
		expect(notes).toMatchObject([{ facts: { ...facts, stillSeconds: 2.1 } }, { facts }]);
		expect(notes[1].facts).not.toHaveProperty('stillSeconds');
	});

	it('is each time that it failed, with why', async () => {
		const notes = hearNotes();
		answers.set(pages[0].id, [full, 'the whole page']);
		await read(pages.slice(0, 1));
		vi.spyOn(engine.blocks, 'readDocument').mockRejectedValueOnce(new TypeError('x is undefined'));
		await read(pages.slice(1, 2));
		expect(notes).toMatchObject([
			{
				level: 'warning',
				what: 'A page could not be read',
				facts: { outcome: 'failed' },
				fault: { message: 'WebGPU device error(3)' },
			},
			{ level: 'info', facts: { outcome: 'read' } },
			// What the program itself did wrong has its place in it.
			{ level: 'warning', fault: { type: 'TypeError', stack: expect.any(String) } },
		]);
		expect(notes[1]).not.toHaveProperty('fault');
	});

	it('is what is wrong with what reads, where that is known', async () => {
		const notes = hearNotes();
		vi.spyOn(engine.blocks, 'readDocument').mockRejectedValue(new EndpointError('busy', '503'));
		await read(pages.slice(0, 1));
		expect(notes[0]).toMatchObject({
			facts: { outcome: 'failed', trouble: 'busy' },
			fault: { type: 'EndpointError', message: '503' },
		});
	});

	it('is that it broke off, or was given up', async () => {
		const notes = hearNotes();
		const write = (id: string, status: 'incomplete' | 'stopped') => {
			const page = library.page(id)!;
			const { id: made } = beginRead(page, { x: 0, y: 0, w: 1000, h: 1000 }, true);
			applyBlocks(page, made, [{ ...BLOCK, lines: ['one'] }]);
			finishRead(page, made, { status });
		};
		vi.spyOn(engine.blocks, 'readDocument')
			.mockImplementationOnce(async (id) => write(id, 'incomplete'))
			.mockImplementationOnce(async (id) => {
				write(id, 'stopped');
				reading.stop();
			});
		await read(pages.slice(0, 1));
		await read(pages.slice(1, 2));
		// It is a new one that breaks off, and not the one that did before.
		await library.keepNow();
		answers.set(pages[0].id, ['two']);
		reading.readRegion(pages[0], { x: 0, y: 900, w: 100, h: 100 });
		await vi.waitUntil(() => !reading.busy);
		expect(notes.map(({ level, facts }) => [level, facts?.of, facts?.outcome])).toEqual([
			['warning', 'page', 'incomplete'],
			['info', 'page', 'stopped'],
			['info', 'region', 'read'],
		]);
	});

	it('is no error of one that was stopped, nor is it one of the page', async () => {
		const notes = hearNotes();
		vi.spyOn(engine.blocks, 'readDocument').mockImplementationOnce(async () => {
			reading.stop();
			throw new DOMException('signal is aborted without reason', 'AbortError');
		});
		await read(pages.slice(0, 1));
		expect(notes).toMatchObject([{ level: 'info', facts: { outcome: 'stopped' } }]);
		expect(notes[0]).not.toHaveProperty('fault');
		expect(pages[0].failure).toBeUndefined();
	});

	it('is an error where something else has ended it', async () => {
		const notes = hearNotes();
		vi.spyOn(engine.blocks, 'readDocument').mockRejectedValueOnce(
			new DOMException('The connection was closed', 'AbortError'),
		);
		await read(pages.slice(0, 1));
		expect(notes).toMatchObject([{ level: 'warning', fault: { type: 'AbortError' } }]);
		expect(pages[0].failure).toBeDefined();
	});
});

describe('what a page said before it was read again', () => {
	const former = async (page: ImageDocument) => {
		const version = reading.formerOf(page);
		return version && textOf((await library.versionText(page, version)) as ImageDocument);
	};

	it('is told of until its next reading, where it is kept', async () => {
		const [page] = pages;
		answers.set(page.id, ['one', 'two', 'two', 'three', 'three']);
		await read([page]);
		// It has said nothing before.
		expect(await former(page)).toBeUndefined();
		await read([page]);
		expect(await former(page)).toBe('one');
		// The model says the same again.
		await read([page]);
		expect(await former(page)).toBeUndefined();
		expect(library.versionsOf(page)).toHaveLength(1);
		await read([page]);
		expect(await former(page)).toBe('two');
		// Of a region there is no version: that is a change of the text that is there.
		reading.readRegion(page, { x: 0, y: 0, w: 1000, h: 1000 });
		await vi.waitUntil(() => !reading.busy);
		expect(await former(page)).toBeUndefined();
	});

	it('is there still, and told of as nothing else, when the reading comes to nothing', async () => {
		const [page] = pages;
		answers.set(page.id, ['one', '']);
		await read([page]);
		await read([page]);
		expect([textOf(page), await former(page)]).toEqual(['one', undefined]);
		expect(library.versionsOf(page)).toEqual([]);
	});

	it('is there still when the page reader only guesses, and an empty page has no text', async () => {
		const [page, empty] = pages;
		const { readDocument } = engine.blocks;
		answers.set(page.id, ['one']);
		await read([page]);
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (...asked) => {
			await readDocument(...asked);
			for (const line of library.page(asked[0])!.lines) line.confidence = 0.1;
		});
		for (const { id } of [page, empty]) answers.set(id, ['1500000']);
		await read([page, empty]);
		expect([page, empty].map(textOf)).toEqual(['one', '']);
		expect([page, empty].map(foundNothing)).toEqual([false, true]);
		expect([page, empty].map((each) => reading.guessesIn(each))).toEqual([0, 1]);
	});

	it('loses only what was guessed on a form that is not filled in', async () => {
		const [page] = pages;
		const { readDocument } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (...asked) => {
			await readDocument(...asked);
			for (const line of page.lines) line.confidence = line.text === 'Namn' ? 0.7 : 0.01;
		});
		answers.set(page.id, ['Namn\nEn\nEn']);
		await read([page]);
		expect([textOf(page), reading.guessesIn(page)]).toEqual(['Namn', 2]);
		expect(page.groups.every(({ lineIds }) => lineIds.length > 0)).toBe(true);
	});

	it('is left out as a guess in no line that a person has corrected meanwhile', async () => {
		const [page] = pages;
		const { readDocument } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (...asked) => {
			await readDocument(...asked);
			for (const line of page.lines) line.confidence = 0.01;
			page.lines[0].edited = true;
		});
		answers.set(page.id, ['Anna\nEn']);
		await read([page]);
		expect(textOf(page)).toBe('Anna');
	});

	it('is left out as a guess in no frame that a person has drawn, also when the page is read again', async () => {
		const [page] = pages;
		answers.set(page.id, ['Anna', 'Olof', 'Karin', 'Olof']);
		for (const y of [0, 500]) {
			reading.readRegion(page, { x: 0, y, w: 400, h: 100 });
			await vi.waitUntil(() => !reading.busy);
		}
		const { readDocument } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (...asked) => {
			await readDocument(...asked);
			for (const line of page.lines) line.confidence = 0.1;
		});
		await read([page]);
		expect([textOf(page), reading.guessesIn(page)]).toEqual(['Karin Olof', 0]);
	});

	it('is what the volume has until the new text is whole, and half of a first one is nothing', async () => {
		const [page] = pages;
		answers.set(page.id, ['one', 'two', 'a region']);
		/** What the volume has of the page while it is read: what is new stands on it, and more may come. */
		const midway = async (ask: () => void) => {
			const rest = Promise.withResolvers<void>();
			const { readDocument, readRegion } = engine.blocks;
			vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (...asked) => {
				await readDocument(...asked);
				await rest.promise;
			});
			vi.spyOn(engine.blocks, 'readRegion').mockImplementation(async (...asked) => {
				await readRegion(...asked);
				await rest.promise;
			});
			const before = textOf(page);
			ask();
			try {
				await vi.waitUntil(() => textOf(page) !== before);
				const finished = library.finished(page);
				return [finished && textOf(finished), reading.tallyOf([page])];
			} finally {
				rest.resolve();
				await vi.waitUntil(() => !reading.busy);
				Object.assign(engine.blocks, { readDocument, readRegion });
			}
		};
		const nothing = { read: 0, partly: 0, isAll: false };
		const all = { read: 1, partly: 0, isAll: true };
		expect(await midway(() => reading.readPages([page]))).toEqual([null, nothing]);
		expect(await midway(() => reading.readPages([page]))).toEqual(['one', all]);
		const corner = { x: 0, y: 0, w: 10, h: 10 };
		expect(await midway(() => reading.readRegion(page, corner))).toEqual(['two', all]);
		expect(library.finished(page)).toBe(page);
	});
});

describe('a region of a page that was read', () => {
	let page: ImageDocument;
	/** Round the third of five lines. */
	const region = { x: 0, y: 320, w: 1000, h: 100 };
	const inOrder = () =>
		page.groups.map(({ lineIds }) =>
			lineIds.map((id) => page.lines.find((line) => line.id === id)!.text).join(' '),
		);
	const readRegion = async () => {
		reading.readRegion(page, region);
		await vi.waitUntil(() => !reading.busy);
	};
	beforeEach(async () => {
		[page] = pages;
		answers.set(page.id, ['one\ntwo\nthree\nfour\nfive']);
		await read([page]);
		placeWords(page);
	});

	it('stands in place of the lines in it, and can be taken back', async () => {
		answers.set(page.id, ['3']);
		await readRegion();
		expect(inOrder()).toEqual(['one two 3 four five']);
		edits.undo(page);
		expect(inOrder()).toEqual(['one two three four five']);
	});

	it('is read again on a page with nothing else on it, until the whole page is asked for', async () => {
		edits.remove(page, page.groups[0]);
		answers.set(page.id, ['3', '3 again', 'all of it']);
		await readRegion();
		await read([page]);
		expect(inOrder()).toEqual(['3 again']);
		expect(page.reads).toMatchObject([{ whole: false }]);
		reading.readPage(page, true);
		await vi.waitUntil(() => !reading.busy);
		expect(inOrder()).toEqual(['all of it']);
		expect(page.reads).toMatchObject([{ whole: true }]);
	});

	it('goes before the pages that wait, after the regions that were drawn before it', async () => {
		const seen: unknown[] = [];
		const { readDocument, readRegion } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation((id, stop) => {
			if (seen.push(id) === 1)
				for (const y of [320, 520]) reading.readRegion(page, { ...region, y });
			return readDocument(id, stop);
		});
		vi.spyOn(engine.blocks, 'readRegion').mockImplementation((id, rect, stop) => {
			seen.push(rect.y);
			return readRegion(id, rect, stop);
		});
		for (const { id } of pages) answers.set(id, ['3', '5']);
		await read(pages.slice(1, 3));
		expect(seen).toEqual(['R1/2', 320, 520, 'R1/3']);
	});

	it('leaves the text as it was when it cannot be read, and is what is tried again', async () => {
		answers.set(page.id, [full, full]);
		await readRegion();
		expect(inOrder()).toEqual(['one two three four five']);
		expect(reading.setbackOf(page)).toMatchObject({ why: 'failed' });
		expect(reading.lastRegion(page)).toEqual({ rect: region });
		answers.set(page.id, ['all of it']);
		await read([page]);
		expect(reading.lastRegion(page)).toBeUndefined();
	});

	it('is read as a table when the person says so, or when it was one', async () => {
		const asked = vi.spyOn(engine.blocks, 'readRegion');
		const readAgain = async (asTable?: boolean) => {
			reading.readRegion(page, { ...page.groups[0].rect! }, asTable);
			await vi.waitUntil(() => !reading.busy);
			return asked.mock.lastCall![3];
		};
		answers.set(page.id, ['as text', 'as a table', 'still one', full, 'once more']);
		expect(await readAgain()).toBe(false);
		expect(await readAgain(true)).toBe(true);
		expect(reading.lastRegion(page)?.asTable).toBe(true);
		page.groups[0].blockClass = 'Table';
		expect(await readAgain()).toBe(true);
		// The second try after the engine broke down is of the same region.
		page.groups[0].blockClass = 'Table';
		expect(await readAgain()).toBe(true);
		expect(textOf(page)).toBe('once more');
		// Another box is another region, though the table is all that is in it.
		page.groups[0].blockClass = 'Table';
		reading.readRegion(page, region);
		await vi.waitUntil(() => !reading.busy);
		expect(asked.mock.lastCall![3]).toBe(false);
	});

	it('tells how many words of the lines are missing in the table that was made of them', async () => {
		const plain = engine.blocks.readRegion;
		const asked = vi.spyOn(engine.blocks, 'readRegion');
		const readAs = async (kind: string, asTable: boolean) => {
			asked.mockImplementation(async (...wish) => {
				await plain(...wish);
				page.groups.at(-1)!.blockClass = kind;
			});
			reading.readRegion(page, { ...page.groups[0].rect! }, asTable);
			await vi.waitUntil(() => !reading.busy);
			return reading.lostIn(page);
		};
		const lines = 'Israel Dahlbo wäl';
		answers.set(page.id, [lines, 'Israel\twäl', lines, 'Israel']);
		expect(await readAs('Text', false)).toBeUndefined();
		expect(await readAs('Table', true)).toEqual({ lost: 1, of: 3 });
		// The next reading is no table, though it was asked for as one.
		expect(await readAs('Text', false)).toBeUndefined();
		expect(await readAs('Text', true)).toBeUndefined();
	});

	it('is nothing that the page knows of when its volume is opened again', async () => {
		answers.set(page.id, [full, full]);
		await readRegion();
		library.remove('R1');
		[page] = library.addArchive({ id: 'R1', title: 'Volume', pages: [{ number: 1, size }] }).pages;
		expect(reading.setbackOf(page)).toBeUndefined();
		expect(reading.lastRegion(page)).toBeUndefined();
	});
});

describe('a line in another box', () => {
	let page: ImageDocument;
	const box = { x: 0, y: 320, w: 1000, h: 90 };
	const outline = [
		{ x: 0, y: 320 },
		{ x: 1000, y: 410 },
	];
	const readLine = async () => {
		reading.readLine(page, page.lines[2]);
		await vi.waitUntil(() => !reading.busy);
	};
	const pipeline = engine.lines;
	beforeEach(async () => {
		[page] = pages;
		answers.set(page.id, ['one\ntwo\nthree\nfour\nfive']);
		await read([page]);
		vi.spyOn(library, 'picture').mockResolvedValue(new Blob());
		placeWords(page);
		const bbox = { ...box, confidence: 1, polygon: outline };
		Object.assign(page.lines[2], { bbox, reshaped: true, edited: true });
		engine.gives = 'lines';
		return () => void Object.assign(engine, { gives: 'blocks', served: null });
	});

	it('is read by itself, and stays the line that it is', async () => {
		const notes = hearNotes();
		const ids = page.lines.map(({ id }) => id);
		pipeline.transcribeLine.mockImplementation((id: string, line: number) => {
			expect(page.lines[2]).toMatchObject({ text: '', complete: false, reshaped: undefined });
			pipeline.onLineComplete(id, line, { text: '3', confidence: 0.9 });
		});
		await readLine();
		const [, , line] = page.lines;
		expect(pipeline.transcribeLine).toHaveBeenCalledWith(page.id, line.id, {
			...box,
			confidence: 1,
			polygon: outline,
		});
		expect(textOf(page)).toBe('one two 3 four five');
		expect(page.lines.map(({ id }) => id)).toEqual(ids);
		expect(line).toMatchObject({ complete: true, edited: undefined, reshaped: undefined });
		expect(notes).toMatchObject([{ what: 'A line was read', facts: { of: 'line', lines: 1 } }]);
		edits.undo(page);
		expect(textOf(page)).toBe('one two three four five');
		expect(page.lines[2].reshaped).toBe(true);
	});

	it('has its text still where nothing can be read in it, and is what is tried again', async () => {
		pipeline.transcribeLine.mockImplementation((id: string, line: number) =>
			pipeline.onLineComplete(id, line, { text: '', confidence: 0 }),
		);
		await readLine();
		expect(textOf(page)).toBe('one two three four five');
		expect(reading.setbackOf(page)).toMatchObject({ why: 'nothing' });
		expect(reading.lastRegion(page)?.line).toBe(page.lines[2]);
	});

	it('is a region for an engine that reads no single lines', async () => {
		engine.gives = 'blocks';
		answers.set(page.id, ['3']);
		await readLine();
		expect(pipeline.transcribeLine).not.toHaveBeenCalled();
		expect(textOf(page).split(' ').toSorted()).toEqual(['3', 'five', 'four', 'one', 'two']);
	});

	it('is one for a server too that finds its lines by itself', async () => {
		const lines = [{ bbox: { ...box, confidence: 1 }, text: '3', confidence: 1 }];
		let pending: Rect[] = [];
		const answer = vi.fn(async () => {
			pending = reading.pendingOn(page);
			return [{ rect: box, lines }];
		});
		engine.served = { takesBox: true, read: answer };
		await readLine();
		expect(pending).toEqual([box]);
		expect(answer).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ box }));
		expect(pipeline.transcribeLine).not.toHaveBeenCalled();
		expect(textOf(page).split(' ').toSorted()).toEqual(['3', 'five', 'four', 'one', 'two']);
	});
});

it('a page that cannot be read is no fault of the engine’s', async () => {
	const failure = { detail: 'no such picture' };
	answers.set(pages[0].id, [failure]);
	answers.set(pages[1].id, ['the next']);
	await read(pages.slice(0, 2));
	expect(engine.starts).toBe(1);
	expect(pages[0].reads).toMatchObject([{ status: 'error', failure }]);
	expect(textOf(pages[1])).toBe('the next');
});

describe('a scan that is looked at before it is read', () => {
	/** Cut the second page's scan in two, as it is when it shows an opening. */
	const cutTheSecond = async (page: unknown) => {
		if (page === pages[1]) edits.arrange(pages[1], halves, false);
	};

	it('has its right page read after its left one, before the pages that follow', async () => {
		scans.settle.mockImplementation(cutTheSecond);
		const order: string[] = [];
		const { readDocument } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation((id, stop) => {
			order.push(id);
			return readDocument(id, stop);
		});
		for (const { id } of pages) answers.set(id, [id]);
		answers.set('R1/2-right', ['the right page']);
		await read(pages);
		expect(order).toEqual(['R1/1', 'R1/2', 'R1/2-right', 'R1/3', 'R1/4']);
	});

	it('is not waited for any longer once the reading is stopped', async () => {
		scans.settle.mockImplementation(
			(_, tooLong) => new Promise((done) => tooLong.addEventListener('abort', () => done())),
		);
		const readDocument = vi.spyOn(engine.blocks, 'readDocument');
		reading.readPages(pages);
		await vi.waitUntil(() => scans.settle.mock.calls.length > 0);
		expect(reading.stepOf(pages[0])).toBe('Looking at the scan');
		reading.stop();
		await vi.waitUntil(() => !reading.busy);
		expect(readDocument).not.toHaveBeenCalled();
		expect(reading.stopped).toBe(true);
		expect(reading.done).toEqual([]);
	});

	it('is read with what the person has chosen meanwhile, once that is loaded', async () => {
		scans.settle.mockImplementationOnce(async () => engine.unload());
		answers.set(pages[0].id, ['by the other one']);
		await read([pages[0]]);
		expect(engine.starts).toBe(2);
		expect(textOf(pages[0])).toBe('by the other one');
	});

	it('is not read when its volume is closed while that is loaded', async () => {
		const other = library.addArchive({ id: 'R2', title: '', pages: [{ number: 1, size }] });
		const asked = Promise.withResolvers<void>();
		const loaded = Promise.withResolvers<boolean>();
		scans.settle.mockImplementationOnce(async () => {
			vi.spyOn(engine, 'ready').mockImplementationOnce(() => {
				asked.resolve();
				return loaded.promise;
			});
		});
		const readDocument = vi.spyOn(engine.blocks, 'readDocument');
		reading.readPages([pages[0], ...other.pages]);
		await asked.promise;
		reading.leave(library.volume('R1')!);
		loaded.resolve(true);
		await vi.waitUntil(() => !reading.busy);
		expect(readDocument.mock.calls.map(([id]) => id)).toEqual(['R2/1']);
		library.remove('R2');
	});

	it('is not read when the reading is stopped as it is cut', async () => {
		scans.settle.mockImplementation(async () => {
			edits.arrange(pages[0], halves, false);
			reading.stop();
		});
		const readDocument = vi.spyOn(engine.blocks, 'readDocument');
		await read(pages.slice(0, 1));
		expect(readDocument).not.toHaveBeenCalled();
		expect(reading.statusOf(library.page('R1/1-right')!)).toBe('unread');
	});

	it('is looked at for its pages, not for one of them, a region, or a second try', async () => {
		scans.settle.mockImplementation(cutTheSecond);
		for (const id of ['R1/2', 'R1/2-right']) answers.set(id, ['once', 'twice', 'a region']);
		await read([pages[1]]);
		expect(scans.settle).toHaveBeenCalledOnce();
		const [left, right] = library.pagesBeside(pages[1]);
		await read([left, right]);
		reading.readRegion(pages[0], { x: 0, y: 0, w: 100, h: 100 });
		reading.readSmaller(library.page('R1/4')!, {
			rect: { x: 0, y: 0, w: 1000, h: 1000 },
			whole: true,
		} as PageRead);
		await vi.waitUntil(() => !reading.busy);
		expect([left, right].map(textOf)).toEqual(['twice', 'twice']);
		expect(scans.settle).toHaveBeenCalledOnce();
	});

	describe('and was cut by hand since it was asked for', () => {
		/** Have the third one cut while the first is read, and see what is read then. */
		async function readAnd(during: (right: ImageDocument) => void) {
			const order: string[] = [];
			const { readDocument } = engine.blocks;
			vi.spyOn(engine.blocks, 'readDocument').mockImplementation((id, stop) => {
				if (order.push(id) === 1) {
					edits.arrange(pages[2], halves);
					during(library.page('R1/3-right')!);
				}
				return readDocument(id, stop);
			});
			for (const id of ['R1/1', 'R1/2', 'R1/3', 'R1/3-right']) answers.set(id, [id, 'again']);
			await read(pages.slice(0, 3));
			return order;
		}

		it('has both its pages read', async () => {
			expect(await readAnd(() => {})).toEqual(['R1/1', 'R1/2', 'R1/3', 'R1/3-right']);
		});

		it('has its right page read once, where that was asked for by itself', async () => {
			expect(await readAnd((right) => reading.readPages([right]))).toEqual([
				'R1/1',
				'R1/2',
				'R1/3',
				'R1/3-right',
			]);
		});

		it('has its right page left alone, where that has been read already', async () => {
			expect(await readAnd((right) => reading.readPage(right))).toEqual([
				'R1/1',
				'R1/3-right',
				'R1/2',
				'R1/3',
			]);
		});
	});

	it('keeps what was corrected on its right page since it was asked for', async () => {
		const [page] = pages;
		answers.set(page.id, ['one', 'read again']);
		answers.set('R1/1-right', ['read again']);
		await read([page]);
		scans.settle.mockImplementation(async () => {
			page.groups[0].rect = { x: 600, y: 0, w: 300, h: 1000 };
			edits.write(page, page.lines[0], 'CORRECTED');
			edits.arrange(page, halves, false);
		});
		await read([page]);
		const right = library.page('R1/1-right')!;
		expect([page, right].map(textOf)).toEqual(['read again', 'CORRECTED']);
		expect(reading.setbackOf(right)).toEqual({ why: 'corrected' });
	});
});

describe('a page that comes next', () => {
	const { readDocument } = engine.blocks;
	/** What had been made ready when each page was read to its end. */
	let ready: [read: string, ready: string[]][] = [];

	beforeEach(() => {
		ready = [];
		const made: string[] = [];
		engine.blocks.prepare.mockImplementation(async (id) => void made.push(id));
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (id, stop) => {
			await new Promise((resolve) => setTimeout(resolve));
			ready.push([id, made.splice(0)]);
			await readDocument(id, stop);
		});
		for (const { id } of pages) answers.set(id, [id]);
	});

	it('is made ready while the one before it is read, its scan looked at once', async () => {
		await read(pages);
		expect(ready).toEqual([
			['R1/1', ['R1/2']],
			['R1/2', ['R1/3']],
			['R1/3', ['R1/4']],
			['R1/4', []],
		]);
		expect(scans.settle.mock.calls.map(([page]) => page)).toEqual(pages);
	});

	it('is none that shows itself to be a cover, and the right page of an opening', async () => {
		scans.settle.mockImplementation(async (page) => {
			if (page === pages[1]) pages[1].finding = card;
			if (page === pages[2]) edits.arrange(pages[2], halves, false);
		});
		answers.set('R1/3-right', ['the right page']);
		await read(reading.unread(pages));
		expect(ready).toEqual([
			['R1/1', ['R1/3']],
			['R1/3', ['R1/3-right']],
			['R1/3-right', ['R1/4']],
			['R1/4', []],
		]);
	});

	it('is what is asked for meanwhile, when that goes before what waits', async () => {
		const { mockImplementation } = vi.mocked(engine.blocks.readDocument);
		let isAsked = false;
		mockImplementation.call(engine.blocks.readDocument, async (id: string, stop: AbortSignal) => {
			if (!isAsked) reading.readPage(pages[3]);
			isAsked = true;
			await new Promise((resolve) => setTimeout(resolve));
			ready.push([id, engine.blocks.prepare.mock.calls.splice(0).map(([page]) => page)]);
			await readDocument(id, stop);
		});
		await read(pages.slice(0, 3));
		expect(ready.map(([id]) => id)).toEqual(['R1/1', 'R1/4', 'R1/2', 'R1/3']);
		expect(ready[0][1]).toContain('R1/4');
	});

	it('is both pages of its scan, though they had text before that was cut', async () => {
		await read(pages.slice(0, 2));
		const [first, second] = pages;
		scans.settle.mockImplementation(async (page) => {
			if (page !== second) return;
			second.groups[0].rect = { x: 600, y: 0, w: 300, h: 1000 };
			edits.arrange(second, halves, false);
		});
		for (const id of ['R1/1', 'R1/2', 'R1/2-right']) answers.set(id, ['read again']);
		await read([first, second]);
		expect(textOf(library.page('R1/2-right')!)).toBe('read again');
	});

	it('has its picture fetched for an engine that reads lines', async () => {
		engine.gives = 'lines';
		const fetched: string[] = [];
		vi.spyOn(library, 'picture').mockImplementation(async ({ id }) => {
			fetched.push(id);
			return null;
		});
		reading.readPages(pages.slice(0, 2));
		await vi.waitUntil(() => !reading.busy);
		engine.gives = 'blocks';
		// The second one's also before its turn.
		const [first, second] = pages.map(({ id }) => fetched.filter((each) => each === id).length);
		expect(second).toBe(first + 1);
	});

	it('is not made ready as a whole for a region of it, or for the size that fits', async () => {
		const picture = vi.spyOn(library, 'picture').mockResolvedValue(null);
		const whole = { rect: { x: 0, y: 0, w: 1000, h: 1000 }, whole: true } as PageRead;
		for (const ask of [
			() => reading.readRegion(pages[1], { x: 0, y: 0, w: 100, h: 100 }),
			() => reading.readSmaller(pages[1], whole),
		]) {
			vi.mocked(engine.blocks.readDocument).mockImplementation(async (id, stop) => {
				ask();
				await vi.waitUntil(() => picture.mock.calls.length > 0);
				await readDocument(id, stop);
			});
			await read([pages[0]]);
			expect(picture).toHaveBeenCalledWith(pages[1]);
			picture.mockClear();
		}
		expect(engine.blocks.prepare).not.toHaveBeenCalled();
	});

	it('is not waited for when the reading is stopped', async () => {
		const stopped: boolean[] = [];
		scans.settle.mockImplementation(async (page, tooLong) => {
			if (page === pages[1])
				await new Promise<void>((done) => tooLong.addEventListener('abort', () => done()));
			stopped.push(tooLong.aborted);
		});
		vi.mocked(engine.blocks.readDocument).mockImplementation(async () => {
			await vi.waitUntil(() => scans.settle.mock.calls.length === 2);
			reading.stop();
		});
		await read(pages);
		await vi.waitUntil(() => stopped.length === 2);
		expect(stopped).toEqual([false, true]);
		expect(engine.blocks.prepare).not.toHaveBeenCalled();
	});
});

describe('an engine that reads several pages at once', () => {
	const { readDocument, readRegion } = engine.blocks;
	/** What is read now, each with how it comes to its end. */
	const now = new Map<string, () => void>();
	const during = (id: string, stop: AbortSignal) =>
		new Promise<void>((resolve) => {
			now.set(id, resolve);
			stop.addEventListener('abort', () => resolve());
		}).finally(() => now.delete(id));
	/** Bring these to their end, and see what is read then. */
	const end = async (...ids: string[]) => {
		for (const id of ids) now.get(id)!();
		await new Promise((resolve) => setTimeout(resolve));
		return [...now.keys()];
	};
	const begin = async (which: ImageDocument[]) => {
		reading.readPages(which);
		return end();
	};
	const idle = () => vi.waitUntil(() => !reading.busy);

	beforeEach(() => {
		now.clear();
		engine.atOnce = 2;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (id, stop) => {
			await during(id, stop);
			if (!stop.aborted) await readDocument(id, stop);
		});
		vi.spyOn(engine.blocks, 'readRegion').mockImplementation(async (id, rect, stop) => {
			await during(`a region of ${id}`, stop);
			await readRegion(id, rect, stop);
		});
		for (const { id } of pages) answers.set(id, [id, `${id} again`]);
		return () => {
			engine.atOnce = 1;
			vi.useRealTimers();
		};
	});

	it('begins with the next one whenever one is done', async () => {
		expect(await begin(pages)).toEqual(['R1/1', 'R1/2']);
		expect(reading.pages).toEqual(pages.slice(0, 2));
		expect(pages.map((page) => reading.statusOf(page))).toEqual([
			'reading',
			'reading',
			'waiting',
			'waiting',
		]);
		expect(reading.ahead(pages[3])).toBe(3);
		expect(await end('R1/2')).toEqual(['R1/1', 'R1/3']);
		expect(reading.progress).toEqual({ at: 2, of: 4 });
		expect(await end('R1/1', 'R1/3')).toEqual(['R1/4']);
		expect(reading.pages).toEqual([pages[3]]);
		expect(await end('R1/4')).toEqual([]);
		expect(reading.busy).toBe(false);
		expect(reading.done.map(({ id }) => id)).toEqual(['R1/2', 'R1/1', 'R1/3', 'R1/4']);
		expect(pages.map(textOf)).toEqual(pages.map(({ id }) => id));
	});

	it('begins at once with what is asked for while it has room', async () => {
		expect(await begin([pages[0]])).toEqual(['R1/1']);
		reading.readPage(pages[2]);
		expect(await end()).toEqual(['R1/1', 'R1/3']);
		reading.readPage(pages[1]);
		expect(await end()).toEqual(['R1/1', 'R1/3']);
		expect(await end('R1/1', 'R1/3')).toEqual(['R1/2']);
		await end('R1/2');
		await idle();
	});

	it('reads one thing after another of the same page', async () => {
		reading.readPages(pages.slice(0, 2));
		reading.readRegion(pages[0], { x: 0, y: 0, w: 100, h: 100 });
		expect(await end()).toEqual(['a region of R1/1', 'R1/2']);
		expect(await end('R1/2')).toEqual(['a region of R1/1']);
		expect(await end('a region of R1/1')).toEqual(['R1/1']);
		expect(await end('R1/1')).toEqual([]);
		await idle();
	});

	it('reads both pages of a scan at once when that shows an opening', async () => {
		scans.settle.mockImplementation(async () => edits.arrange(pages[0], halves, false));
		expect(await begin([pages[0]])).toEqual(['R1/1', 'R1/1-right']);
		await end('R1/1', 'R1/1-right');
		await idle();
	});

	it('reads the right page of a scan once, if that is asked for while the scan is looked at', async () => {
		const looked = Promise.withResolvers<void>();
		scans.settle.mockReturnValue(looked.promise);
		expect(await begin([pages[0]])).toEqual([]);
		edits.arrange(pages[0], halves);
		reading.readPage(library.page('R1/1-right')!);
		expect(await end()).toEqual(['R1/1-right']);
		looked.resolve();
		expect(await end()).toEqual(['R1/1-right', 'R1/1']);
		await end('R1/1-right', 'R1/1');
		await idle();
		expect(engine.blocks.readDocument).toHaveBeenCalledTimes(2);
	});

	it('passes over a cover that shows itself while it reads others', async () => {
		await begin(pages);
		pages[2].finding = card;
		expect(await end('R1/1')).toEqual(['R1/2', 'R1/4']);
		await end('R1/2', 'R1/4');
		await idle();
	});

	it('has its clock go on until the last of them is read', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
		await begin(pages.slice(0, 2));
		await end('R1/1');
		expect(vi.getTimerCount()).toBe(1);
		await end('R1/2');
		await idle();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('is told how long it takes still from how much it does at once', async () => {
		const MINUTE = 60_000;
		let time = 0;
		vi.spyOn(performance, 'now').mockImplementation(() => time);
		await begin(pages);
		time = 4 * MINUTE;
		await end('R1/1');
		// The second page is all but done, and one more is left for the two of them.
		expect(reading.howFar).toBe('Reading 2 of 4, about 2 min left');
		await end('R1/2', 'R1/3');
		await end('R1/4');
		await idle();
	});

	it('is started anew once when it breaks down over all of them, and reads them then', async () => {
		answers.set('R1/1', [full, 'one']);
		answers.set('R1/2', [full, 'two']);
		await begin(pages.slice(0, 2));
		expect(await end('R1/1', 'R1/2')).toEqual(['R1/1', 'R1/2']);
		expect(engine.starts).toBe(2);
		await end('R1/1', 'R1/2');
		await idle();
		expect(pages.slice(0, 2).map(textOf)).toEqual(['one', 'two']);
	});

	it('is started anew once, though the others tell of its breakdown later', async () => {
		answers.set('R1/1', [full, 'one']);
		answers.set('R1/2', [full, 'two']);
		await begin(pages.slice(0, 2));
		await end('R1/1');
		expect(await end('R1/2')).toEqual(['R1/1', 'R1/2']);
		expect(engine.starts).toBe(2);
		await end('R1/1', 'R1/2');
		await idle();
	});

	it('is not started again for what it had in hand when it was given up', async () => {
		engine.atOnce = 3;
		for (const { id } of pages) answers.set(id, [full, full]);
		await begin(pages);
		await end('R1/1', 'R1/2');
		await end('R1/1', 'R1/2');
		expect(engine.phase).toBe('failed');
		const { starts } = engine;
		await end('R1/3');
		await idle();
		expect([engine.starts, engine.phase]).toEqual([starts, 'failed']);
	});

	it.each([
		['fails too', full, ['R1/1', 'R1/2', 'R1/3', 'R1/4']],
		['comes through', 'two', ['R1/1', 'R1/3', 'R1/4']],
	])('and cannot be started again leaves what it had in hand that %s', async (_, second, left) => {
		answers.set('R1/1', [full, 'one']);
		answers.set('R1/2', [second, 'two']);
		engine.can = 1;
		await begin(pages);
		expect(await end('R1/1')).toEqual(['R1/2']);
		expect(engine.phase).toBe('failed');
		await end('R1/2');
		await idle();
		// It was tried once with each: there is no other engine to try again with.
		expect(engine.blocks.readDocument).toHaveBeenCalledTimes(2);
		Object.assign(engine, { can: Infinity, atOnce: 4 });
		expect(reading.goOn()).toBe(true);
		expect(await end()).toEqual(left);
		await end(...left);
		await idle();
	});

	it('is not asked for a page whose scan was looked at still when it failed, and that is left too', async () => {
		const looked = Promise.withResolvers<void>();
		scans.settle.mockImplementation(async (page) => {
			if (page === pages[1]) await looked.promise;
		});
		answers.set('R1/1', [full, 'one']);
		engine.can = 1;
		expect(await begin(pages)).toEqual(['R1/1']);
		await end('R1/1');
		expect(engine.phase).toBe('failed');
		looked.resolve();
		await idle();
		expect(engine.blocks.readDocument).toHaveBeenCalledOnce();
		expect(engine.fail).toHaveBeenCalledOnce();
		expect(reading.statusOf(pages[1])).toBe('unread');
		Object.assign(engine, { can: Infinity, atOnce: 4 });
		expect(reading.goOn()).toBe(true);
		const all = pages.map(({ id }) => id);
		expect(await end()).toEqual(all);
		await end(...all);
		await idle();
	});

	it('gets fewer pages when it has said that it has too much to do', async () => {
		engine.atOnce = 3;
		expect(await begin(pages)).toEqual(['R1/1', 'R1/2', 'R1/3']);
		engine.atOnce = 1;
		expect(await end('R1/1')).toEqual(['R1/2', 'R1/3']);
		expect(await end('R1/2')).toEqual(['R1/3']);
		expect(await end('R1/3')).toEqual(['R1/4']);
		await end('R1/4');
		await idle();
	});

	it('goes on with the pages of another volume when one is removed', async () => {
		const other = library.addArchive({ id: 'R2', title: '', pages: [{ number: 1, size }] });
		answers.set('R2/1', ['of the other']);
		expect(await begin([pages[0], ...other.pages, pages[1]])).toEqual(['R1/1', 'R2/1']);
		reading.leave(library.volume('R1')!);
		expect(await end()).toEqual(['R2/1']);
		await end('R2/1');
		await idle();
		expect(textOf(other.pages[0])).toBe('of the other');
		expect(reading.stopped).toBe(false);
		library.remove('R2');
	});

	describe('of which the server goes away', () => {
		const gone = { trouble: 'unreachable', detail: '' } as const;
		const statuses = () => pages.map((page) => reading.statusOf(page));

		/** While it reads the first two pages: the first is broken off, and the second still comes. */
		async function goAway() {
			answers.get('R1/1')!.unshift(gone);
			await begin(pages);
			engine.away = Promise.withResolvers();
			await end('R1/1');
			await end('R1/2');
		}
		/** What is read then. */
		function comeBack() {
			const { away } = engine;
			Object.assign(engine, { phase: 'ready', away: null });
			away!.resolve(true);
			return end();
		}

		it('waits for it with all that is not read, and goes on when it is back', async () => {
			await goAway();
			expect(statuses()).toEqual(['waiting', 'read', 'waiting', 'waiting']);
			expect(reading.busy).toBe(true);
			expect(reading.stepOf(pages[0])).toBeNull();
			expect(reading.progress).toEqual({ at: 2, of: 4 });
			expect(await comeBack()).toEqual(['R1/1', 'R1/3']);
			expect(statuses()).toEqual(['reading', 'read', 'reading', 'waiting']);
			await end('R1/1', 'R1/3');
			await end('R1/4');
			await idle();
			expect(pages.map(textOf)).toEqual(['R1/1', 'R1/2', 'R1/3', 'R1/4']);
			expect(pages[0].reads).toMatchObject([{ status: 'done' }]);
			expect(engine.fail).not.toHaveBeenCalled();
		});

		it('lets something else be chosen only while it is away', async () => {
			expect(reading.mayChange).toBe(true);
			await begin(pages);
			expect(reading.mayChange).toBe(false);
			reading.stop();
			await idle();
			await goAway();
			expect(reading.mayChange).toBe(true);
			reading.stop();
			await idle();
		});

		it('can be stopped, and that is no failure of the page that was in hand', async () => {
			await goAway();
			reading.stop();
			await idle();
			expect(reading.stopped).toBe(true);
			expect(textOf(pages[0])).toBe('half of');
			expect(pages[0].reads).toMatchObject([{ status: 'stopped', failure: undefined }]);
			expect(statuses()).toEqual(['partly', 'read', 'unread', 'unread']);
		});

		it('has not failed when it is stopped with several pages in hand', async () => {
			for (const { id } of pages.slice(0, 2)) answers.get(id)!.unshift(gone);
			await begin(pages);
			engine.away = Promise.withResolvers();
			await end('R1/1', 'R1/2');
			reading.stop();
			await idle();
			expect(statuses()).toEqual(['partly', 'partly', 'unread', 'unread']);
			expect(engine.fail).not.toHaveBeenCalled();
		});

		it('gives a page that is read again its former text back when it is stopped', async () => {
			await begin(pages.slice(0, 1));
			await end('R1/1');
			await idle();
			await goAway();
			reading.stop();
			await idle();
			expect(textOf(pages[0])).toBe('R1/1');
			expect(reading.setbackOf(pages[0])).toEqual({ why: 'stopped' });
		});

		describe('while a page is read again', () => {
			beforeEach(async () => {
				await begin(pages.slice(0, 1));
				await end('R1/1');
				await idle();
				answers.set('R1/1', ['the new']);
				await goAway();
			});

			it('shows its former text, as that of a page that waits, until the new one begins', async () => {
				expect(textOf(pages[0])).toBe('R1/1');
				expect([reading.statusOf(pages[0]), reading.resultOf(pages[0])]).toEqual([
					'waiting',
					'read',
				]);
				await comeBack();
				expect(reading.resultOf(pages[0])).toBeNull();
				await end('R1/1', 'R1/3');
				await end('R1/4');
				await idle();
				expect(textOf(pages[0])).toBe('the new');
				expect(reading.setbackOf(pages[0])).toBeUndefined();
			});

			it('does not ask for it once a person has corrected it meanwhile', async () => {
				edits.write(pages[0], pages[0].lines[0], 'corrected');
				expect(await comeBack()).toEqual(['R1/3', 'R1/4']);
				await end('R1/3', 'R1/4');
				await idle();
				expect(textOf(pages[0])).toBe('corrected');
				expect(reading.setbackOf(pages[0])).toEqual({ why: 'corrected' });
			});

			it('says why it has its former text still where the server is given up', async () => {
				const { away } = engine;
				Object.assign(engine, { phase: 'failed', failure: gone, away: null });
				away!.resolve(false);
				await idle();
				expect(textOf(pages[0])).toBe('R1/1');
				expect(reading.setbackOf(pages[0])).toEqual({ why: 'failed', failure: gone });
			});
		});

		it('goes on with another volume when that of the page in hand was closed meanwhile', async () => {
			const [other] = library.addArchive({
				id: 'R2',
				title: '',
				pages: [{ number: 1, size }],
			}).pages;
			answers.set(other.id, ['another volume']);
			answers.get('R1/1')!.unshift(gone);
			engine.atOnce = 1;
			await begin([pages[0], other]);
			engine.away = Promise.withResolvers();
			await end('R1/1');
			reading.leave(library.volume('R1')!);
			library.remove('R1');
			expect(await comeBack()).toEqual(['R2/1']);
			await end('R2/1');
			await idle();
			expect(textOf(other)).toBe('another volume');
			library.remove('R2');
		});

		it('reads nothing over what a person has corrected on the page meanwhile', async () => {
			await goAway();
			edits.write(pages[0], pages[0].lines[0], 'corrected');
			expect(await comeBack()).toEqual(['R1/3', 'R1/4']);
			await end('R1/3', 'R1/4');
			await idle();
			expect(textOf(pages[0])).toBe('corrected');
		});
	});

	describe('while the archive gives no pictures', () => {
		let isAway: boolean;
		/** A volume of the person's own files. */
		let own: Volume;
		const statuses = () => pages.map((page) => reading.statusOf(page));
		/** The archive is asked again. What is read then. */
		const askAgain = () => {
			waits.end();
			return end();
		};

		beforeEach(() => {
			isAway = true;
			waits.after = [];
			own = library.addArchive({ id: 'R2', title: 'Own', pages: [{ number: 1, size }] });
			Object.assign(own, { kind: 'files' });
			answers.set('R2/1', ['from a file']);
			const isIts = ({ volumeId }: ImageDocument) => library.volume(volumeId)?.kind === 'archive';
			vi.spyOn(library, 'isStillToCome').mockImplementation(async (page) => isAway && isIts(page));
			vi.spyOn(library, 'givesAgain').mockImplementation(async () => !isAway);
			return () => library.remove('R2');
		});

		it('waits for them, longer each time, and reads all in their order then', async () => {
			expect(await begin(pages)).toEqual([]);
			expect(statuses()).toEqual(Array(4).fill('waiting'));
			expect([reading.busy, reading.howFar]).toEqual([true, t('read.waits')]);
			const { since } = reading.picturesAway!;
			expect(await askAgain()).toEqual([]);
			expect([waits.after, reading.picturesAway!.since]).toEqual([[1, 2], since]);
			isAway = false;
			expect(await askAgain()).toEqual(['R1/1', 'R1/2']);
			expect(reading.picturesAway).toBeNull();
			expect(await end('R1/1', 'R1/2')).toEqual(['R1/3', 'R1/4']);
			await end('R1/3', 'R1/4');
			expect([reading.busy, reading.howFar]).toEqual([false, '']);
			expect(pages.map(textOf)).toEqual(['R1/1', 'R1/2', 'R1/3', 'R1/4']);
		});

		it('ends what is in hand, whose pictures are here', async () => {
			isAway = false;
			await begin(pages);
			isAway = true;
			expect(await end('R1/1')).toEqual(['R1/2']);
			expect(statuses()).toEqual(['read', 'reading', 'waiting', 'waiting']);
			expect(reading.progress).toEqual({ at: 2, of: 4 });
			expect(reading.howFar).not.toBe(t('read.waits'));
			expect(await end('R1/2')).toEqual([]);
			isAway = false;
			expect(await askAgain()).toEqual(['R1/3', 'R1/4']);
			await end('R1/3', 'R1/4');
			await idle();
		});

		it('has each page wait in its old place, before what was asked for after it', async () => {
			/** What is told of the first two, one after the other, while the last page is asked for before all others. */
			const orderAfter = async (...told: number[]) => {
				const answer = pages.map(() => Promise.withResolvers<boolean>());
				vi.mocked(library.isStillToCome).mockImplementation(
					({ pageNumber }) => answer[pageNumber - 1].promise,
				);
				engine.atOnce = 2;
				reading.readPages(pages.slice(0, 3));
				for (const number of told) {
					await end();
					answer[number - 1].resolve(true);
					await end();
					reading.readPage(pages[3], true);
				}
				vi.mocked(library.isStillToCome).mockResolvedValue(false);
				vi.mocked(library.givesAgain).mockResolvedValue(true);
				engine.atOnce = 1;
				const order = await askAgain();
				while (reading.busy) order.push(...(await end(order.at(-1)!)));
				return order;
			};
			expect(await orderAfter(1, 2)).toEqual(['R1/4', 'R1/1', 'R1/2', 'R1/3']);
			expect(await orderAfter(2, 1)).toEqual(['R1/4', 'R1/1', 'R1/2', 'R1/3']);
		});

		it('reads others meanwhile', async () => {
			expect(await begin([...pages, ...own.pages])).toEqual(['R2/1']);
			expect(reading.mayChange).toBe(false);
			expect(await end('R2/1')).toEqual([]);
			expect(textOf(own.pages[0])).toBe('from a file');
			expect(reading.mayChange).toBe(true);
			expect(statuses()).toEqual(Array(4).fill('waiting'));
			reading.readPage(own.pages[0], true);
			expect(await end()).toEqual(['R2/1']);
			reading.stop();
			await idle();
		});

		it('is over when it is stopped, and waits anew for what is asked for then', async () => {
			await begin(pages);
			const endFirst = waits.end;
			reading.stop();
			expect([reading.busy, reading.picturesAway]).toEqual([false, null]);
			expect(statuses()).toEqual(Array(4).fill('unread'));
			expect(await begin(pages)).toEqual([]);
			endFirst();
			await end();
			expect(library.givesAgain).not.toHaveBeenCalled();
			expect(waits.after).toEqual([1, 1]);
			expect(reading.picturesAway).not.toBeNull();
			// What it is told of the one before is not about this one.
			const told = Promise.withResolvers<boolean>();
			vi.mocked(library.givesAgain).mockReturnValueOnce(told.promise);
			await askAgain();
			reading.stop();
			await begin(pages);
			told.resolve(true);
			await end();
			expect(reading.picturesAway).not.toBeNull();
			reading.stop();
			await end();
			expect(waits.after).toEqual([1, 1, 1]);
		});

		it('has its clock go on meanwhile, and stop with it', async () => {
			vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
			await begin(pages);
			expect(vi.getTimerCount()).toBe(1);
			reading.stop();
			expect(vi.getTimerCount()).toBe(0);
			// Nothing waits any more when they come, but others are read still.
			await begin([...pages.slice(0, 1), ...own.pages]);
			library.remove('R1');
			isAway = false;
			await askAgain();
			expect([reading.picturesAway, vi.getTimerCount()]).toEqual([null, 1]);
			await end('R2/1');
			await idle();
			expect(vi.getTimerCount()).toBe(0);
		});

		it('makes none of the archive’s pages ready meanwhile', async () => {
			await begin(pages);
			vi.mocked(engine.blocks.prepare).mockClear();
			expect(await begin(own.pages)).toEqual(['R2/1']);
			expect(engine.blocks.prepare).not.toHaveBeenCalled();
			reading.stop();
			await idle();
		});

		it('is not waited for when it is stopped while the archive is asked', async () => {
			vi.mocked(library.isStillToCome).mockImplementation(async () => {
				reading.stop();
				return true;
			});
			await begin(pages.slice(0, 1));
			expect([reading.busy, reading.picturesAway]).toEqual([false, null]);
			expect(statuses()[0]).toBe('unread');
			// Nor asked at all when that was before.
			vi.mocked(library.isStillToCome).mockClear();
			scans.settle.mockImplementation(async () => reading.stop());
			await begin(pages.slice(0, 1));
			expect(library.isStillToCome).not.toHaveBeenCalled();
		});

		it('is over when the volume is closed that waits for them, and not when another does', async () => {
			const other = library.addArchive({ id: 'R3', title: '', pages: [{ number: 1, size }] });
			await begin([...pages, ...other.pages, ...own.pages]);
			reading.leave(library.volume('R1')!);
			expect(await end()).toEqual(['R2/1']);
			expect(waits.after).toEqual([1, 2]);
			reading.leave(other);
			expect(await end()).toEqual(['R2/1']);
			expect(reading.picturesAway).toBeNull();
			expect(await end('R2/1')).toEqual([]);
			expect(reading.busy).toBe(false);
			library.remove('R3');
		});

		it('is over when what reads has failed, and goes on with all of them after that', async () => {
			answers.set('R2/1', [full, full]);
			engine.can = 1;
			await begin([...pages, ...own.pages]);
			await end('R2/1');
			expect(engine.phase).toBe('failed');
			expect([reading.busy, reading.picturesAway]).toEqual([false, null]);
			engine.can = Infinity;
			isAway = false;
			expect(reading.goOn()).toBe(true);
			expect(await end()).toEqual(['R2/1', 'R1/1']);
			reading.stop();
			await idle();
		});

		it('looks at a scan again once its picture has come', async () => {
			scans.settle.mockImplementation(async () => {
				if (isAway) return false;
				edits.arrange(pages[0], halves, false);
			});
			expect(await begin(pages.slice(0, 1))).toEqual([]);
			isAway = false;
			expect(await askAgain()).toEqual(['R1/1', 'R1/1-right']);
			await end('R1/1', 'R1/1-right');
			await idle();
		});

		it('looks at it again also where only its small picture had come', async () => {
			scans.settle.mockImplementation(async () => {
				if (!isAway) edits.arrange(pages[0], halves, false);
			});
			await begin(pages.slice(0, 1));
			isAway = false;
			expect(await askAgain()).toEqual(['R1/1', 'R1/1-right']);
			await end('R1/1', 'R1/1-right');
			await idle();
		});

		it('looks at one again whose picture has come after all, but too late for that', async () => {
			isAway = false;
			const came = Promise.withResolvers<boolean>();
			vi.mocked(library.isStillToCome).mockReturnValueOnce(came.promise);
			scans.settle.mockResolvedValueOnce(false).mockImplementationOnce(async (page) => {
				(page as ImageDocument).finding = card;
			});
			expect(await begin(pages.slice(0, 1))).toEqual([]);
			expect(scans.settle).toHaveBeenCalledOnce();
			came.resolve(false);
			expect(await end()).toEqual([]);
			expect(scans.settle).toHaveBeenCalledTimes(2);
			expect([reading.busy, reading.statusOf(pages[0])]).toEqual([false, 'cover']);
		});

		it('looks at one again that was looked at before its turn', async () => {
			engine.atOnce = 1;
			isAway = false;
			const found = [false, undefined] as const;
			let looks = 0;
			scans.settle.mockImplementation(async (page) => {
				if (page !== pages[1]) return;
				if (looks === 1) edits.arrange(pages[1], halves, false);
				return found[looks++];
			});
			expect(await begin(pages.slice(0, 2))).toEqual(['R1/1']);
			expect(looks).toBe(1);
			expect(await end('R1/1')).toEqual(['R1/2']);
			expect(await end('R1/2')).toEqual(['R1/2-right']);
			await end('R1/2-right');
			await idle();
		});
	});

	it('ends with all of them when it is stopped', async () => {
		await begin(pages);
		reading.stop();
		await idle();
		expect(now.size).toBe(0);
		expect(reading.stopped).toBe(true);
		expect(pages.map(textOf)).toEqual(['', '', '', '']);
	});
});

it('leaves out the pages whose pictures are not here', () => {
	vi.spyOn(library, 'hasNoPicture').mockImplementation(({ pageNumber }) => pageNumber === 2);
	const others = pages.filter(({ pageNumber }) => pageNumber !== 2);
	expect(reading.unread(pages)).toEqual(others);
	expect(reading.unread(pages, true)).toEqual(others);
});

describe('a cover or a card', () => {
	/** The pages that were read, by their numbers. */
	const readOnes = () => pages.filter(({ reads }) => reads).map(({ pageNumber }) => pageNumber);

	beforeEach(() => {
		for (const { id } of pages) answers.set(id, [id]);
		pages[0].finding = card;
	});

	it('is left out of what reading its volume would read, and says what it is', () => {
		expect(reading.unread(pages)).toEqual(pages.slice(1));
		expect(pages.map((page) => reading.statusOf(page)).slice(0, 2)).toEqual(['cover', 'unread']);
	});

	it('is left out also where that shows only when its turn comes', async () => {
		scans.settle.mockImplementation(async (page) => {
			for (const each of [pages[1], pages[3]]) if (each === page) each.finding = card;
		});
		await read(reading.unread(pages));
		expect(readOnes()).toEqual([3]);
		expect(reading.done.map(({ pageNumber }) => pageNumber)).toEqual([3]);
		expect(library.picture).not.toHaveBeenCalledWith(pages[1]);
	});

	it('is read when it is picked, and says then that it is read', async () => {
		expect(reading.unread(pages.slice(0, 2), true)).toEqual(pages.slice(0, 2));
		reading.readPages(pages.slice(0, 2), true);
		await vi.waitUntil(() => !reading.busy);
		expect(readOnes()).toEqual([1, 2]);
		expect(reading.statusOf(pages[0])).toBe('read');
	});

	it('is read when it is asked for by itself, and so is a region of it', async () => {
		reading.readPage(pages[0]);
		await vi.waitUntil(() => !reading.busy);
		pages[1].finding = card;
		reading.readRegion(pages[1], { x: 0, y: 0, w: 100, h: 100 });
		await vi.waitUntil(() => !reading.busy);
		expect(readOnes()).toEqual([1, 2]);
	});
});

describe('a page with nothing on it', () => {
	afterEach(() => scans.empty.clear());

	it('is left out also where it is the right one of an opening that is cut when its turn comes', async () => {
		scans.empty.add('R1/2-right');
		scans.settle.mockImplementation(async (page) => {
			if (page === pages[1]) edits.arrange(pages[1], halves, false);
		});
		await read(reading.unread(pages));
		const right = library.page('R1/2-right')!;
		expect([right.reads ?? [], reading.statusOf(right)]).toEqual([[], 'empty']);
		expect(reading.statusOf(pages[1])).toBe('read');
	});

	it('is read with its volume once a person had it read and that was broken off', async () => {
		scans.empty.add('R1/1');
		answers.set('R1/1', [full, full]);
		reading.readPage(pages[0]);
		await vi.waitUntil(() => !reading.busy);
		expect(reading.unread(pages.slice(0, 1))).toEqual(pages.slice(0, 1));
		answers.set('R1/1', ['the page']);
		await read(reading.unread(pages.slice(0, 1)));
		expect(textOf(pages[0])).toBe('the page');
	});
});

describe('a page with a frame to write in, and nothing in that yet', () => {
	it('has no former text once it was read, and has its frame again where that is taken back', async () => {
		edits.addRegion(pages[0], { x: 0, y: 0, w: 100, h: 100 });
		answers.set('R1/1', ['the page']);
		await read(pages.slice(0, 1));
		expect([textOf(pages[0]), library.versionsOf(pages[0])]).toEqual(['the page', []]);
		edits.undo(pages[0]);
		expect(pages[0].groups.map(({ rect }) => rect)).toEqual([{ x: 0, y: 0, w: 100, h: 100 }]);
	});

	it('is read when the model finds nothing on it, and not tried again each time', async () => {
		edits.addRegion(pages[0], { x: 0, y: 0, w: 100, h: 100 });
		answers.set('R1/1', ['']);
		await read(pages.slice(0, 1));
		expect([reading.statusOf(pages[0]), reading.unread(pages.slice(0, 1))]).toEqual(['read', []]);
	});
});

it('a volume is read when only its covers are left, and says how many pages broke off', async () => {
	pages[3].finding = card;
	answers.set(pages[0].id, ['one']);
	await read([pages[0]]);
	expect(reading.tallyOf(pages)).toEqual({ read: 1, partly: 0, isAll: false });
	answers.set(pages[1].id, ['two']);
	answers.set(pages[2].id, ['three']);
	await read(pages.slice(1));
	expect(reading.tallyOf(pages)).toEqual({ read: 3, partly: 0, isAll: true });
	pages[2].reads![0].status = 'incomplete';
	expect(reading.tallyOf(pages)).toEqual({ read: 3, partly: 1, isAll: true });
	expect(reading.readIn(pages)).toBe(3);
});

describe('a run of several pages', () => {
	it('says which page it is at, of how many, and what it has read', async () => {
		for (const { id } of pages) answers.set(id, [id, id]);
		const seen: string[] = [];
		const { readDocument } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation((id, stop) => {
			const { at, of } = reading.progress;
			seen.push(`${id}: ${at} of ${of}`);
			if (seen.length === 1) reading.readPage(pages[3]);
			return readDocument(id, stop);
		});
		await read(pages.slice(0, 3));
		// The page that is asked for by itself goes before those that wait.
		expect(seen).toEqual(['R1/1: 1 of 3', 'R1/4: 2 of 4', 'R1/2: 3 of 4', 'R1/3: 4 of 4']);
		expect(reading.done.map(({ id }) => id)).toEqual(['R1/1', 'R1/4', 'R1/2', 'R1/3']);
		await read(pages.slice(1, 2));
		expect(reading.done.map(({ id }) => id)).toEqual(['R1/2']);
		// Nothing is no run.
		await read([]);
		expect(reading.done.map(({ id }) => id)).toEqual(['R1/2']);
	});

	it('takes a page that is asked for by itself next, once, and what else is asked of it after', async () => {
		const region = { x: 0, y: 0, w: 100, h: 100 };
		const seen: string[] = [];
		let unread: ImageDocument[] = [];
		const { readDocument, readRegion } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation((id, stop) => {
			if (seen.push(id) === 1) {
				unread = reading.unread(pages);
				reading.readRegion(pages[2], region);
				// This one is being read, and that one waits.
				for (const page of [pages[0], pages[2]]) reading.readPage(page);
			}
			return readDocument(id, stop);
		});
		vi.spyOn(engine.blocks, 'readRegion').mockImplementation((id, rect, stop) => {
			seen.push(`a region of ${id}`);
			return readRegion(id, rect, stop);
		});
		for (const { id } of pages) answers.set(id, [id, 'region']);
		await read(pages.slice(0, 3));
		expect(seen).toEqual(['R1/1', 'R1/3', 'a region of R1/3', 'R1/2']);
		expect(unread).toEqual([pages[3]]);
	});

	it('passes over a volume that is closed meanwhile', async () => {
		const other = library.addArchive({ id: 'R2', title: '', pages: [{ number: 1, size }] });
		const seen: string[] = [];
		const { readDocument } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation((id, stop) => {
			if (seen.push(id) === 1) library.remove('R2');
			return readDocument(id, stop);
		});
		for (const { id } of pages) answers.set(id, [id]);
		await read([pages[0], ...other.pages, pages[1]]);
		expect(seen).toEqual(['R1/1', 'R1/2']);
	});

	it('is kept page by page, each as soon as it is read', async () => {
		for (const { id } of pages) answers.set(id, [id]);
		const kept: string[] = [];
		vi.spyOn(library, 'keepNow').mockImplementation(async () => {
			const read = pages.filter(({ reads }) => reads?.every(({ status }) => status === 'done'));
			kept.push(read.map(({ id }) => id).join(' '));
			return true;
		});
		await read(pages.slice(0, 2));
		expect(kept).toEqual(['R1/1', 'R1/1 R1/2']);
	});

	it('is still to be read until it is kept', async () => {
		for (const { id } of pages) answers.set(id, [id]);
		const owed: string[][] = [];
		vi.spyOn(library, 'keepNow').mockImplementation(async () => {
			await new Promise((done) => setTimeout(done, 5));
			owed.push(reading.owed.map(({ page }) => page.id));
			return true;
		});
		await read(pages.slice(0, 2));
		expect(owed).toEqual([['R1/1', 'R1/2'], ['R1/2']]);
	});

	it('says how many pages come before one that waits', async () => {
		for (const { id } of pages) answers.set(id, [id]);
		const ahead: number[][] = [];
		const { readDocument } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation((id, stop) => {
			ahead.push(pages.slice(2).map((page) => reading.ahead(page)));
			return readDocument(id, stop);
		});
		await read(pages);
		expect(ahead[0]).toEqual([2, 3]);
		expect(ahead[1]).toEqual([1, 2]);
	});
});

describe('the time that is left of a run', () => {
	const MINUTE = 60_000;
	let now = 0;
	/** How far it was when each page was begun, or a region. */
	let seen: string[] = [];

	/** Have each page take as many minutes, or one, and `during` done while it is read. */
	function take(minutes: Record<string, number> = {}, during?: (id: string) => void): void {
		const { readDocument, readRegion } = engine.blocks;
		const begin = (id: string) => {
			seen.push(reading.howFar);
			during?.(id);
			now += (minutes[id] ?? 1) * MINUTE;
		};
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation((id, stop) => {
			begin(id);
			return readDocument(id, stop);
		});
		vi.spyOn(engine.blocks, 'readRegion').mockImplementation((id, rect, stop) => {
			begin(`a region of ${id}`);
			return readRegion(id, rect, stop);
		});
	}

	beforeEach(() => {
		seen = [];
		vi.spyOn(performance, 'now').mockImplementation(() => now);
		for (const { id } of pages) answers.set(id, [id, id]);
	});
	afterEach(() => vi.useRealTimers());

	it('is told from what its pages have taken, and each run begins anew', async () => {
		take();
		await read(pages);
		expect(seen).toEqual([
			'Reading 1 of 4',
			'Reading 2 of 4, about 3 min left',
			'Reading 3 of 4, about 2 min left',
			'Reading 4 of 4, about 1 min left',
		]);
		expect(reading.howFar).toBe('');
		seen = [];
		await read(pages.slice(0, 2));
		expect(seen[0]).toBe('Reading 1 of 2');
		await read(pages.slice(0, 1));
		expect(seen.at(-1)).toBe('Reading');
	});

	it('has nothing in it of how long a server was away', async () => {
		answers.get('R1/1')!.unshift({ trouble: 'unreachable', detail: '' });
		take({}, () => void (engine.away = seen.length === 1 ? Promise.withResolvers() : null));
		reading.readPages(pages);
		await vi.waitUntil(() => engine.phase === 'away');
		now += 60 * MINUTE;
		const { away } = engine;
		Object.assign(engine, { phase: 'ready', away: null });
		away!.resolve(true);
		await vi.waitUntil(() => !reading.busy);
		expect(seen.slice(1, 3)).toEqual(['Reading 1 of 4', 'Reading 2 of 4, about 3 min left']);
	});

	it('takes the two pages of an opening for one, however many wait uncut', async () => {
		scans.settle.mockImplementation(async (page) => {
			if (page === pages[1]) edits.arrange(pages[1], halves, false);
		});
		answers.set('R1/2-right', ['the right page']);
		take({ 'R1/1': 2, 'R1/3': 2 });
		await read(pages);
		expect(seen).toEqual([
			// The second scan is cut while the first one is read.
			'Reading 1 of 5',
			'Reading 2 of 5, about 6 min left',
			'Reading 3 of 5, about 5 min left',
			'Reading 4 of 5, about 4 min left',
			'Reading 5 of 5, about 2 min left',
		]);
	});

	it('leaves out the covers that have been found since', async () => {
		take({}, (id) => {
			if (id === 'R1/1') pages[2].finding = card;
		});
		await read(pages);
		expect(seen).toEqual([
			'Reading 1 of 4',
			'Reading 2 of 3, about 2 min left',
			'Reading 3 of 3, about 1 min left',
		]);
		expect(reading.statusOf(pages[2])).toBe('cover');
	});

	it('counts no regions', async () => {
		take({ 'a region of R1/4': 30 }, (id) => {
			if (id !== 'R1/2') return;
			reading.readRegion(pages[3], { x: 0, y: 0, w: 100, h: 100 });
			seen.push(reading.howFar);
		});
		await read(pages.slice(0, 3));
		expect(seen).toEqual([
			'Reading 1 of 3',
			'Reading 2 of 3, about 2 min left',
			// It waits, and is read before the third page.
			'Reading 2 of 4, about 2 min left',
			'Reading 3 of 4, about 2 min left',
			'Reading 4 of 4, about 1 min left',
		]);
	});

	it('does not go by what another engine has taken', async () => {
		take({}, (id) => {
			if (id === 'R1/2') engine.recordName = 'another';
		});
		await read(pages);
		engine.recordName = 'model';
		expect(seen.slice(2)).toEqual(['Reading 3 of 4', 'Reading 4 of 4, about 1 min left']);
	});

	it('is nothing while the engine is loaded', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
		const loading = Promise.withResolvers<boolean>();
		vi.spyOn(engine, 'ready').mockReturnValue(loading.promise);
		reading.readPages(pages);
		now += MINUTE;
		vi.advanceTimersToNextTimer();
		expect(reading.howFar).toBe('');
		loading.resolve(false);
		await vi.waitUntil(() => !reading.busy);
	});

	it('goes on while a page is read', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
		take({}, (id) => {
			if (id !== 'R1/2') return;
			now += 0.8 * MINUTE;
			vi.advanceTimersToNextTimer();
			seen.push(reading.howFar);
		});
		await read(pages);
		expect(seen.slice(1, 4)).toEqual([
			'Reading 2 of 4, about 3 min left',
			'Reading 2 of 4, about 2 min left',
			'Reading 3 of 4, about 4 min left',
		]);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe('what a person does to a page that waits to be read, or is read', () => {
	const idle = () => vi.waitUntil(() => !reading.busy);
	const { readDocument, readRegion } = engine.blocks;
	/** Do this when the first page is being read. */
	const meanwhile = (what: () => void) => {
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation((id, stop) => {
			if (id === pages[0].id) what();
			return readDocument(id, stop);
		});
	};
	const correct = (page: ImageDocument, i = 0) => edits.write(page, page.lines[i], 'CORRECTED');
	const box = { x: 0, y: 0, w: 10, h: 10 };
	const block = (text: string) => ({
		rect: box,
		name: 'Text',
		whole: true,
		lines: [{ bbox: { ...box, confidence: 1 }, text, confidence: 1 }],
	});
	/** A server that answers with this. */
	const serve = (read: () => Promise<unknown[]>) => {
		vi.spyOn(library, 'picture').mockResolvedValue(new Blob());
		engine.served = { takesBox: false, read };
	};
	beforeEach(() => () => void Object.assign(engine, { gives: 'blocks', served: null }));

	it('a region is read on the page that it comes to lie on when the scan is cut', async () => {
		const asked: unknown[] = [];
		vi.spyOn(engine.blocks, 'readRegion').mockImplementation((id, rect, stop) => {
			asked.push([id, rect]);
			return readRegion(id, rect, stop);
		});
		meanwhile(() => {
			for (const x of [450, 100]) reading.readRegion(pages[1], { x, y: 100, w: 300, h: 200 });
			edits.arrange(pages[1], halves, false);
			expect(reading.pendingOn(library.page('R1/2-right')!)).toEqual([
				{ x: 0, y: 100, w: 250, h: 200 },
			]);
			expect(reading.statusOf(library.page('R1/2-right')!)).toBe('waiting');
		});
		answers.set('R1/1', ['one']);
		answers.set('R1/2-right', ['over the fold']);
		answers.set('R1/2', ['on the left']);
		await read([pages[0]]);
		expect(asked).toEqual([
			['R1/2-right', { x: 0, y: 100, w: 250, h: 200 }],
			['R1/2', { x: 100, y: 100, w: 300, h: 200 }],
		]);
	});

	it('what waits on one half of a scan is read where that lies when the cut is taken back', async () => {
		const asked: unknown[] = [];
		vi.spyOn(engine.blocks, 'readRegion').mockImplementation(async (...ask) => {
			asked.push(ask.slice(0, 2));
		});
		edits.arrange(pages[1], halves);
		const right = library.page('R1/2-right')!;
		const third = library.page('R1/3')!;
		edits.arrange(third, halves);
		meanwhile(() => {
			reading.readRegion(right, { x: 100, y: 100, w: 300, h: 200 });
			// This is all of a page that is no more.
			reading.readPages([library.page('R1/3-right')!]);
			for (const page of [pages[1], third]) edits.undo(page);
			expect(library.page('R1/2-right')).toBeUndefined();
		});
		answers.set('R1/1', ['one']);
		await read([pages[0]]);
		expect(asked).toEqual([['R1/2', { x: 600, y: 100, w: 300, h: 200 }]]);
		expect(reading.done.map(({ id }) => id)).toEqual(['R1/1', 'R1/2']);
	});

	it('the right half of a scan is read when that has been cut anew', async () => {
		edits.arrange(pages[1], halves);
		meanwhile(() => {
			reading.readPages([library.page('R1/2-right')!]);
			edits.undo(pages[1]);
			edits.arrange(pages[1], halves);
		});
		for (const id of ['R1/1', 'R1/2-right']) answers.set(id, [id]);
		await read([pages[0]]);
		const right = library.page('R1/2-right')!;
		expect(textOf(right)).toBe('R1/2-right');
		expect(reading.done).toContain(right);
	});

	it('a region that is cropped away is not read', async () => {
		const asked = vi.spyOn(engine.blocks, 'readRegion');
		meanwhile(() => {
			reading.readRegion(pages[1], { x: 600, y: 100, w: 300, h: 200 });
			const to = { x: 0, y: 0, w: 0.5, h: 1 };
			edits.arrange(pages[1], partsOf({ as: 'crop', turn: 0, to }, size));
		});
		answers.set('R1/1', ['one']);
		await read([pages[0]]);
		expect(asked).not.toHaveBeenCalled();
	});

	it('its scan is not cut while it is read', async () => {
		meanwhile(() => edits.arrange(pages[0], halves));
		answers.set('R1/1', ['one']);
		await read([pages[0]]);
		expect(library.pagesBeside(pages[0]).map(textOf)).toEqual(['one']);
	});

	it('a volume that is removed and opened again is not read for the one before', async () => {
		const open = () =>
			library.addArchive({ id: 'R2', title: '', pages: [{ number: 1, size }] }).pages[0];
		const before = open();
		meanwhile(() => {
			library.remove('R2');
			open();
		});
		for (const id of ['R1/1', 'R2/1']) answers.set(id, [id]);
		await read([pages[0], before]);
		expect([textOf(before), textOf(library.page('R2/1')!)]).toEqual(['', '']);
		library.remove('R2');
	});

	it('the pages of another volume are read when this one is removed', async () => {
		const other = library.addArchive({ id: 'R2', title: '', pages: [{ number: 1, size }] });
		const ended: boolean[] = [];
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (id, stop) => {
			if (id === pages[0].id) {
				reading.leave(library.volume('R1')!);
				library.remove('R1');
			} else await readDocument(id, stop);
			ended.push(stop.aborted);
		});
		answers.set('R2/1', ['R2/1']);
		await read([...pages, ...other.pages]);
		// The page under way is given up.
		expect(ended).toEqual([true, false]);
		expect(textOf(other.pages[0])).toBe('R2/1');
		expect(reading.done.map(({ id }) => id)).toEqual(['R2/1']);
		library.remove('R2');
	});

	it('nothing is loaded any more for a volume that is removed', async () => {
		const other = library.addArchive({ id: 'R2', title: '', pages: [{ number: 1, size }] });
		const loading = Promise.withResolvers<boolean>();
		vi.spyOn(engine, 'ready').mockReturnValue(loading.promise);
		reading.readPages([...pages, ...other.pages]);
		reading.leave(library.volume('R1')!);
		expect(engine.unload).not.toHaveBeenCalled();
		expect(reading.statusOf(other.pages[0])).toBe('waiting');
		reading.leave(other);
		expect(engine.unload).toHaveBeenCalledOnce();
		loading.resolve(false);
		await idle();
		// There is nothing to leave now, and what was started stays.
		reading.leave(other);
		expect(engine.unload).toHaveBeenCalledOnce();
		library.remove('R2');
	});

	it('a line that is corrected while its page waits stays, till they say that it may go', async () => {
		for (const { id } of pages) answers.set(id, [id, 'read again', 'and again']);
		await read(pages.slice(0, 2));
		meanwhile(() => correct(pages[1]));
		await read(pages.slice(0, 2));
		expect(pages.slice(0, 2).map(textOf)).toEqual(['read again', 'CORRECTED']);
		expect(reading.setbackOf(pages[1])).toEqual({ why: 'corrected' });
		// Asked for now, with the correction there: they know of it.
		await read([pages[1]]);
		expect(textOf(pages[1])).toBe('read again');
		expect(reading.setbackOf(pages[1])).toBeUndefined();
		edits.undo(pages[1]);
		expect(textOf(pages[1])).toBe('CORRECTED');
	});

	it('a line that is corrected before a server has answered stays as well', async () => {
		const [page] = pages;
		answers.set(page.id, ['one\ntwo']);
		await read([page]);
		serve(async () => {
			correct(page, 1);
			return [block('new')];
		});
		await read([page]);
		expect(textOf(page)).toBe('one CORRECTED');
		expect(reading.setbackOf(page)).toEqual({ why: 'corrected' });
		edits.undo(page);
		expect(textOf(page)).toBe('one two');
	});

	it('a correction elsewhere on the page is kept when a region of it comes to nothing', async () => {
		const [page] = pages;
		answers.set(page.id, ['one\ntwo\nthree\nfour\nfive']);
		await read([page]);
		placeWords(page);
		vi.spyOn(engine.blocks, 'readRegion').mockImplementation(async () => {
			correct(page);
			reading.stop();
		});
		reading.readRegion(page, { x: 0, y: 320, w: 1000, h: 100 });
		await idle();
		expect(textOf(page)).toBe('CORRECTED two three four five');
		expect(reading.setbackOf(page)).toEqual({ why: 'stopped' });
		expect(page.groups).toHaveLength(1);
		edits.undo(page);
		expect(textOf(page)).toBe('one two three four five');
	});

	it('only a correction of what it takes the place of keeps a region or a line from being read', async () => {
		const [, page] = pages;
		answers.set(page.id, ['one\ntwo\nthree\nfour\nfive', '3', '3 again', '3 at last', 'no more']);
		await read([page]);
		placeWords(page);
		answers.set('R1/1', ['one', 'again', 'and again', 'and once more']);
		const third = () => page.lines.find(({ text }) => text.startsWith('3'))!;
		const region = { x: 0, y: 320, w: 1000, h: 100 };
		const outcome = async (what: () => void) => {
			meanwhile(what);
			await read([pages[0]]);
			vi.mocked(engine.blocks.readDocument).mockRestore();
			return [reading.setbackOf(page)?.why, page.lines.filter(isEdited).length];
		};
		const isEdited = ({ edited }: { edited?: boolean }) => edited;
		// The last line is corrected while the region waits, which lies elsewhere.
		const last = () => page.lines.find(({ text }) => text === 'five')!;
		expect(
			await outcome(() => {
				reading.readRegion(page, region);
				edits.write(page, last(), 'FIVE');
			}),
		).toEqual([undefined, 1]);
		expect(third().text).toBe('3');
		// One that is read again in its box, too.
		third().bbox = { ...region, confidence: 1 };
		expect(
			await outcome(() => {
				reading.readLine(page, third());
				edits.write(page, page.lines[0], 'ONE');
			}),
		).toEqual([undefined, 2]);
		// But not when it is the one that is corrected.
		third().bbox = { ...region, confidence: 1 };
		expect(
			await outcome(() => {
				reading.readLine(page, third());
				edits.write(page, third(), '3 BY HAND');
			}),
		).toEqual(['corrected', 3]);
	});

	it('a correction of the new text stays, though the engine breaks down after it', async () => {
		const [page] = pages;
		answers.set(page.id, ['the former']);
		await read([page]);
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (id, stop) => {
			await readDocument(id, stop);
			if (id === page.id) correct(page);
		});
		answers.set(page.id, [full, 'a second time']);
		answers.set('R1/2', ['the next']);
		await read(pages.slice(0, 2));
		expect(textOf(page)).toBe('CORRECTED');
		expect(reading.statusOf(page)).toBe('partly');
		expect(textOf(pages[1])).toBe('the next');
	});

	it.each(['a server', 'the line models'])(
		'without a picture of it there is nothing for %s to read',
		async (which) => {
			const ask = vi.fn(async () => [block('new')]);
			serve(ask);
			vi.spyOn(library, 'picture').mockResolvedValue(null);
			if (which === 'the line models') Object.assign(engine, { gives: 'lines', served: null });
			const add = vi.spyOn(engine.lines, 'addImage');
			pages[0].imageError = 'no such picture';
			await read(pages.slice(0, 1));
			expect([ask, add].map(({ mock }) => mock.calls.length)).toEqual([0, 0]);
			expect(pages[0].failure).toEqual({ detail: 'no such picture' });
		},
	);

	it.each(['a server', 'the line models'])(
		'stopped before its picture is there, %s get none',
		async (which) => {
			const ask = vi.fn(async () => [block('new')]);
			if (which === 'a server') serve(ask);
			else {
				engine.gives = 'lines';
				vi.spyOn(engine.lines, 'addImage').mockImplementation(ask);
			}
			const picture = Promise.withResolvers<Blob>();
			vi.spyOn(library, 'picture').mockReturnValue(picture.promise);
			reading.readPages(pages.slice(0, 1));
			await vi.waitUntil(() => reading.pages.length > 0);
			await Promise.resolve();
			reading.stop();
			picture.resolve(new Blob());
			await idle();
			expect(ask).not.toHaveBeenCalled();
		},
	);
});

describe('a note in the margin', () => {
	const text = { ...BLOCK, box: [0.1, 0.1, 0.8, 0.9], lines: ['the text'] } satisfies Block;
	const note = { ...BLOCK, box: [0.82, 0.3, 0.98, 0.4], lines: ['Olof Persson'] } satisfies Block;
	const kinds = (page: ImageDocument) =>
		page.groups.map(({ blockClass, name }) => [blockClass, name]);
	/** Have the page reader find both on the page, or what is given. */
	const find = (blocks: readonly Block[] = [text, note], status: PageRead['status'] = 'done') =>
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (id) => {
			const page = library.page(id)!;
			const [{ rect, whole, replaces }] = rereadPlan(page, size);
			const made = beginRead(page, rect, whole, replaces, { model: 'model' });
			applyBlocks(page, made.id, blocks);
			finishRead(page, made.id, { status });
		});

	it('is called so when the page has been read, in the order of the model', async () => {
		const [page] = pages;
		find([note, text]);
		await read([page]);
		expect(kinds(page)).toEqual([
			['Marginalia', 'Marginalia 1'],
			['Text', 'Text 2'],
		]);
		expect(page.groups[0].kindByHand).toBeUndefined();
	});

	it('is taken out of the text that Swemotron-HTR wrote it into', async () => {
		const [page] = pages;
		const lines = Array.from({ length: 12 }, (_, i) => `Rad ${'abcdefghijkl'[i]} av texten`);
		lines.splice(6, 0, 'Olof Persson');
		const reader = find([{ ...text, box: [0, 0, 1, 1], lines }]);
		const write = reader.getMockImplementation()!;
		reader.mockImplementation(async (id, ...rest) => {
			await write(id, ...rest);
			library.page(id)!.lines.forEach((line, i) => {
				const isNote = line.text === 'Olof Persson';
				const bbox = { x: isNote ? 0 : 40, y: 5 * (i > 5 ? i - 1 : i), w: isNote ? 20 : 60, h: 4 };
				line.words = [{ text: line.text, bbox }];
			});
		});
		const regions = () => page.groups.map(({ name, lineIds }) => [name, lineIds.length]);
		await read([page]);
		expect(regions()).toEqual([['Text 1', 13]]);

		engine.model = { id: 'page-reader' };
		await read([page]);
		engine.model = null;
		expect(regions().map(([, lines]) => lines)).toEqual([5, 1, 7]);
		expect(page.groups[1].blockClass).toBe('Marginalia');
		expect(new Set(page.groups.map(({ id }) => id)).size).toBe(3);
	});

	it('is what a person says it is from then on, though the page beside it is read', async () => {
		const [page] = pages;
		find();
		await read([page]);
		edits.setKind(page, page.groups[1], 'Text');
		answers.set(page.id, ['something else']);
		reading.readRegion(page, { x: 100, y: 920, w: 600, h: 60 });
		await vi.waitUntil(() => !reading.busy);
		expect(page.groups).toHaveLength(3);
		const said = page.groups.find(({ id }) => id === 'group-2');
		expect(said).toMatchObject({ blockClass: 'Text', kindByHand: true });
	});

	it('is called so when it is read alone, and what stood on the page is left as it was', async () => {
		const [page] = pages;
		find();
		await read([page]);
		// As a page has it that was read before the app knew of notes.
		Object.assign(page.groups[1], { blockClass: 'Text', name: 'Text 2' });
		answers.set(page.id, ['Anders Olsson']);
		reading.readRegion(page, { x: 820, y: 600, w: 160, h: 80 });
		await vi.waitUntil(() => !reading.busy);
		const kindOf = (words: string) => {
			const line = page.lines.find((line) => line.text === words)!;
			return page.groups.find(({ lineIds }) => lineIds.includes(line.id))!.blockClass;
		};
		expect([kindOf('Olof Persson'), kindOf('Anders Olsson')]).toEqual(['Text', 'Marginalia']);
	});

	it('goes with the text of its reading when that is taken back', async () => {
		const [page] = pages;
		find([text]);
		await read([page]);
		find();
		await read([page]);
		expect(page.groups.map(({ blockClass }) => blockClass)).toEqual(['Text', 'Marginalia']);
		edits.undo(page);
		expect(page.groups.map(({ blockClass }) => blockClass)).toEqual(['Text']);
	});
});

describe('the line models', () => {
	const { lines } = engine;
	const rect = { x: 0, y: 0, w: 100, h: 100 };
	const found = [{ ...rect, confidence: 1 }];
	/** Has them come to the end of what they are at. */
	let finish: () => void;
	const idle = () => vi.waitUntil(() => !reading.busy);

	beforeEach(() => {
		engine.gives = 'lines';
		vi.spyOn(library, 'picture').mockResolvedValue(new Blob());
		vi.spyOn(lines, 'whenIdle').mockImplementation(() => new Promise((done) => (finish = done)));
		let regions = 0;
		lines.transcribeRegion.mockImplementation(() => `region-${++regions}`);
		return () => {
			engine.gives = 'blocks';
			lines.transcribeRegion.mockReset();
		};
	});
	/** Have them begin with a page, on which they find two regions. */
	async function begin(...which: ImageDocument[]) {
		reading.readPages(which);
		await vi.waitUntil(() => lines.run.mock.calls.length > 0);
		const regions = [0, 200].map((y) => ({ ...rect, y, label: 'Text', confidence: 1 }));
		lines.onLayoutDetected(which[0].id, regions);
	}

	it('have a note in the margin called so, and read before the paragraph beside it', async () => {
		const [page] = pages;
		reading.readPages([page]);
		await vi.waitUntil(() => lines.run.mock.calls.length > 0);
		const region = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
		const regions = [
			region(100, 50, 680, 400),
			region(100, 480, 680, 400),
			region(800, 500, 180, 90),
		].map((rect) => ({ ...rect, label: 'text_region', confidence: 0.93 }));
		lines.onLayoutDetected(page.id, regions);
		for (const [i, text] of ['first', 'second', 'Olof Persson'].entries()) {
			const [id] = lines.onRegionDetected(page.id, `region-${i + 1}`, 0, found);
			lines.onLineComplete(page.id, id, { text, confidence: 0.9 });
		}
		finish();
		await idle();
		expect(page.groups.map(({ blockClass, name }) => [blockClass, name])).toEqual([
			[undefined, 'text_region (93%)'],
			['Marginalia', 'Marginalia 3'],
			[undefined, 'text_region (93%)'],
		]);
	});

	it('leave a region that is removed while they are at its page', async () => {
		const [page, other] = pages;
		other.groups = [{ id: 'group-1', name: 'Text', lineIds: [], collapsed: false }];
		await begin(page);
		expect(page.groups.map(({ id }) => id)).toEqual(['group-1', 'group-2']);
		reading.remove(other, other.groups[0]);
		expect(lines.cancelRegion).not.toHaveBeenCalled();
		reading.remove(page, page.groups[0]);
		expect(lines.cancelRegion).toHaveBeenCalledExactlyOnceWith('region-1');
		finish();
		await idle();
	});

	it('are stopped with the page that they are at, not with one that waits', async () => {
		const other = library.addArchive({ id: 'R2', title: '', pages: [{ number: 1, size }] });
		await begin(pages[0], ...other.pages);
		reading.leave(other);
		expect(lines.stopAll).not.toHaveBeenCalled();
		reading.stop();
		expect(lines.stopAll).toHaveBeenCalledOnce();
		finish();
		await idle();
		library.remove('R2');
	});

	it('give a line its words and its outline as lists that nothing changes', async () => {
		const [page] = pages;
		await begin(page);
		const polygon = [
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 100, y: 40 },
		];
		const [id] = lines.onRegionDetected(page.id, 'region-1', 0, [{ ...found[0], polygon }]);
		lines.onLineComplete(page.id, id, { text: 'ett två', confidence: 0.9, words: [0.9, 0.8] });
		const [{ words, bbox }] = page.lines;
		expect(words).toMatchObject([{ certainty: 0.9 }, { certainty: 0.8 }]);
		expect(bbox.polygon).toEqual(polygon);
		expect([words, bbox.polygon].map((list) => Object.isFrozen(list))).toEqual([true, true]);
		finish();
		await idle();
	});

	it('tell nothing more of a page that they are done with', async () => {
		await begin(pages[0]);
		finish();
		await idle();
		lines.onLayoutDetected(pages[0].id, [{ ...rect, label: 'Text', confidence: 1 }]);
		expect(pages[0].groups).toHaveLength(2);
	});

	it('have their region on the page while they read it, where others have it only asked for', async () => {
		const [page, other] = pages;
		reading.readRegion(page, rect);
		await vi.waitUntil(() => lines.transcribeRegion.mock.calls.length > 0);
		reading.readRegion(other, rect);
		expect([page, other].map((each) => reading.pendingOn(each))).toEqual([[], [rect]]);
		expect(page.groups).toMatchObject([{ rect, drawn: true }]);
		finish();
		await vi.waitUntil(() => lines.transcribeRegion.mock.calls.length > 1);
		finish();
		await idle();
	});

	it.each([
		['no line can be read again has its former text still', 'no memory', 'one'],
		['the lines are empty now has none', undefined, ''],
	])('a page of which %s', async (_, failed, text) => {
		const [page] = pages;
		engine.gives = 'blocks';
		answers.set(page.id, ['one']);
		await read([page]);
		engine.gives = 'lines';
		Object.assign(page.groups[0], { rect, reader: undefined });
		reading.readPages([page]);
		await vi.waitUntil(() => lines.transcribeRegion.mock.calls.length > 0);
		const [id] = lines.onRegionDetected(page.id, 'region-1', 0, found);
		lines.onLineComplete(page.id, id, { text: '', confidence: 0, failed });
		finish();
		await idle();
		expect(textOf(page)).toBe(text);
		const setback = failed && { why: 'failed', failure: { detail: failed } };
		expect(reading.setbackOf(page)).toEqual(setback);
	});
});

describe('how long a page has taken', () => {
	beforeEach(() => {
		notePace.mockReset();
		Object.assign(engine, { model: { id: 'page-reader' }, fit: { on: 'card' } });
		return () => void Object.assign(engine, { model: null, fit: null });
	});

	/** Have the reading of a page take so long. */
	function takes(ms: number): void {
		let now = 1000;
		vi.spyOn(performance, 'now').mockImplementation(() => now);
		const { readDocument } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation((id, stop) => {
			now += ms;
			return readDocument(id, stop);
		});
	}

	it('is noted for the model that read it here', async () => {
		takes(3000);
		answers.set(pages[0].id, ['a page']);
		await read([pages[0]]);
		expect(notePace).toHaveBeenCalledExactlyOnceWith('page-reader', 'card', 3000);
	});

	it('says nothing where a server read it, or it came to nothing', async () => {
		takes(3000);
		engine.model = null;
		answers.set(pages[0].id, ['a page']);
		answers.set(pages[1].id, [{ detail: 'no picture' }]);
		await read([pages[0]]);
		engine.model = { id: 'page-reader' };
		await read([pages[1]]);
		expect(notePace).not.toHaveBeenCalled();
	});

	it('says nothing where nothing is known of the computer', async () => {
		engine.fit = null;
		answers.set(pages[0].id, ['a page']);
		await read([pages[0]]);
		expect(textOf(pages[0])).toBe('a page');
		expect(notePace).not.toHaveBeenCalled();
	});

	it('nor where it was read smaller than it is', async () => {
		const rect = { x: 0, y: 0, w: 1000, h: 1000 };
		reading.readSmaller(pages[0], { rect, whole: true, fitSide: 800 } as PageRead);
		await vi.waitUntil(() => !reading.busy);
		expect(engine.blocks.readScaledDown).toHaveBeenCalled();
		expect(notePace).not.toHaveBeenCalled();
	});

	it('nor where that was a part of it, or nothing stands on it', async () => {
		const [page, other] = pages;
		answers.set(page.id, ['a region']);
		reading.readRegion(page, { x: 0, y: 0, w: 500, h: 500 });
		await vi.waitUntil(() => !reading.busy);
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (id) => {
			library.page(id)!.nothingFound = true;
		});
		await read([other]);
		expect(notePace).not.toHaveBeenCalled();
	});

	it('nor where it was stopped', async () => {
		const [page] = pages;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (id) => {
			answers.set(id, ['half a page']);
			answerFor(id, { rect: { x: 0, y: 0, w: 1000, h: 1000 }, whole: true, replaces: [] });
			reading.stop();
		});
		await read([page]);
		expect(notePace).not.toHaveBeenCalled();
	});
});

describe('what is told of a page while it is read', () => {
	const region = { x: 0, y: 320, w: 1000, h: 100 };
	const { readDocument, readRegion } = engine.blocks;
	/** What is told of each page, as often as it is asked for. */
	let told: unknown[][];
	const looked = { spot: [1, 1], at: Float32Array.of(1, 2, 1) };
	const note = (tell: (page: ImageDocument) => unknown) =>
		told.push(pages.slice(0, 2).map((page) => tell(page)));

	beforeEach(() => {
		told = [];
		vi.spyOn(engine.blocks, 'underWay').mockImplementation((id) => {
			const read = library.page(id)?.reads?.find(({ status }) => status === 'reading');
			return read && { readId: read.id, looked: [looked] };
		});
		return () => void Object.assign(engine, { id: '' });
	});

	it('is that a server is too busy for it, until it begins to write', async () => {
		const [page] = pages;
		Object.assign(engine, { id: 'endpoint', serverIsBusy: true });
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (id) => {
			const { id: now } = beginRead(page, { x: 0, y: 0, w: 1000, h: 1000 }, true, [], {
				model: 'model',
			});
			told.push([reading.stepOf(page), reading.howFar]);
			// It is too busy for another page then.
			applyBlocks(page, now, [{ ...BLOCK, lines: [id] }]);
			told.push([reading.stepOf(page), reading.howFar]);
			finishRead(page, now, { status: 'done' });
		});
		try {
			await read([page]);
		} finally {
			engine.serverIsBusy = false;
		}
		expect(told).toEqual([
			['The server cannot read right now, and is asked again soon', 'Waits for the server'],
			[t('reader.readStep.write'), t('page.status.reading')],
		]);
	});

	it.each([
		['page', () => reading.readPage(pages[0], true), 'Looking at the page'],
		[
			'region',
			() => reading.readRegion(pages[0], { x: 0, y: 0, w: 100, h: 100 }),
			'Looking at the region',
		],
	])('is that the model looks at the %s, where that is what it reads', async (_, ask, said) => {
		Object.assign(engine.blocks.client, { state: { step: 'vision' } });
		const look = async () => void told.push([reading.stepOf(pages[0])]);
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(look);
		vi.spyOn(engine.blocks, 'readRegion').mockImplementation(look);
		ask();
		await vi.waitUntil(() => !reading.busy);
		Object.assign(engine.blocks.client, { state: {} });
		expect(told).toEqual([[said]]);
	});

	it('is whether a server has begun to write it, whatever text it had before', async () => {
		const [page] = pages;
		engine.id = 'endpoint';
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (id) => {
			const step = (of: ImageDocument) => reading.stepOf(of);
			const { id: now } = beginRead(page, { x: 0, y: 0, w: 1000, h: 1000 }, true, [], {
				model: 'model',
			});
			note(step);
			applyBlocks(page, now, [{ ...BLOCK, lines: [id] }]);
			note(step);
			note((of) => reading.lookedOn(of));
			finishRead(page, now, { status: 'done' });
		});
		await read([page]);
		const [begun, writes] = [t('read.step.server'), t('reader.readStep.write')];
		const once = [
			[begun, null],
			[writes, null],
			[[looked], []],
		];
		expect(told).toEqual(once);
		await read([page]);
		expect(told).toEqual([...once, ...once]);
	});

	it('is how much of it the model has taken in, and how long the rest will take', async () => {
		const [page] = pages;
		const { state } = engine.blocks.client;
		const now = vi.spyOn(Date, 'now').mockReturnValue(100_000);
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async () => {
			const tell = () => note((of) => reading.takenIn(of));
			Object.assign(state, { step: 'vision', since: 100_000, progress: undefined });
			tell();
			// A quarter in half a minute.
			now.mockReturnValue(130_000);
			state.progress = 25;
			tell();
			Object.assign(state, { step: 'decode', progress: undefined });
			tell();
		});
		await read([page]);
		now.mockRestore();
		expect(told).toEqual([
			[null, null],
			[{ share: 0.25, left: 90_000 }, null],
			[null, null],
		]);
	});

	it('is what it came to before, unless all of it is read again', async () => {
		const [page] = pages;
		for (const { id } of pages) answers.set(id, ['one\ntwo\nthree\nfour', 'a region', 'again']);
		await read(pages.slice(0, 2));
		placeWords(page);
		const tell = (of: ImageDocument) => [reading.resultOf(of), reading.pendingOn(of)];
		vi.spyOn(engine.blocks, 'readRegion').mockImplementation((id, rect, stop) => {
			note(tell);
			return readRegion(id, rect, stop);
		});
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation((id, stop) => {
			note(tell);
			return readDocument(id, stop);
		});
		reading.readRegion(page, region);
		await vi.waitUntil(() => !reading.busy);
		await read([page]);
		expect(told).toEqual([
			[
				['read', [region]],
				['read', []],
			],
			[
				[null, []],
				['read', []],
			],
		]);
	});
});

describe('a page that is too large for the graphics card', () => {
	const failure = { detail: 'too large' };
	const { readScaledDown } = engine.blocks;

	it('is read at the size that fits when the person wants that, and has its text till then', async () => {
		const [page] = pages;
		answers.set(page.id, ['the former', failure]);
		await read([page]);
		const { readDocument } = engine.blocks;
		vi.spyOn(engine.blocks, 'readDocument').mockImplementation(async (id, stop) => {
			await readDocument(id, stop);
			page.reads![0].fitSide = 800;
		});
		await read([page]);
		expect(textOf(page)).toBe('the former');
		const { tooLarge, ...rest } = reading.setbackOf(page)!;
		expect(rest).toEqual({ why: 'failed', failure });
		expect(tooLarge).toMatchObject({ fitSide: 800, whole: true });
		reading.readSmaller(page, tooLarge!);
		await vi.waitUntil(() => !reading.busy);
		expect(readScaledDown).toHaveBeenCalledExactlyOnceWith(page.id, tooLarge, expect.anything());
		expect(reading.lastRegion(page)).toBeUndefined();
	});

	it('may be a region of one', async () => {
		const [page] = pages;
		const rect = { x: 0, y: 0, w: 1000, h: 500 };
		reading.readSmaller(page, { rect, whole: false, fitSide: 800 } as PageRead);
		await vi.waitUntil(() => !reading.busy);
		expect(readScaledDown).toHaveBeenCalledOnce();
		expect(reading.lastRegion(page)).toEqual({ rect });
	});

	it('says nothing of a size where it failed for another reason', async () => {
		const [page] = pages;
		answers.set(page.id, ['the former', failure]);
		await read([page]);
		await read([page]);
		expect(reading.setbackOf(page)).toEqual({ why: 'failed', failure });
	});
});
