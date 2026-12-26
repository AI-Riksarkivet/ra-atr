import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note } from './note.ts';
import type { Visit } from './visits.ts';

const kept = new Map<string, string>();
const written = vi.fn((name: string, value: string) => void kept.set(name, value));
let page: EventTarget;
/** The locks that are held, each with what is done with it until it is over. */
const held = new Map<string, unknown>();

beforeEach(() => {
	kept.clear();
	held.clear();
	written.mockClear();
	page = new EventTarget();
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: 1000 });
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => kept.get(name) ?? null,
		setItem: written,
		removeItem: (name: string) => kept.delete(name),
	});
	vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
	vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
	vi.stubGlobal('navigator', {
		locks: {
			async request(name: string, work: () => unknown) {
				await Promise.resolve();
				held.set(name, true);
				await work();
				held.delete(name);
			},
			query: async () => ({ held: [...held.keys()].map((name) => ({ name })) }),
		},
	});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

/** The app as it starts in a window. */
async function start() {
	vi.resetModules();
	const [{ note }, { log, withNote }] = await Promise.all([
		import('./note.ts'),
		import('./log.svelte.ts'),
	]);
	log.start();
	return { note, log, withNote };
}
const stored = (): Visit[] => JSON.parse(kept.get('ra-atr-log') ?? '[]');
const doing = { what: 'read', engine: 'Swemotron-HTR' } as const;
const settled = () => new Promise((done) => setImmediate(done));

describe('the log', () => {
	it('has what is noted, this visit first and those before it after that', async () => {
		const first = await start();
		first.note('info', 'app.open', 'The app was opened');
		vi.advanceTimersByTime(1000);
		vi.setSystemTime(9000);
		const { note, log } = await start();
		note('info', 'app.open', 'The app was opened again');
		expect(log.visits.map(({ from, notes }) => [from, notes.map(({ what }) => what)])).toEqual([
			[9000, ['The app was opened again']],
			[1000, ['The app was opened']],
		]);
	});

	it('is written once a second at most, at once after a fault, and when the window is closed', async () => {
		const { note } = await start();
		for (const what of ['one', 'two', 'three']) note('info', 'app.open', what);
		expect(written).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1000);
		expect(written).toHaveBeenCalledOnce();
		expect(stored()[0].notes).toHaveLength(3);
		note('info', 'app.open', 'and one more');
		vi.advanceTimersByTime(1000);
		expect(written).toHaveBeenCalledTimes(2);
		note('error', 'app.fault', 'four');
		expect(stored()[0].notes).toHaveLength(5);
		note('info', 'app.open', 'five');
		page.dispatchEvent(new Event('pagehide'));
		expect(stored()[0].notes).toHaveLength(6);
		// Nothing is left to be written.
		const { length } = written.mock.calls;
		vi.advanceTimersByTime(5000);
		expect(written).toHaveBeenCalledTimes(length);
	});

	it('counts what went wrong in this visit', async () => {
		const { note, log } = await start();
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		note('info', 'app.open', 'one');
		note('warning', 'page.words', 'two');
		note('error', 'app.fault', 'three');
		expect(log.troubles).toBe(2);
	});

	it('is empty when the person has emptied it', async () => {
		const first = await start();
		first.note('error', 'app.fault', 'one');
		const { note, log } = await start();
		note('error', 'app.fault', 'two');
		log.clear();
		expect(log.visits.flatMap(({ notes }) => notes)).toEqual([]);
		expect(kept.size).toBe(0);
	});
});

