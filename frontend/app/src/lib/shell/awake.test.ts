import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A lock as the browser gives it; it lets go of it by itself when the window is hidden. */
class Lock extends EventTarget {
	released = false;
	release = vi.fn(async () => {
		this.released = true;
		this.dispatchEvent(new Event('release'));
	});
}

let locks: Lock[];
const request = vi.fn<() => Promise<Lock>>();
const query = vi.fn<() => Promise<{ state: string }>>();
let page: EventTarget & { hidden: boolean };
const kept = new Map<string, string>();

/** The module as it starts in a browser, with what that has. */
async function start(browser: object = { wakeLock: { request }, permissions: { query } }) {
	vi.resetModules();
	vi.stubGlobal('navigator', browser);
	const module = await import('./awake.svelte.ts');
	await settled();
	return module;
}
const settled = () => new Promise((done) => setTimeout(done));

beforeEach(() => {
	locks = [];
	request.mockReset().mockImplementation(async () => {
		locks.push(new Lock());
		return locks.at(-1)!;
	});
	query.mockReset().mockResolvedValue({ state: 'granted' });
	page = Object.assign(new EventTarget(), { hidden: false });
	kept.clear();
	vi.stubGlobal('document', page);
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => kept.get(name) ?? null,
		setItem: (name: string, value: string) => kept.set(name, value),
		removeItem: (name: string) => kept.delete(name),
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
});

describe('a computer that is kept awake', () => {
	it('is so until that is over', async () => {
		const { awake } = await start();
		expect(awake.isOn).toBe(false);
		const end = awake.hold();
		await settled();
		expect(request).toHaveBeenCalledWith('screen');
		expect(awake.isOn).toBe(true);
		end();
		expect(locks[0].released).toBe(true);
		expect(awake.isOn).toBe(false);
	});

	it('is so again when the window comes back into sight, and once however often it is asked for', async () => {
		const { awake } = await start();
		const end = awake.hold();
		await settled();
		page.dispatchEvent(new Event('visibilitychange'));
		page.dispatchEvent(new Event('click'));
		await settled();
		expect(request).toHaveBeenCalledTimes(1);

		page.hidden = true;
		await locks[0].release();
		page.dispatchEvent(new Event('visibilitychange'));
		await settled();
		expect(awake.isOn).toBe(false);
		expect(request).toHaveBeenCalledTimes(1);

		page.hidden = false;
		page.dispatchEvent(new Event('visibilitychange'));
		page.dispatchEvent(new Event('visibilitychange'));
		await settled();
		expect(awake.isOn).toBe(true);
		expect(request).toHaveBeenCalledTimes(2);
		end();
		page.dispatchEvent(new Event('visibilitychange'));
		await settled();
		expect(request).toHaveBeenCalledTimes(2);
	});

	it.each(['click', 'keydown'])(
		'is so after a %s where the browser wants one first',
		async (press) => {
			request.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
			const { awake } = await start();
			awake.hold();
			await settled();
			expect(awake.isOn).toBe(false);
			page.dispatchEvent(new Event(press));
			await settled();
			expect(awake.isOn).toBe(true);
		},
	);

	it('stays so when the next work begins as the last one ends', async () => {
		const { awake } = await start();
		const end = awake.hold();
		await settled();
		// The browser takes its time to let go of a lock, and says so afterwards.
		locks[0].release.mockImplementation(async () => {
			await settled();
			locks[0].dispatchEvent(new Event('release'));
		});
		end();
		awake.hold();
		await settled();
		await settled();
		expect(locks).toHaveLength(2);
		expect(awake.isOn).toBe(true);
	});

	it('may sleep when that is over before the browser has answered', async () => {
		const { awake } = await start();
		awake.hold()();
		await settled();
		expect(locks[0].released).toBe(true);
		expect(awake.isOn).toBe(false);
	});
});

describe('what is in the way of that', () => {
	it('is nothing where the browser says nothing against it, or does not know the question', async () => {
		expect((await start()).awake.bar).toBeNull();
		query.mockResolvedValue({ state: 'prompt' });
		expect((await start()).awake.bar).toBeNull();
		query.mockRejectedValue(new TypeError());
		expect((await start()).awake.bar).toBeNull();
		expect((await start({ wakeLock: { request } })).awake.bar).toBeNull();
	});

	it('is a browser that cannot do it', async () => {
		const { awake } = await start({});
		expect(awake.bar).toBe('barred');
		const end = awake.hold();
		await settled();
		expect(awake.isOn).toBe(false);
		end();
	});

	it('is the page round the app, or the browser, and then neither is asked again', async () => {
		query.mockResolvedValue({ state: 'denied' });
		const window = {};
		vi.stubGlobal('self', window);
		vi.stubGlobal('parent', window);
		expect((await start()).awake.bar).toBe('barred');
		vi.stubGlobal('parent', {});
		const { awake } = await start();
		expect(awake.bar).toBe('framed');
		awake.hold();
		page.dispatchEvent(new Event('keydown'));
		await settled();
		expect(request).not.toHaveBeenCalled();
	});
});

it('the person says whether they want it, and that is kept', async () => {
	const { awake } = await start();
	expect(awake.wanted).toBe(true);
	awake.wanted = false;
	expect(awake.wanted).toBe(false);
	const next = (await start()).awake;
	expect(next.wanted).toBe(false);
	next.wanted = true;
	expect((await start()).awake.wanted).toBe(true);
});

it('a tab that works holds a lock, which others may hold too, until it is done', async () => {
	let isHeld = false;
	const lock = vi.fn(async (_: string, _how: object, held: () => Promise<void>) => {
		isHeld = true;
		await held();
		isHeld = false;
	});
	const { workOn } = await start({ locks: { request: lock } });
	const end = workOn();
	await settled();
	expect(isHeld).toBe(true);
	expect(lock.mock.calls[0][1]).toEqual({ mode: 'shared' });
	end();
	await settled();
	expect(isHeld).toBe(false);
	// A page that did not come over https has none.
	const without = await start({});
	expect(() => without.workOn()()).not.toThrow();
});
