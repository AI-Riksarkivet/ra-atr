// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const page = new EventTarget();
const { signal } = new AbortController();
/** Whether that has come, once all that waits for nothing has had its turn. */
async function hasCome(what: Promise<void>): Promise<boolean> {
	let isHere = false;
	void what.then(() => (isHere = true));
	await vi.advanceTimersByTimeAsync(0);
	return isHere;
}
let windowStays: (typeof import('./closing.ts'))['windowStays'];

beforeEach(async () => {
	vi.useFakeTimers();
	vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
	vi.resetModules();
	({ windowStays } = await import('./closing.ts'));
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it('is known at once as long as nobody closes the window', async () => {
	expect(await hasCome(windowStays(signal))).toBe(true);
});

it('is waited for once it closes, and is known again where the person stays', async () => {
	page.dispatchEvent(new Event('beforeunload'));
	const [one, other] = [windowStays(signal), windowStays(signal)];
	expect(await hasCome(one)).toBe(false);
	await vi.advanceTimersByTimeAsync(1000);
	expect([await hasCome(one), await hasCome(other)]).toEqual([true, true]);
	expect(await hasCome(windowStays(signal))).toBe(true);
});

it('keeps nobody waiting who has stopped the reading', async () => {
	page.dispatchEvent(new Event('beforeunload'));
	expect(await hasCome(windowStays(AbortSignal.abort()))).toBe(true);
});