describe('a note that is added', () => {
	const note = (what: string, more: Partial<Note> = {}): Note => ({
		at: 1,
		level: 'info',
		name: 'app.open',
		what,
		...more,
	});

	it('counts the last one up where it is the same, at another time and with another length', async () => {
		const { withNote } = await start();
		const once = withNote([note('a')], note('a', { at: 2, took: 5 }), 10);
		expect(once).toEqual([note('a', { at: 2, took: 5 })].map((each) => ({ ...each, times: 2 })));
		expect(withNote(once, note('a', { at: 3 }), 10)).toEqual([
			{ ...note('a', { at: 3 }), times: 3 },
		]);
		expect(withNote(once, note('b'), 10)).toHaveLength(2);
		const [no, yes] = ['no', 'yes'].map((message) => note('a', { fault: { type: 'E', message } }));
		expect(withNote([no], yes, 10)).toHaveLength(2);
		expect(withNote([no], { ...no, facts: { lines: 1 } }, 10)).toHaveLength(2);
	});

	it('takes the place of the first one that is no trouble, when there are enough', async () => {
		const { withNote } = await start();
		const [a, b, c] = [note('a', { level: 'error' }), note('b'), note('c')];
		expect(withNote([a, b, c], note('d'), 3)).toEqual([a, c, note('d')]);
		const faults = ['a', 'b'].map((what) => note(what, { level: 'error' }));
		expect(withNote(faults, note('c'), 2)).toEqual([faults[1], note('c')]);
	});
});

describe('a visit that ends without a word', () => {
	it('is known to the next one by what it was busy with, once', async () => {
		const first = await start();
		first.log.busyWith(doing);
		await settled();
		expect(stored()[0].doing).toEqual(doing);
		// The browser ran out of memory: nothing more came, and its lock went with it.
		held.clear();
		vi.setSystemTime(9000);
		const { log } = await start();
		expect(await log.brokenOff()).toEqual(doing);
		expect(log.visits.map(({ brokeOff }) => brokeOff)).toEqual([undefined, doing]);
		expect((await start()).log.visits[1].brokeOff).toEqual(doing);
		expect(await (await start()).log.brokenOff()).toBeNull();
	});

	it('is not one that was closed, or that was done', async () => {
		const first = await start();
		first.log.busyWith(doing);
		await settled();
		page.dispatchEvent(new Event('pagehide'));
		await settled();
		expect([stored()[0].doing, held.size]).toEqual([undefined, 0]);
		const end = first.log.busyWith(doing);
		await settled();
		expect(stored()[0].doing).toEqual(doing);
		end();
		await settled();
		expect([stored()[0].doing, held.size]).toEqual([undefined, 0]);
		expect(await (await start()).log.brokenOff()).toBeNull();
	});

	it('is not one that is still at work in another window', async () => {
		const first = await start();
		first.log.busyWith(doing);
		await settled();
		expect(await (await start()).log.brokenOff()).toBeNull();
	});

	it('is busy only once others can see that it is there', async () => {
		const { log } = await start();
		log.busyWith(doing);
		expect(stored()).toEqual([]);
	});

	it('is not busy any more with what was over before the browser had given it the lock', async () => {
		const { log } = await start();
		log.busyWith(doing)();
		await settled();
		page.dispatchEvent(new Event('pagehide'));
		expect(stored()[0].doing).toBeUndefined();
	});

	it('is the only one of the former visits that is said to have broken off', async () => {
		const first = await start();
		first.note('info', 'app.open', 'The app was opened');
		page.dispatchEvent(new Event('pagehide'));
		vi.setSystemTime(5000);
		const second = await start();
		second.log.busyWith(doing);
		await settled();
		held.clear();
		vi.setSystemTime(9000);
		const { log } = await start();
		await log.brokenOff();
		expect(log.visits.map(({ from, brokeOff }) => [from, brokeOff])).toEqual([
			[9000, undefined],
			[5000, doing],
			[1000, undefined],
		]);
	});

	it('is not looked for where the browser has no locks', async () => {
		vi.stubGlobal('navigator', {});
		const first = await start();
		const end = first.log.busyWith(doing);
		await settled();
		expect(stored()).toEqual([]);
		end();
		expect(await (await start()).log.brokenOff()).toBeNull();
	});
});
