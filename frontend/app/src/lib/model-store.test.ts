import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { desktopFolder } from './stores.fixtures.ts';

const PART = 'https://models/some/decoder.onnx?bytes=0-3&of=3&version=1';
const bytes = new Uint8Array([1, 2, 3]);

/** The store that a page at this address is given. */
async function storeAt(protocol: string) {
	vi.stubGlobal('location', { protocol });
	const { modelStore } = await import('./model-store.ts');
	return modelStore();
}

const caches = { match: vi.fn(async () => undefined) };

beforeEach(() => {
	vi.resetModules();
	vi.stubGlobal('caches', caches);
});
afterEach(() => vi.unstubAllGlobals());

it('is the folder of the desktop app where that has one', async () => {
	const { files, answer } = desktopFolder();
	vi.stubGlobal('fetch', answer);
	const store = await storeAt('tauri:');
	expect([await store.has(PART), await store.get(PART)]).toEqual([false, null]);
	await store.put(PART, bytes);
	expect([...files.keys()]).toEqual([
		'models://localhost/models/some/decoder.onnx/bytes=0-3&of=3&version=1',
	]);
	expect(await store.has(PART)).toBe(true);
	expect(new Uint8Array((await store.get(PART))!)).toEqual(bytes);
	await store.delete(PART);
	expect(files.size).toBe(0);
});

it('gives some of a file of that folder, and to a worker at once', async () => {
	const { answer, Request } = desktopFolder();
	vi.stubGlobal('fetch', answer);
	vi.stubGlobal('XMLHttpRequest', Request);
	vi.stubGlobal('location', { protocol: 'tauri:' });
	const { modelFolder } = await import('./model-store.ts');
	const folder = (await modelFolder())!;
	await folder.put(PART, bytes);
	expect(new Uint8Array((await folder.get(PART, 1, 3))!)).toEqual(bytes.slice(1));
	expect(new Uint8Array(folder.getNow(PART, 0, 2)!)).toEqual(bytes.slice(0, 2));
	expect(folder.getNow(`${PART}0`, 0, 2)).toBeNull();
});

it('says so when the computer has no room', async () => {
	const { room, answer } = desktopFolder();
	room.left = 0;
	vi.stubGlobal('fetch', answer);
	await expect((await storeAt('tauri:')).put(PART, bytes)).rejects.toThrow('No space left');
});

it.each([
	['in a browser', 'https:', () => Promise.resolve(new Response())],
	['where the desktop app has no folder', 'tauri:', () => Promise.reject(new TypeError())],
])('is the cache of the web view %s', async (_, protocol, fetch) => {
	vi.stubGlobal('fetch', fetch);
	await (await storeAt(protocol)).has(PART);
	expect(caches.match).toHaveBeenCalledWith(PART);
});

it('keeps nothing where there is neither', async () => {
	vi.stubGlobal('caches', undefined);
	const store = await storeAt('http:');
	await store.put(PART, bytes);
	expect([await store.has(PART), await store.get(PART)]).toEqual([false, null]);
});
