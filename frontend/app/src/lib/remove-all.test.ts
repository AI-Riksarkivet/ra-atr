import { beforeEach, expect, it, vi } from 'vitest';
import { browserCaches, desktopFolder, PrivateFiles } from './stores.fixtures.ts';

const { isTauri, clearAllBrowsingData } = vi.hoisted(() => ({
	isTauri: vi.fn(() => false),
	clearAllBrowsingData: vi.fn(async () => {}),
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri }));
vi.mock('@tauri-apps/api/webview', () => ({ getCurrentWebview: () => ({ clearAllBrowsingData }) }));

let caches: ReturnType<typeof browserCaches>;
let files: PrivateFiles;
let databases: Set<string>;
/** Another window has a database open. */
let isOpen: boolean;

/** As a browser has it: what it keeps are its own properties. */
const storageOf = (...names: string[]) =>
	Object.assign(
		Object.create({
			removeItem(this: Record<string, string>, name: string) {
				delete this[name];
			},
		}) as Record<string, string>,
		Object.fromEntries(names.map((name) => [name, 'x'])),
	);

beforeEach(async () => {
	vi.resetModules();
	isTauri.mockReturnValue(false);
	clearAllBrowsingData.mockClear();
	caches = browserCaches();
	files = new PrivateFiles();
	databases = new Set(['ra-atr', 'htr-selfcheck', 'another']);
	isOpen = false;
	for (const name of ['htr-models-swedish-lion', 'another'])
		await (await caches.api.open(name)).put('https://model', new Response('x'));
	for (const name of ['htr-packs', 'nemotron-parse', 'another'])
		(await files.getDirectoryHandle(name, { create: true })).files.set(
			'weights',
			new Uint8Array(1),
		);
	vi.stubGlobal('caches', {
		...caches.api,
		delete: async (name: string) => caches.stored.delete(name),
	});
	vi.stubGlobal('navigator', { storage: { getDirectory: async () => files } });
	vi.stubGlobal('localStorage', storageOf('ra-atr-log', 'lejonet-locale', 'another'));
	vi.stubGlobal('sessionStorage', storageOf('ra-atr-claude-key', 'hf_token', 'another'));
	vi.stubGlobal('indexedDB', {
		databases: async () => [...databases].map((name) => ({ name })),
		deleteDatabase(name: string) {
			const request = { onsuccess: () => {}, onblocked: () => {} };
			setTimeout(() => {
				if (isOpen) request.onblocked();
				databases.delete(name);
				request.onsuccess();
			});
			return request;
		},
	});
	return () => vi.unstubAllGlobals();
});

it('leaves nothing of the app, and all that another app on the site has', async () => {
	const { emptyVisit, removeAll } = await import('./remove-all.ts');
	await removeAll();
	emptyVisit();
	expect([...databases]).toEqual(['another']);
	expect([...caches.stored.keys()]).toEqual(['another']);
	expect([...files.folders.keys()]).toEqual(['another']);
	expect(Object.keys(localStorage)).toEqual(['another']);
	expect(Object.keys(sessionStorage)).toEqual(['another']);
	expect(clearAllBrowsingData).not.toHaveBeenCalled();
});

it('says so where another window has to be closed first', async () => {
	isOpen = true;
	const { removeAll } = await import('./remove-all.ts');
	const onwait = vi.fn();
	await removeAll(onwait);
	expect(onwait).toHaveBeenCalled();
});

it('waits for a file that is being let go of, and says so where it is not', async () => {
	vi.useFakeTimers();
	const { removeAll } = await import('./remove-all.ts');
	const remove = files.removeEntry.bind(files);
	let busy = 2;
	files.removeEntry = async (name, how) => {
		if (busy-- > 0) throw new DOMException('In use', 'NoModificationAllowedError');
		return remove(name, how);
	};
	const isDone = removeAll();
	await vi.runAllTimersAsync();
	await isDone;
	expect([...files.folders.keys()]).toEqual(['another']);
	await files.getDirectoryHandle('htr-packs', { create: true });
	busy = Infinity;
	const isRefused = expect(removeAll()).rejects.toThrow('In use');
	await vi.runAllTimersAsync();
	await isRefused;
	vi.useRealTimers();
});

it('takes the models from the desktop app’s folder too, and what its window has in its cache', async () => {
	isTauri.mockReturnValue(true);
	const folder = desktopFolder();
	vi.stubGlobal('location', { protocol: 'tauri:' });
	vi.stubGlobal('fetch', folder.answer);
	folder.files.set('models://localhost/models/decoder.onnx/parts', new ArrayBuffer(1));
	const { removeAll } = await import('./remove-all.ts');
	await removeAll();
	expect(folder.files.size).toBe(0);
	expect(clearAllBrowsingData).toHaveBeenCalledOnce();
});

it('has nothing to do where the browser keeps nothing', async () => {
	for (const name of ['caches', 'indexedDB', 'localStorage']) vi.stubGlobal(name, undefined);
	vi.stubGlobal('navigator', {});
	const { removeAll } = await import('./remove-all.ts');
	await expect(removeAll()).resolves.toBeUndefined();
});
