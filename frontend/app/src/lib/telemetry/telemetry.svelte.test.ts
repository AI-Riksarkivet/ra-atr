import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note } from '#lib/log/note.ts';

const kept = new Map<string, string>();
/** Each time that sending began: where to, what was said of here, what was told, and whether it is over. */
const sendings: { endpoint: string; given: unknown; told: string[]; isOver: boolean }[] = [];
let page: EventTarget;
/** Loading what sends takes until this is settled. */
let loaded: Promise<unknown>;

vi.mock('$app/paths', () => ({ asset: (name: string) => `/${name}` }));

beforeEach(() => {
	kept.clear();
	sendings.length = 0;
	loaded = Promise.resolve();
	page = new EventTarget();
	vi.resetModules();
	vi.doMock('./about.ts', () => ({ aboutHere: (given: string) => given }));
	vi.doMock('./exporting.ts', async () => {
		await loaded;
		return {
			startExporting(endpoint: string, given: unknown) {
				const sending = { endpoint, given, told: [] as string[], isOver: false };
				sendings.push(sending);
				return {
					tell: ({ what }: Note) => sending.told.push(what),
					stop: () => (sending.isOver = true),
				};
			},
		};
	});
	vi.stubGlobal('window', page);
	vi.stubGlobal('location', { href: 'https://atr.example/viewer?volume=1' });
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => kept.get(name) ?? null,
		setItem: (name: string, value: string) => kept.set(name, value),
		removeItem: (name: string) => kept.delete(name),
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const json = (body: unknown) => Response.json(body);

/** A visit to the app where `telemetry.json` is answered so. */
async function visit(answer: () => Response | Promise<Response>) {
	const fetched = vi.fn(async (_: string) => answer());
	vi.stubGlobal('fetch', fetched);
	const [{ note, onNote }, { telemetry }] = await Promise.all([
		import('#lib/log/note.ts'),
		import('./telemetry.svelte.ts'),
	]);
	// The log, which hears it all before anybody else does.
	onNote(() => {});
	const say = (what: string) => note('info', 'app.open', what);
	const started = telemetry.start();
	say('opened');
	await started;
	return { telemetry, say, fetched };
}

const sent = () => vi.waitUntil(() => sendings.length > 0);

describe('where nobody has asked for it', () => {
	it.each([
		['as the app is delivered', () => json({})],
		['without the file', () => new Response('', { status: 404 })],
		[
			'where the app stands in for the file',
			() => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } }),
		],
		['without a network', () => Promise.reject(new TypeError('Failed to fetch'))],
	])('nothing is told, and nobody warned, %s', async (_, answer) => {
		const warned = vi.spyOn(console, 'warn');
		const { telemetry, fetched } = await visit(answer);
		expect(fetched.mock.calls).toEqual([['/telemetry.json']]);
		expect([telemetry.to, telemetry.isOn]).toEqual([null, false]);
		expect(warned).not.toHaveBeenCalled();
		expect(sendings).toEqual([]);
	});

	it.each([
		['is broken', () => new Response('{', { headers: { 'Content-Type': 'application/json' } })],
		['says something else', () => json({ endpoint: 4318 })],
		['names no address', () => json({ endpoint: 'http://' })],
		['names one that nothing can be sent to', () => json({ endpoint: 'grpc://collector:4317' })],
	])('whoever wrote a file that %s finds out why', async (_, answer) => {
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { telemetry } = await visit(answer);
		expect(telemetry.to).toBeNull();
		expect(warned.mock.calls.flat().join(' ')).toContain('telemetry.json');
	});
});

