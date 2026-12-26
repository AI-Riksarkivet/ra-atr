// ra-atr's own.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrivateFolder } from '../stores.fixtures';
import { download, head, keptJson, Pool, versionTag, type Head } from './download';

const URL_1 = 'https://files.example/resolve/1/pack/graph.onnx';
const BYTES = new Uint8Array(100).fill(7);
let folder: PrivateFolder;
let store: FileSystemDirectoryHandle;
/** The requests for bytes, without those that only ask for the size. */
let fetched: string[];

/** A server with one file, whatever the address. */
const online = (bytes = BYTES, etag = 'x') =>
	vi.stubGlobal('fetch', async (url: string, { method }: RequestInit = {}) => {
		const headers = { 'content-length': `${bytes.byteLength}`, etag, 'accept-ranges': 'bytes' };
		if (method === 'HEAD') return new Response(null, { headers });
		fetched.push(url);
		return new Response(bytes, { headers });
	});
const offline = () =>
	vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));

const allocate = (size: number) => new ArrayBuffer(size);
const get = (file: Head) => download(file, { pool: new Pool(2), store, allocate, onBytes() {} });
const load = async (url = URL_1) => get(await head(url, store));

beforeEach(() => {
	folder = new PrivateFolder();
	store = folder as unknown as FileSystemDirectoryHandle;
	fetched = [];
	vi.stubGlobal('location', new URL('https://app.example/'));
	return () => vi.unstubAllGlobals();
});

describe('a file that was downloaded', () => {
	it('is there without an answer from the server', async () => {
		online();
		await load();
		offline();
		const file = await head(URL_1, store);
		expect(file.size).toBe(100);
		// Twice: the decoder is read again where the graph with more outputs is given up.
		for (const _ of [1, 2])
			expect(await get(file)).toMatchObject({ fromCache: true, kept: true, data: BYTES });
	});

	it.each([403, 502])('is there when something else answers in its place: %s', async (status) => {
		online();
		await load();
		vi.stubGlobal('fetch', async () => new Response('no', { status }));
		expect((await load()).fromCache).toBe(true);
	});

	it('is there when the network drops the question without a word', async () => {
		online();
		await load();
		const { timeout } = AbortSignal;
		const within = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(1));
		const silent = (_: string, { signal }: RequestInit) =>
			new Promise((_resolve, reject) =>
				signal?.addEventListener('abort', () => reject(signal.reason as Error)),
			);
		vi.stubGlobal('fetch', silent);
		expect((await load()).fromCache).toBe(true);
		within.mockRestore();
	});

	it('is not fetched again when the server answers', async () => {
		online();
		await load();
		expect((await load()).fromCache).toBe(true);
		expect(fetched).toHaveLength(1);
	});

	it.each([
		['with a version', `pack__graph.onnx__100__${versionTag('x')}`, 'x'],
		['without one', 'pack__graph.onnx__100', ''],
	])('by an earlier version of the app is not fetched again, %s', async (_, former, etag) => {
		folder.files.set(former, BYTES);
		online(BYTES, etag);
		expect((await load()).fromCache).toBe(true);
		expect(fetched).toEqual([]);
		// From then on it is there without an answer, too.
		expect(folder.names).toHaveLength(1);
		offline();
		expect((await load()).fromCache).toBe(true);
	});

	it('is fetched again when the server has another version, and kept in its place', async () => {
		online();
		await load();
		online(BYTES, 'y');
		expect((await load()).fromCache).toBe(false);
		expect(folder.names).toHaveLength(1);
	});
});

describe('without an answer from the server', () => {
	it('a file of the same name from another revision is not taken for it', async () => {
		online();
		await load();
		offline();
		await expect(load(URL_1.replace('/1/', '/2/'))).rejects.toThrow('Failed to fetch');
	});

	it('neither is half a file, nor one that is still arriving', async () => {
		online();
		await load();
		const [name] = folder.names;
		offline();
		folder.files = new Map([[name, BYTES.subarray(50)]]);
		await expect(load()).rejects.toThrow('Failed to fetch');
		folder.files = new Map([[`${name}.part`, BYTES]]);
		await expect(load()).rejects.toThrow('Failed to fetch');
	});

	it('nor a file of this site, which can change at its address', async () => {
		const own = 'https://app.example/pack/graph.onnx';
		online();
		await load(own);
		offline();
		await expect(load(own)).rejects.toThrow('Failed to fetch');
	});
});

describe('keptJson', () => {
	const url = 'https://files.example/resolve/1/tokenizer.json';
	const text = (words: string) => new TextEncoder().encode(words);

	it('gives a file that was fetched before without asking for it', async () => {
		online(text('{"a":"å"}'));
		expect(await keptJson(url, store)).toEqual({ a: 'å' });
		offline();
		expect(await keptJson(url, store)).toEqual({ a: 'å' });
		await expect(keptJson(url.replace('/1/', '/2/'), store)).rejects.toThrow('Failed to fetch');
	});

	it('keeps nothing that is no such file', async () => {
		online(text('<!doctype html>'));
		await expect(keptJson(url, store)).rejects.toThrow(SyntaxError);
		vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }));
		await expect(keptJson(url, store)).rejects.toThrow('404');
		expect(folder.names).toEqual([]);
	});

	it('fetches it where nothing can be kept', async () => {
		online(text('{}'));
		expect(await keptJson(url)).toEqual({});
	});
});
