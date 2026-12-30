/** Which window removes everything, and that it does so once. */
import { beforeEach, expect, it, vi } from 'vitest';

const { removeAll, letGo } = vi.hoisted(() => ({
	removeAll: vi.fn(async (_onwait: () => void) => {}),
	letGo: vi.fn(),
}));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('#lib/library/library.svelte.ts', () => ({ library: { letGo } }));
vi.mock('#lib/private-space.ts', () => ({ signed: (address: string) => address }));
vi.mock('#lib/remove-all.ts', () => ({ removeAll, emptyVisit: () => {} }));

/** Of the window, which outlives its page. */
let visit: Map<string, string>;
let channels: { onmessage?: () => void; postMessage: () => void }[];
const replace = vi.fn();

/** The window's page is loaded. */
async function load() {
	vi.resetModules();
	const { clearOut } = await import('./clear-out.svelte.ts');
	return clearOut;
}

beforeEach(() => {
	vi.clearAllMocks();
	visit = new Map();
	channels = [];
	vi.stubGlobal('sessionStorage', {
		getItem: (name: string) => visit.get(name) ?? null,
		setItem: (name: string, value: string) => visit.set(name, value),
		removeItem: (name: string) => visit.delete(name),
	});
	vi.stubGlobal('location', { replace });
	vi.stubGlobal('addEventListener', () => {});
	vi.stubGlobal(
		'BroadcastChannel',
		class {
			onmessage?: () => void;
			postMessage = vi.fn();
			constructor() {
				channels.push(this);
			}
		},
	);
	return () => vi.unstubAllGlobals();
});

it('the window where it was asked for removes everything once it is loaded again, and not a second time', async () => {
	const before = await load();
	expect(before.begin()).toBe(false);
	before.start();
	expect(channels[0].postMessage).toHaveBeenCalledOnce();
	expect(letGo).toHaveBeenCalledOnce();
	expect(replace).toHaveBeenCalledWith('/');
	expect(removeAll).not.toHaveBeenCalled();

	const after = await load();
	expect(after.begin()).toBe(true);
	await vi.waitFor(() => expect(after.phase).toBe('done'));
	expect(removeAll).toHaveBeenCalledOnce();

	expect((await load()).begin()).toBe(false);
	expect(removeAll).toHaveBeenCalledOnce();
});

it('another window lets go of what it has, and removes nothing', async () => {
	(await load()).begin();
	channels[0].onmessage!();
	expect(letGo).toHaveBeenCalledOnce();
	const after = await load();
	expect(after.begin()).toBe(true);
	expect(after.phase).toBe('done');
	expect(removeAll).not.toHaveBeenCalled();
});

it('what could not be removed is said, and can be tried again', async () => {
	visit.set('ra-atr-clear-out', 'remove');
	removeAll.mockRejectedValueOnce(new Error('In use'));
	const window = await load();
	window.begin();
	await vi.waitFor(() => expect(window.phase).toBe('failed'));
	expect(window.why).toBe('In use');
	await window.remove();
	expect(window.phase).toBe('done');
});
