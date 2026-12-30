// ra-atr's own.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrivateFolder } from '../stores.fixtures';
import { download, head, keptJson, Pool, versionTag, type DownloadOptions, type Head } from './download';

const URL_1 = 'https://files.example/resolve/1/pack/graph.onnx';
const BYTES = new Uint8Array(100).fill(7);
let folder: PrivateFolder;
let store: FileSystemDirectoryHandle;
/** The requests for bytes, without those that only ask for the size. */
let fetched: string[];
/** What was asked of the browser's own cache with the last of them. */
let cache: RequestCache | undefined;

/** A server with one file, whatever the address. */
const online = (bytes = BYTES, etag = 'x') =>
	vi.stubGlobal('fetch', async (url: string, { method, cache: how }: RequestInit = {}) => {
		const headers = { 'content-length': `${bytes.byteLength}`, etag, 'accept-ranges': 'bytes' };
		if (method === 'HEAD') return new Response(null, { headers });
		fetched.push(url);
		cache = how;
		return new Response(bytes, { headers });
	});
const offline = () =>
	vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));

const allocate = (size: number) => new ArrayBuffer(size);
/** A file, with all of its bytes. */
async function get(file: Head, options: Partial<DownloadOptions> = {}) {
	const how = { pool: new Pool(2), store, allocate, onBytes() {}, ...options };
	const { read, ...got } = await download(file, how);
	return { ...got, read, data: await read() };
}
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

	it.each([
		['is not whole', () => folder.files.set(folder.names[0]!, BYTES.subarray(50))],
		['cannot be read', () => folder.unreadable.add(folder.names[0]!)],
	])('is fetched again when its copy %s', async (_, breaks) => {
		online();
		await load();
		breaks();
		expect(await load()).toMatchObject({ fromCache: false, data: BYTES });
		expect(fetched).toHaveLength(2);
	});

	it('is kept once, and not by the browser as well', async () => {
		online();
		await load();
		expect(cache).toBe('no-store');
		expect(await get(await head(URL_1), { store: undefined })).toMatchObject({ kept: false });
		expect(cache).toBe('default');
	});

	it.each([
		['No room', { most: 99, later: false }],
		['99 of 100 bytes were taken', { most: 99, later: true }],
	])('is there also where it cannot be kept, and says why it is not: %s', async (why, room) => {
		online();
		folder.room = room;
		expect(await load()).toMatchObject({
			kept: false,
			keepError: expect.stringContaining(why),
			data: BYTES,
		});
		expect(folder.names).toEqual([]);
	});

	it('is all that has come, where the server told of a packed one', async () => {
		online();
		const file = await head(URL_1, store);
		vi.stubGlobal('fetch', async () => new Response(BYTES));
		const onBytes = vi.fn();
		const got = await get({ ...file, size: 40 }, { onBytes });
		expect(got).toMatchObject({ size: 100, kept: false, data: BYTES });
		expect(onBytes).toHaveBeenCalledExactlyOnceWith(100);
		expect(folder.names).toEqual([]);
	});

	it('is not what a server says instead of it', async () => {
		online();
		const file = await head(URL_1, store);
		vi.stubGlobal('fetch', async () => new Response('Not found', { status: 404 }));
		await expect(get(file)).rejects.toThrow('404');
		expect(folder.names).toEqual([]);
	});

	it('is fetched again when the server has another version, and kept in its place', async () => {
		online();
		await load();
		online(BYTES, 'y');
		expect((await load()).fromCache).toBe(false);
		expect(folder.names).toHaveLength(1);
	});
});

