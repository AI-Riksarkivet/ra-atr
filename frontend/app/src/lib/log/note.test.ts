import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note } from './note.ts';

/** The module as it starts in a window, or in a worker. */
async function start() {
	vi.resetModules();
	return import('./note.ts');
}

beforeEach(() => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('a note', () => {
	it('reaches all that listen, and the first one hears of those before it', async () => {
		const { note, onNote } = await start();
		note('info', 'app.open', 'The app was opened', { facts: { in: 'browser' }, took: 12.4 });
		const [first, second, late]: Note[][] = [[], [], []];
		const stop = onNote((noted) => first.push(noted));
		onNote((noted) => second.push(noted));
		note('error', 'app.fault', 'Something went wrong', { error: new TypeError('x is not there') });
		stop();
		onNote((noted) => late.push(noted));
		note('info', 'app.open', 'The app was opened');
		expect(first).toEqual([
			{
				at: expect.any(Number),
				level: 'info',
				name: 'app.open',
				what: 'The app was opened',
				facts: { in: 'browser' },
				took: 12,
			},
			expect.objectContaining({
				level: 'error',
				fault: expect.objectContaining({ type: 'TypeError', message: 'x is not there' }),
			}),
		]);
		expect([second.length, late.length]).toEqual([2, 1]);
	});

	it('of a trouble stands in the console, too', async () => {
		const { note } = await start();
		const error = new Error('off');
		note('info', 'app.open', 'The app was opened');
		note('warning', 'model.keep', 'A file could not be kept', { error });
		note('error', 'engine.fail', 'What reads has failed', { facts: { trouble: 'memory' } });
		expect(vi.mocked(console.warn).mock.calls).toEqual([['A file could not be kept.', '', error]]);
		expect(vi.mocked(console.error).mock.calls).toEqual([
			['What reads has failed.', { trouble: 'memory' }, ''],
		]);
	});
});

describe('what an error says', () => {
	it('is the message with those of its causes, and the kind that says the most', async () => {
		const { faultOf } = await start();
		const cause = Object.assign(new Error('Failed to fetch'), { name: 'TypeError' });
		const between = new Error('Failed to fetch', { cause });
		const fault = faultOf(new Error('The model did not come', { cause: between }));
		expect(fault.type).toBe('TypeError');
		expect(fault.message).toBe('The model did not come ← Failed to fetch');
	});

	it('does not go round where one is its own cause', async () => {
		const { faultOf } = await start();
		const error = new Error('again');
		error.cause = error;
		expect(faultOf(error)).toMatchObject({ type: 'Error', message: 'again' });
	});

	it('has the places in the program and not the message once more, as each browser writes them', async () => {
		const { faultOf } = await start();
		const chrome = Object.assign(new Error('no'), {
			stack:
				'Error: no\nwith two lines\n    at read (https://a.example/x.js:1:2)\n    at https://a.example/y.js:3:4',
		});
		expect(faultOf(chrome).stack).toBe(
			'at read (https://a.example/x.js:1:2)\nat https://a.example/y.js:3:4',
		);
		const safari = Object.assign(new Error('no'), {
			stack: 'read@https://a.example/x.js:1:2\nmodule code@https://a.example/y.js:3:4\n',
		});
		expect(faultOf(safari).stack).toBe(
			'read@https://a.example/x.js:1:2\nmodule code@https://a.example/y.js:3:4',
		);
		const long = Object.assign(new Error('no'), { stack: 'at f (x.js:1:1)\n'.repeat(40) });
		expect(faultOf(long).stack?.split('\n')).toHaveLength(12);
		expect(faultOf(Object.assign(new Error('no'), { stack: undefined }))).toEqual({
			type: 'Error',
			message: 'no',
		});
	});

	it('is no longer than it takes: a server may send back all that it was sent', async () => {
		const { faultOf } = await start();
		expect(faultOf(new Error('a'.repeat(5000))).message).toHaveLength(1000);
		expect(faultOf('a'.repeat(5000)).message).toHaveLength(1000);
	});

	it('is there of what is thrown and is no error', async () => {
		const { faultOf } = await start();
		expect(faultOf('nothing there')).toEqual({ type: 'Error', message: 'nothing there' });
	});
});

describe('a worker', () => {
	class StandIn extends EventTarget {
		says(data: unknown): void {
			this.dispatchEvent(Object.assign(new Event('message', { cancelable: true }), { data }));
		}
		breaks(what: object): void {
			this.dispatchEvent(Object.assign(new Event('error'), what));
		}
	}

	it('sends its notes to the page that has started it', async () => {
		vi.stubGlobal('WorkerGlobalScope', class {});
		const postMessage = vi.fn();
		vi.stubGlobal('postMessage', postMessage);
		const { note, onNote } = await start();
		const heard = vi.fn();
		onNote(heard);
		note('info', 'engine.start', 'A model was started');
		expect(postMessage.mock.calls).toEqual([
			[
				{
					noted: {
						at: expect.any(Number),
						level: 'info',
						name: 'engine.start',
						what: 'A model was started',
					},
				},
			],
		]);
		expect(heard).not.toHaveBeenCalled();
	});

	it('is overheard: its notes are the page’s, and its answers go where they went', async () => {
		const { onNote, overhear } = await start();
		const heard: Note[] = [];
		onNote((noted) => heard.push(noted));
		const worker = new StandIn();
		expect(overhear(worker as unknown as Worker, 'lines')).toBe(worker);
		const answers: unknown[] = [];
		worker.addEventListener('message', (e) => answers.push((e as MessageEvent).data));
		const noted = { at: 1, level: 'warning', name: 'page.words', what: 'No words' };
		worker.says({ noted });
		worker.says({ type: 'ready' });
		worker.says(undefined);
		expect(heard).toEqual([noted]);
		expect(answers).toEqual([{ type: 'ready' }, undefined]);
	});

	it('that breaks off is noted, with what it did', async () => {
		const { onNote, overhear } = await start();
		const heard: Note[] = [];
		onNote((noted) => heard.push(noted));
		const worker = new StandIn();
		overhear(worker as unknown as Worker, 'lines');
		worker.breaks({ message: 'out of memory', filename: 'https://a.example/w.js', lineno: 7 });
		vi.useFakeTimers();
		worker.breaks({});
		expect(heard).toHaveLength(1);
		vi.runAllTimers();
		vi.useRealTimers();
		expect(heard.map(({ name, facts, fault }) => [name, facts, fault?.message])).toEqual([
			['worker.fault', { worker: 'lines' }, 'out of memory (https://a.example/w.js:7)'],
			['worker.fault', { worker: 'lines' }, 'Its script did not load'],
		]);
	});
});
