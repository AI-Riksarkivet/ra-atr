import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenReaders, type Answer } from './open-readers.ts';
import { READER_NAME, type Wanted } from './wire.ts';

const NAME = 'aaaaaaaaaaaaaaaa';
const OTHER = 'bbbbbbbbbbbbbbbb';
const { signal: never } = new AbortController();
const line: Wanted = { line: 4 };

let readers: OpenReaders;
beforeEach(() => {
	vi.useFakeTimers();
	readers = new OpenReaders();
});
afterEach(() => {
	vi.useRealTimers();
});

const ask = (names = [NAME], shown?: Parameters<OpenReaders['ask']>[1], signal = never) =>
	readers.ask(names, shown, signal);
const show = (wanted = line, name = NAME, signal = never) => readers.show(name, wanted, signal);
/** What has come of it by now. */
async function by<T>(promise: Promise<T>): Promise<T | 'open' | Error> {
	const settled = promise.catch((error: Error) => error);
	await vi.advanceTimersByTimeAsync(0);
	return Promise.race([settled, Promise.resolve('open' as const)]);
}
const idOf = (answer: Answer): number => (answer && answer !== 'over' ? answer.id : -1);

it('gives every reader a name that nobody can guess', () => {
	const names = Array.from({ length: 100 }, () => readers.name());
	expect(new Set(names).size).toBe(100);
	for (const name of names) expect(name).toMatch(READER_NAME);
});

