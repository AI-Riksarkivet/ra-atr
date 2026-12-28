// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { pause } = vi.hoisted(() => ({ pause: vi.fn<(ms: number) => Promise<void>>() }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => `/ra-atr${path}` }));
vi.mock('#lib/engine/pause.ts', () => ({ pause, waitAfter: (tries: number) => tries * 1000 }));

const { isReachable, reachableAgain } = await import('./reach.ts');

/** Whether the app's site answers, each time that it is asked. */
let answers: (number | 'away')[];
const site = vi.fn(async (_address: string, _how: RequestInit) => {
	const answer = answers.shift() ?? 'away';
	if (answer === 'away') throw new TypeError('Failed to fetch');
	return new Response(null, { status: answer });
});

beforeEach(() => {
	vi.resetAllMocks();
	vi.stubGlobal('fetch', site);
	pause.mockResolvedValue();
});
afterEach(() => vi.unstubAllGlobals());

const staying = () => new AbortController().signal;

it('the app can be reached where its site answers anything at all, and not from the browser’s own copy', async () => {
	answers = [200, 401, 'away'];
	expect([await isReachable(), await isReachable(), await isReachable()]).toEqual([
		true,
		true,
		false,
	]);
	expect(site).toHaveBeenCalledWith('/ra-atr/', { method: 'HEAD', cache: 'no-store' });
});

it('it is reached again after it was away, and is asked less and less often', async () => {
	answers = ['away', 'away', 'away', 200];
	expect(await reachableAgain(staying())).toBe(true);
	expect(pause.mock.calls.map(([ms]) => ms)).toEqual([1000, 2000, 3000]);
});

it('where it was never away, something else is wrong: that would be so again and again', async () => {
	answers = [200];
	expect(await reachableAgain(staying())).toBe(false);
	expect(pause).not.toHaveBeenCalled();
});

it('nobody waits for it any more when the person has gone elsewhere', async () => {
	const left = new AbortController();
	answers = ['away', 200];
	pause.mockImplementation(async () => left.abort());
	expect(await reachableAgain(left.signal)).toBe(false);
	expect(site).toHaveBeenCalledTimes(1);
});