describe('a large file', () => {
	/** No two parts of it alike. */
	const LARGE = Uint8Array.from({ length: 1000 }, (_, i) => (i * 37 + (i >> 5)) % 251);
	/** What the server makes of a request for a part of it. */
	let give: (from: number, to: number) => Response | Promise<Response>;
	const part = (from: number, to: number) =>
		new Response(LARGE.slice(from, to + 1), { status: 206 });
	/** How many bytes have been told of. */
	let told: number;
	let etag: string;

	beforeEach(() => {
		give = part;
		told = 0;
		etag = 'x';
		vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
			const said = { 'content-length': '1000', 'accept-ranges': 'bytes', ...(etag && { etag }) };
			if (init.method === 'HEAD') return new Response(null, { headers: said });
			const range = (init.headers as { Range?: string } | undefined)?.Range;
			fetched.push(range ?? url);
			cache = init.cache;
			if (!range) return new Response(LARGE, { headers: said });
			const [from, to] = range.match(/\d+/g)!.map(Number);
			return give(from!, to!);
		});
	});

	const loadLarge = async () =>
		get(await head(URL_1, store), { chunk: 300, onBytes: (n) => (told += n) });

	it('goes to the disk in the pieces in which it comes, in whatever order that is', async () => {
		const first = Promise.withResolvers<void>();
		give = async (from, to) => {
			if (from === 0) await first.promise;
			else if (to === 999) first.resolve();
			return part(from, to);
		};
		const allocated = vi.fn(allocate);
		const got = await get(await head(URL_1, store), { chunk: 300, allocate: allocated });
		expect(got).toMatchObject({ kept: true, fromCache: false, chunks: 4, size: 1000, data: LARGE });
		expect(fetched).toEqual(['bytes=0-299', 'bytes=300-599', 'bytes=600-899', 'bytes=900-999']);
		// None of it had to be in memory, and the browser keeps none of it as well.
		expect(allocated).not.toHaveBeenCalled();
		expect(cache).toBe('no-store');
		expect([...folder.files.values()]).toEqual([LARGE]);
		// A piece of it is read by itself.
		expect(await got.read(290, 310)).toEqual(LARGE.slice(290, 310));
	});

	it('gives a piece of it also to those who cannot wait', async () => {
		const readAsArrayBuffer = vi.fn((_: Blob) => Uint8Array.of(1, 2, 3).buffer);
		vi.stubGlobal(
			'FileReaderSync',
			class {
				readAsArrayBuffer = readAsArrayBuffer;
			},
		);
		expect((await loadLarge()).readNow(290, 310)).toEqual(Uint8Array.of(1, 2, 3));
		const [asked] = readAsArrayBuffer.mock.lastCall!;
		expect(new Uint8Array(await asked.arrayBuffer())).toEqual(LARGE.slice(290, 310));
	});

	it('is told of as it comes, and at once where it is here', async () => {
		await loadLarge();
		expect(told).toBe(1000);
		told = 0;
		expect((await loadLarge()).fromCache).toBe(true);
		expect(told).toBe(1000);
	});

	it.each([
		['has no room for it', { most: 999, later: false }],
		['is full before all of it is written', { most: 500, later: true }],
	])('is there also where the disk %s, but is not kept', async (_, room) => {
		folder.room = room;
		const got = await loadLarge();
		expect(got).toMatchObject({ kept: false, size: 1000, data: LARGE });
		expect(got.keepError).toBeTruthy();
		expect(await got.read(290, 310)).toEqual(LARGE.slice(290, 310));
		expect(got.readNow(290, 310)).toEqual(LARGE.slice(290, 310));
		expect(folder.names).toEqual([]);
		expect(told).toBe(1000);
	});

	it('is there also where it cannot get its name on the disk, and leaves nothing there', async () => {
		folder.isFixed = true;
		expect(await loadLarge()).toMatchObject({ kept: false, data: LARGE });
		expect(folder.names).toEqual([]);
		expect(told).toBe(1000);
	});

	it('is there also where nothing can be kept', async () => {
		const got = await get(await head(URL_1), { store: undefined, chunk: 300 });
		expect(got).toMatchObject({ kept: false, keepError: undefined, chunks: 4, data: LARGE });
	});

	it('is not fetched for nothing where the disk has no room', async () => {
		folder.room = { most: 999, later: false };
		await loadLarge();
		expect(fetched).toHaveLength(4);
	});

	it('is fetched as one where the server gives no parts', async () => {
		const cancel = vi.fn();
		give = () => new Response(new ReadableStream({ cancel }));
		expect(await loadLarge()).toMatchObject({ kept: true, chunks: 0, data: LARGE });
		expect(folder.names).toHaveLength(1);
		expect(told).toBe(1000);
		// What came in the place of a part is all of it, which nobody waits for.
		expect(cancel).toHaveBeenCalled();
	});

	/** The first part ends in its middle, and nothing else comes. */
	const cutOff = async () => {
		give = (from, to) =>
			from === 0 ? part(from, to - 100) : Promise.reject(new TypeError('Failed to fetch'));
		await expect(loadLarge()).rejects.toThrow();
		expect(told).toBe(0);
		// Two at a time: the others were not begun.
		expect(fetched).toHaveLength(2);
		fetched = [];
		give = part;
	};

	it('goes on where it was cut off, in the middle of a part', async () => {
		await cutOff();
		expect(folder.names).toEqual([expect.stringMatching(/\.part$/)]);
		expect(await loadLarge()).toMatchObject({ kept: true, data: LARGE });
		expect(fetched).toEqual(['bytes=200-299', 'bytes=300-599', 'bytes=600-899', 'bytes=900-999']);
		// What was here is told of as well, once.
		expect(told).toBe(1000);
		// The record of what had come is gone from it.
		expect([...folder.files.values()]).toEqual([LARGE]);
	});

	it('goes on also after a tab that was closed in the middle of it', async () => {
		const { promise: never } = Promise.withResolvers<Response>();
		give = (from, to) => (from < 600 ? part(from, to) : never);
		void loadLarge();
		await vi.waitFor(() => expect(told).toBe(600));
		// Nobody has closed the file: another tab finds it as it is.
		const left = new Map(folder.files);
		folder = new PrivateFolder();
		folder.files = left;
		store = folder as unknown as FileSystemDirectoryHandle;
		fetched = [];
		give = part;
		expect(await loadLarge()).toMatchObject({ kept: true, data: LARGE });
		expect(fetched).toEqual(['bytes=600-899', 'bytes=900-999']);
	});

	it('begins anew where the server does not say which version it has', async () => {
		etag = '';
		await cutOff();
		expect(await loadLarge()).toMatchObject({ kept: true, data: LARGE });
		expect(fetched).toHaveLength(4);
		expect(fetched[0]).toBe('bytes=0-299');
	});

	it.each<[string, () => void]>([
		['the server has another version of it', () => (etag = 'y')],
		[
			'what is left has no record, as from an earlier version of the app',
			() => folder.files.set(folder.names[0], new Uint8Array(1000)),
		],
		[
			'its record says what cannot be',
			() => new DataView(folder.files.get(folder.names[0])!.buffer).setFloat64(1016, 301, true),
		],
	])('begins anew where %s', async (_, change) => {
		await cutOff();
		change();
		expect(await loadLarge()).toMatchObject({ kept: true, data: LARGE });
		expect(fetched).toHaveLength(4);
		expect(fetched[0]).toBe('bytes=0-299');
		expect(folder.names).toHaveLength(1);
	});

	it('leaves nothing of what had come where the server gives no parts any more', async () => {
		await cutOff();
		give = () => new Response(LARGE);
		expect(await loadLarge()).toMatchObject({ chunks: 0, data: LARGE });
		expect(folder.names).toEqual([expect.not.stringMatching(/\.part$/)]);
		expect(told).toBe(1000);
	});

	it('takes the place of another version of it', async () => {
		folder.files.set('pack__graph.onnx__7__0', new Uint8Array(7));
		await loadLarge();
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