describe('a reader that asks', () => {
	it('is told at once what a model wants shown, and the model what came of it', async () => {
		const question = ask();
		expect(await by(question)).toBe('open');
		const wish = show();
		const order = await question;
		expect(order).toEqual({ id: 1, wanted: line });
		expect(await by(wish)).toBe('open');
		void ask([NAME], { id: 1, text: 'Line 4 is in view.' });
		expect(await wish).toEqual({ id: 1, text: 'Line 4 is in view.' });
		// Only the question that is open is still waited for.
		expect(vi.getTimerCount()).toBe(1);
	});

	it('hears after a while that nothing has come up', async () => {
		const question = ask();
		await vi.advanceTimersByTimeAsync(24_999);
		expect(await by(question)).toBe('open');
		await vi.advanceTimersByTimeAsync(1);
		expect(await question).toBeNull();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('asks no more where nobody hears the answer', async () => {
		const leaves = new AbortController();
		const question = ask([NAME], undefined, leaves.signal);
		leaves.abort();
		expect(await question).toBeNull();
		expect(vi.getTimerCount()).toBe(0);
		expect(await ask([NAME], undefined, leaves.signal)).toBeNull();
	});

	it('is told one thing after the other', async () => {
		const [first, second] = [show(), show({ find: ['ney'] })];
		const one = await ask();
		expect(one).toMatchObject({ wanted: line });
		const two = await ask([NAME], { id: idOf(one), text: 'one' });
		expect(two).toMatchObject({ wanted: { find: ['ney'] } });
		void ask([NAME], { id: idOf(two), text: 'two' });
		expect([(await first).text, (await second).text]).toEqual(['one', 'two']);
	});

	it('is told once more where the answer to it was lost', async () => {
		const wish = show();
		const order = await ask();
		expect(await ask()).toEqual(order);
		// What came of something else, or of what was given up, is nobody's answer.
		expect(await ask([NAME], { id: 99, text: 'other' })).toEqual(order);
		void ask([NAME], { id: idOf(order), text: 'done' });
		expect((await wish).text).toBe('done');
	});

	it('ends the question that it asked before, or in another place', async () => {
		const [before, now] = [ask(), ask()];
		expect(await before).toBe('over');
		expect(await by(now)).toBe('open');
		void show();
		expect(idOf(await now)).toBe(1);
	});

	it('goes by all of its names', async () => {
		void ask([NAME, OTHER]);
		const wish = show(line, OTHER);
		const order = await ask([NAME]);
		void ask([NAME], { id: idOf(order), text: 'done' });
		expect((await wish).text).toBe('done');
	});

	it('is told of what was wished for by a name that it gives only now', async () => {
		const wish = show(line, OTHER);
		void ask([NAME]);
		expect(await by(wish)).toBe('open');
		const order = await ask([NAME, OTHER]);
		expect(order).toMatchObject({ wanted: line });
		void ask([NAME, OTHER], { id: idOf(order), text: 'done' });
		expect((await wish).text).toBe('done');
	});

	it('is told of it as well where it has not asked by any name before', async () => {
		void show(line, OTHER);
		expect(await ask([NAME, OTHER])).toMatchObject({ wanted: line });
	});

	it('is one reader, whichever of its names it asked by in two places', async () => {
		const [one, other] = [ask([NAME]), ask([OTHER])];
		const both = ask([NAME, OTHER]);
		expect([await one, await other]).toEqual(['over', 'over']);
		expect(await by(both)).toBe('open');
	});
});

describe('a model that wants something shown', () => {
	it('waits for a reader that is only being opened, and not for one that is closed', async () => {
		const early = show();
		await vi.advanceTimersByTimeAsync(9000);
		expect(await ask()).toMatchObject({ wanted: line });
		const late = show(line, OTHER);
		const ended = expect(late).rejects.toThrow(/^No reader of that name answers/);
		await vi.advanceTimersByTimeAsync(10_000);
		await ended;
		// It is not shown when the reader comes after all.
		const question = ask([OTHER]);
		expect(await by(question)).toBe('open');
		void early.catch(() => {});
	});

	it('does not wait long for one that has asked before and does so no more', async () => {
		void ask();
		await vi.advanceTimersByTimeAsync(25_000);
		const ended = expect(show()).rejects.toThrow(/^No reader of that name answers/);
		await vi.advanceTimersByTimeAsync(10_000);
		await ended;
	});

	it.each([
		[line, 20_000],
		[{ scan: 12 }, 300_000],
		[{ side: 'left' } as const, 300_000],
	])('hears where the reader has it and says no more: %o', async (wanted, within) => {
		const wish = show(wanted);
		const ended = expect(wish).rejects.toThrow(/has not said since/);
		await ask();
		await vi.advanceTimersByTimeAsync(within - 1);
		expect(await by(wish)).toBe('open');
		await vi.advanceTimersByTimeAsync(1);
		await ended;
	});

	it('takes back its wish', async () => {
		const leaves = new AbortController();
		const wish = show(line, NAME, leaves.signal);
		const ended = expect(wish).rejects.toThrow('gone');
		leaves.abort(new Error('gone'));
		await ended;
		expect(await by(ask())).toBe('open');
	});
});

describe('what is kept', () => {
	it('is nothing of readers that ask no more', async () => {
		void ask();
		await vi.advanceTimersByTimeAsync(30_000);
		void ask([OTHER]);
		expect(readers.count).toBe(2);
		await vi.advanceTimersByTimeAsync(31_000);
		void ask([OTHER]);
		expect(readers.count).toBe(1);
	});

	it('is a reader for as long as it asks', async () => {
		void ask();
		await vi.advanceTimersByTimeAsync(40_000);
		const question = ask();
		await vi.advanceTimersByTimeAsync(21_000);
		void ask([OTHER]);
		void show();
		expect(await question).toMatchObject({ wanted: line });
	});

	it('is one that reads a scan for an order, however long that takes', async () => {
		const wish = show({ scan: 12 });
		const order = await ask();
		await vi.advanceTimersByTimeAsync(200_000);
		void ask([OTHER]);
		void ask([NAME], { id: idOf(order), text: 'done' });
		expect((await wish).text).toBe('done');
	});

	it('is not without end: one more reader than that is not told anything', async () => {
		const names = Array.from({ length: 2000 }, (_, i) => i.toString(16).padStart(16, '0'));
		for (const name of names) void ask([name]);
		expect(await ask([NAME])).toBe('over');
		await expect(show()).rejects.toThrow(/^No reader/);
		// Those that are known go on.
		expect(await by(ask([names[7]!]))).toBe('open');
	});
});
