// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const { said, opened } = vi.hoisted(() => ({
	said: [] as { description: string; action: { onClick: () => void } }[],
	opened: [] as unknown[],
}));
vi.mock('@ui-kit/core/toast', () => ({
	toast: (_: string, about: (typeof said)[number]) => void said.push(about),
}));
vi.mock('@tauri-apps/api/core', () => ({
	invoke: async (command: string, given: object) => void opened.push([command, given]),
}));
vi.mock('#lib/version.ts', () => ({
	VERSION: '0.9.1',
	RELEASES: 'https://github.example/releases',
}));

const HOUR = 3_600_000;
/** What GitHub says is the newest one. */
let tag: unknown;
let asked: { url: string; init: RequestInit }[];
let isAway: boolean;
let storage: Map<string, string>;

/** The app is started anew. */
async function start() {
	vi.clearAllTimers();
	vi.resetModules();
	const { newer } = await import('./newer.svelte.ts');
	newer.start();
	await vi.advanceTimersByTimeAsync(0);
	return newer;
}

beforeEach(() => {
	vi.useFakeTimers({ now: new Date('2027-01-10T08:00') });
	[tag, asked, isAway, storage] = ['v0.10.0', [], false, new Map()];
	said.length = 0;
	opened.length = 0;
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => void storage.set(key, value),
	});
	vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
		if (isAway) throw new TypeError('Failed to fetch');
		asked.push({ url, init });
		return Response.json({ tag_name: tag, html_url: 'https://evil.example' });
	});
	return () => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	};
});

it('tells of a newer version once, and leads to its page', async () => {
	expect((await start()).version).toBe('0.10.0');
	expect(said).toHaveLength(1);
	expect(said[0]!.description).toContain('0.10.0');
	said[0]!.action.onClick();
	const url = 'https://github.example/releases/tag/v0.10.0';
	expect(opened).toEqual([['plugin:opener|open_url', { url }]]);
	// It can still be found afterwards.
	expect((await start()).version).toBe('0.10.0');
	expect(said).toHaveLength(1);
	tag = 'v1.0.0';
	await vi.advanceTimersByTimeAsync(25 * HOUR);
	expect(said).toHaveLength(2);
});

it('asks once a day, also when it is started more often or left open', async () => {
	await start();
	await start();
	expect(asked).toHaveLength(1);
	await vi.advanceTimersByTimeAsync(23 * HOUR);
	expect(asked).toHaveLength(1);
	await vi.advanceTimersByTimeAsync(2 * HOUR);
	expect(asked).toHaveLength(2);
	expect(asked[0]!.init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
});

it('asks nothing where the person does not want it', async () => {
	const newer = await start();
	newer.isOn = false;
	expect(newer.version).toBeNull();
	await vi.advanceTimersByTimeAsync(48 * HOUR);
	expect((await start()).isOn).toBe(false);
	expect(asked).toHaveLength(1);
});

it('is silent without a network, and asks when there is one', async () => {
	isAway = true;
	const newer = await start();
	expect([newer.version, said]).toEqual([null, []]);
	isAway = false;
	await vi.advanceTimersByTimeAsync(HOUR);
	expect(newer.version).toBe('0.10.0');
});

it.each([
	'v0.9.1',
	'v0.9.0',
	'v0.8.99',
	'0.10.0',
	'v1.0.0-rc.1',
	'v1.0.0/../../../evil',
	'v1.0.0\n',
	['v1.0.0'],
	undefined,
])('takes nothing else for a newer version: %j', async (other) => {
	tag = other;
	expect((await start()).version).toBeNull();
	expect(said).toEqual([]);
});

it('takes nothing else from what was kept either', async () => {
	storage.set('ra-atr-newer', JSON.stringify({ askedAt: Date.now(), found: '9.9.9/../evil' }));
	expect((await start()).version).toBeNull();
});
