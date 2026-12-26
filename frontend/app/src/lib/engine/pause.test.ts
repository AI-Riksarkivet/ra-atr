// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pause, waitAfter } from './pause.ts';

it('the wait doubles with each try, up to five minutes', () => {
	const seconds = [1, 2, 3, 6, 7, 50].map((tries) => waitAfter(tries) / 1000);
	expect(seconds).toEqual([5, 10, 20, 160, 300, 300]);
});

describe('a pause', () => {
	let isOver: boolean;
	const browser = { window: new EventTarget(), document: new EventTarget() };

	beforeEach(() => {
		vi.useFakeTimers();
		isOver = false;
		vi.stubGlobal('window', browser.window);
		vi.stubGlobal('document', Object.assign(browser.document, { hidden: true }));
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	const begin = (signal = new AbortController().signal) =>
		void pause(60_000, signal).then(() => (isOver = true));
	const settle = () => vi.advanceTimersByTimeAsync(0);

	it('is over after its time', async () => {
		begin();
		await vi.advanceTimersByTimeAsync(59_999);
		expect(isOver).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		expect(isOver).toBe(true);
	});

	it('is over when the computer is in the network again, and listens to nothing then', async () => {
		const listen = vi.spyOn(browser.window, 'addEventListener');
		begin();
		browser.window.dispatchEvent(new Event('online'));
		await settle();
		expect(isOver).toBe(true);
		expect(vi.getTimerCount()).toBe(0);
		expect(listen.mock.lastCall![2]).toMatchObject({ signal: { aborted: true } });
	});

	it('is over when the person comes back to the window, and not when they leave it', async () => {
		begin();
		browser.document.dispatchEvent(new Event('visibilitychange'));
		await settle();
		expect(isOver).toBe(false);
		Object.assign(browser.document, { hidden: false });
		browser.document.dispatchEvent(new Event('visibilitychange'));
		await settle();
		expect(isOver).toBe(true);
	});

	it('is over when it is no use any more, also where that is known before', async () => {
		const given = new AbortController();
		begin(given.signal);
		given.abort();
		await settle();
		expect(isOver).toBe(true);
		isOver = false;
		begin(given.signal);
		await settle();
		expect(isOver).toBe(true);
	});
});