describe('where somebody has', () => {
	it('all is told from the first note on, each once', async () => {
		const loading = Promise.withResolvers<void>();
		loaded = loading.promise;
		const { telemetry, say } = await visit(() =>
			json({ endpoint: '/otlp', resourceAttributes: 'a=1' }),
		);
		say('while it is loaded');
		loading.resolve();
		await sent();
		say('later');
		expect(sendings).toEqual([
			{
				endpoint: 'https://atr.example/otlp',
				given: 'a=1',
				told: ['opened', 'while it is loaded', 'later'],
				isOver: false,
			},
		]);
		expect([telemetry.to, telemetry.isOn, telemetry.isSettled]).toEqual([
			'atr.example',
			true,
			false,
		]);
	});

	it.each([
		['https://collector.example:4318/', 'https://collector.example:4318', 'collector.example:4318'],
		['https://collector.example/a/', 'https://collector.example/a', 'collector.example'],
	])('at %s, too', async (endpoint, address, to) => {
		const { telemetry } = await visit(() => json({ endpoint }));
		await sent();
		expect([sendings[0].endpoint, telemetry.to]).toEqual([address, to]);
	});

	it('nothing is before a yes, where it is to be asked for; what was before it stays untold', async () => {
		const { telemetry, say } = await visit(() => json({ endpoint: '/otlp', askFirst: true }));
		say('before');
		expect([telemetry.isOn, telemetry.isSettled]).toEqual([false, false]);
		telemetry.isOn = true;
		await sent();
		say('after');
		// Said once more, it begins nothing anew.
		telemetry.isOn = true;
		expect(sendings).toMatchObject([{ told: ['after'], isOver: false }]);
		expect(telemetry.isSettled).toBe(true);

		vi.resetModules();
		const next = await visit(() => json({ endpoint: '/otlp', askFirst: true }));
		await vi.waitUntil(() => sendings.length > 1);
		expect([next.telemetry.isOn, sendings[1].told]).toEqual([true, ['opened']]);
	});

	it('a no ends it at once, and holds at the next visit', async () => {
		const { telemetry, say } = await visit(() => json({ endpoint: '/otlp' }));
		await sent();
		telemetry.isOn = false;
		await telemetry.settled;
		say('after');
		expect(sendings).toMatchObject([{ told: ['opened'], isOver: true }]);

		vi.resetModules();
		const next = await visit(() => json({ endpoint: '/otlp' }));
		next.say('something');
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(sendings).toHaveLength(1);
		// It can be taken back, and is told of where it can.
		expect([next.telemetry.to, next.telemetry.isOn]).toEqual(['atr.example', false]);
	});

	it('a no while it is loaded comes in time', async () => {
		const loading = Promise.withResolvers<void>();
		loaded = loading.promise;
		const { telemetry } = await visit(() => json({ endpoint: '/otlp' }));
		telemetry.isOn = false;
		loading.resolve();
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(sendings).toEqual([]);
	});

	it('what is said in another window holds here, too', async () => {
		const { telemetry, say } = await visit(() => json({ endpoint: '/otlp' }));
		await sent();
		const hear = (key: string) => page.dispatchEvent(Object.assign(new Event('storage'), { key }));
		let isSettled = false;
		void telemetry.settled.then(() => (isSettled = true));
		hear('ra-atr-locale');
		// All that was kept is thrown away: that is no answer.
		hear('ra-atr-telemetry');
		await Promise.resolve();
		expect([telemetry.isOn, isSettled]).toEqual([true, false]);
		kept.set('ra-atr-telemetry', 'no');
		hear('ra-atr-telemetry');
		await telemetry.settled;
		say('after');
		expect(telemetry.isOn).toBe(false);
		expect(sendings).toMatchObject([{ told: ['opened'], isOver: true }]);
	});

	it('a no holds for as long as the window is open where nothing can be kept', async () => {
		vi.stubGlobal('localStorage', {
			getItem: () => null,
			setItem() {
				throw new DOMException('Full', 'QuotaExceededError');
			},
		});
		const { telemetry } = await visit(() => json({ endpoint: '/otlp' }));
		await sent();
		telemetry.isOn = false;
		page.dispatchEvent(Object.assign(new Event('storage'), { key: 'ra-atr-log' }));
		expect(telemetry.isOn).toBe(false);
	});

	it('nobody is bothered when what sends it cannot be loaded, and nothing piles up', async () => {
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		loaded = Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
		loaded.catch(() => {});
		const { telemetry, say } = await visit(() => json({ endpoint: '/otlp' }));
		await vi.waitUntil(() => warned.mock.calls.length > 0);
		say('after');
		expect(sendings).toEqual([]);
		expect(() => (telemetry.isOn = false)).not.toThrow();
	});
});
