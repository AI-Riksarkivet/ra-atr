import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	bytesOf,
	downloadAndCacheModel,
	downloadToFolder,
	forget,
	howMuchIsKept,
	keptSize,
	keptText,
	PART,
	type DownloadProgress,
} from './model-cache.ts';
import { browserCaches, desktopFolder } from './stores.fixtures.ts';

/** The bytes 0, 1, 2, ... (mod 251): a part in the wrong place shows. */
function file(length: number): Uint8Array<ArrayBuffer> {
	const bytes = new Uint8Array(length);
	for (let i = 0; i < length; i++) bytes[i] = i % 251;
	return bytes;
}

/** Compared as buffers: the test runner takes seconds over an array of this size. */
const same = (got: ArrayBuffer, wanted: Uint8Array) =>
	Buffer.from(got).equals(Buffer.from(wanted.buffer, wanted.byteOffset, wanted.length));

const URL_ = 'https://models/decoder.onnx';
/** Two whole parts and a bit. */
const LARGE = file(2 * PART + 1000);

/** A server with files that can be asked for in parts, as the models' is. */
function server(
	files: Record<string, Uint8Array<ArrayBuffer>>,
	{ ranges = true, etag = '"1"' } = {},
) {
	const state = {
		asked: [] as string[],
		/** How the browser's own cache was to take each answer. */
		cached: new Set<RequestCache | undefined>(),
		broken: async (_range: string) => false,
		etag,
	};
	const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
		const bytes = files[url];
		if (!bytes) return new Response(null, { status: 404 });
		const headers = { 'content-length': `${bytes.length}`, etag: state.etag };
		if (init.method === 'HEAD')
			return new Response(null, {
				headers: ranges ? { ...headers, 'accept-ranges': 'bytes' } : headers,
			});
		const range = (init.headers as Record<string, string>).Range;
		const [, from, to] = /bytes=(\d+)-(\d+)/.exec(range ?? '') ?? [];
		state.asked.push(range ?? 'all');
		state.cached.add(init.cache);
		if (await state.broken(range ?? 'all')) throw new TypeError('Failed to fetch');
		if (!ranges || from === undefined) return new Response(bytes, { headers });
		return new Response(bytes.subarray(Number(from), Number(to) + 1), { status: 206 });
	});
	vi.stubGlobal('fetch', fetch);
	return state;
}

describe('downloadAndCacheModel', () => {
	let browser: ReturnType<typeof browserCaches>;

	beforeEach(() => {
		browser = browserCaches();
		vi.stubGlobal('caches', browser.api);
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		// The waits between tries.
		vi.stubGlobal('setTimeout', (run: () => void) => queueMicrotask(run));
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('fetches a file in parts, puts them together, and says how far it is', async () => {
		const { asked } = server({ [URL_]: LARGE });
		const progress: DownloadProgress[] = [];
		const got = await downloadAndCacheModel(URL_, 'decoder', (p) => progress.push(p));
		expect(same(got, LARGE)).toBe(true);
		expect(asked).toEqual([
			`bytes=0-${PART - 1}`,
			`bytes=${PART}-${2 * PART - 1}`,
			`bytes=${2 * PART}-${LARGE.length - 1}`,
		]);
		expect(progress.at(-1)).toEqual({
			model: 'decoder',
			loaded: LARGE.length,
			total: LARGE.length,
			percent: 100,
		});
	});

	it.each([true, false])('is not kept by the browser as well (in parts: %s)', async (ranges) => {
		const { cached } = server({ [URL_]: LARGE }, { ranges });
		await downloadAndCacheModel(URL_, 'decoder', () => {});
		expect([...cached]).toEqual(['no-store']);
	});

	it('is left to the browser where the app can keep nothing', async () => {
		vi.stubGlobal('caches', undefined);
		const { cached } = server({ [URL_]: LARGE });
		await downloadAndCacheModel(URL_, 'decoder', () => {});
		expect([...cached]).toEqual(['default']);
	});

	it('takes a kept file without asking the network', async () => {
		server({ [URL_]: LARGE });
		await downloadAndCacheModel(URL_, 'decoder', () => {});
		const offline = vi.fn();
		vi.stubGlobal('fetch', offline);
		const progress: DownloadProgress[] = [];
		const got = await downloadAndCacheModel(URL_, 'decoder', (p) => progress.push(p));
		expect(same(got, LARGE)).toBe(true);
		expect(offline).not.toHaveBeenCalled();
		expect(progress.map((p) => p.percent)).toEqual([100]);
	});

	it('takes a file that an earlier version of the app kept whole', async () => {
		browser.stored.set('htr-models-tridis', new Map([[URL_, file(20)]]));
		const offline = vi.fn();
		vi.stubGlobal('fetch', offline);
		expect(same(await downloadAndCacheModel(URL_, 'decoder', () => {}), file(20))).toBe(true);
		expect(offline).not.toHaveBeenCalled();
	});

	it('looks for such a file once, and then knows of it', async () => {
		browser.stored.set('htr-models-tridis', new Map([[URL_, file(20)]]));
		expect(await howMuchIsKept([URL_])).toBe('all');
		const match = vi.spyOn(browser.api, 'match');
		expect(await howMuchIsKept([URL_])).toBe('all');
		expect(match).not.toHaveBeenCalledWith(URL_);
		await forget([URL_]);
		expect(browser.names()).toEqual([]);
	});

	it('goes on with the missing parts after a download that broke off', async () => {
		const state = server({ [URL_]: LARGE });
		// The second part never comes; the others are in by the time it is given up.
		state.broken = async (range) => {
			if (!range.startsWith(`bytes=${PART}-`)) return false;
			// Beside the index.
			await vi.waitFor(() => expect(browser.names()).toHaveLength(3));
			return true;
		};
		await expect(downloadAndCacheModel(URL_, 'decoder', () => {})).rejects.toThrow(
			'Failed to download decoder: Failed to fetch',
		);
		expect(await howMuchIsKept([URL_])).toBe('some');
		// The rest of it is not here, though its size is known.
		expect(await bytesOf([URL_])).toBe(LARGE.length - PART);

		state.broken = async () => false;
		state.asked.length = 0;
		const got = await downloadAndCacheModel(URL_, 'decoder', () => {});
		expect(same(got, LARGE)).toBe(true);
		expect(state.asked).toEqual([`bytes=${PART}-${2 * PART - 1}`]);
		expect(await howMuchIsKept([URL_])).toBe('all');
	});

	it.each([
		['shorter', 7],
		['empty', 0],
		['longer', PART + 1],
	])('fetches a part again that is %s on this computer than it was', async (_, length) => {
		const state = server({ [URL_]: LARGE });
		await downloadAndCacheModel(URL_, 'decoder', () => {});
		const [parts] = browser.stored.values();
		const second = [...parts!.keys()].find((name) => name.includes(`bytes=${PART}-`))!;
		parts!.set(second, file(length));

		state.asked.length = 0;
		const got = await downloadAndCacheModel(URL_, 'decoder', () => {});
		expect(same(got, LARGE)).toBe(true);
		expect(state.asked).toEqual([`bytes=${PART}-${2 * PART - 1}`]);
		// It is kept again.
		state.asked.length = 0;
		await downloadAndCacheModel(URL_, 'decoder', () => {});
		expect(state.asked).toEqual([]);
	});

	it('fetches a small file again of which half is gone', async () => {
		const state = server({ [URL_]: file(20) });
		await downloadAndCacheModel(URL_, 'decoder', () => {});
		const [parts] = browser.stored.values();
		parts!.set(
			[...parts!.keys()].find((name) => name.includes('bytes=0-'))!,
			file(10),
		);
		state.asked.length = 0;
		expect(same(await downloadAndCacheModel(URL_, 'decoder', () => {}), file(20))).toBe(true);
		expect(state.asked).toEqual(['bytes=0-19']);
	});

	it('asks for a part again when the connection breaks, and counts its bytes once', async () => {
		const state = server({ [URL_]: LARGE });
		let left = 2;
		state.broken = async (range) => range.startsWith('bytes=0-') && left-- > 0;
		const progress: DownloadProgress[] = [];
		const got = await downloadAndCacheModel(URL_, 'decoder', (p) => progress.push(p));
		expect(same(got, LARGE)).toBe(true);
		expect(progress.at(-1)?.loaded).toBe(LARGE.length);
	});

	it('asks for a part again when nothing more comes of it', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		server({ [URL_]: file(20) });
		const answer = vi.mocked(fetch).getMockImplementation()!;
		let isSilent = true;
		vi.mocked(fetch).mockImplementation(async (url, init) => {
			if (init?.method === 'HEAD' || !isSilent) return answer(url, init);
			isSilent = false;
			const body = new ReadableStream({
				start(to) {
					to.enqueue(new Uint8Array(5));
					init!.signal!.addEventListener('abort', () => to.error(init!.signal!.reason));
				},
			});
			return new Response(body, { status: 206 });
		});
		const got = downloadAndCacheModel(URL_, 'decoder', () => {});
		await vi.advanceTimersByTimeAsync(40_000);
		vi.useRealTimers();
		expect(same(await got, file(20))).toBe(true);
	});

	it('does not mix the parts of two versions of a file', async () => {
		const state = server({ [URL_]: LARGE });
		state.broken = async (range) => {
			if (!range.startsWith(`bytes=${PART}-`)) return false;
			// Beside the index.
			await vi.waitFor(() => expect(browser.names()).toHaveLength(3));
			return true;
		};
		await downloadAndCacheModel(URL_, 'decoder', () => {}).catch(() => {});

		// New weights of the same size.
		const other = LARGE.map((byte) => byte ^ 1);
		server({ [URL_]: other }, { etag: '"2"' });
		expect(same(await downloadAndCacheModel(URL_, 'decoder', () => {}), other)).toBe(true);
		expect(browser.names()).toHaveLength(4);
	});

	it('gives the file although the browser has no room, and leaves none of it behind', async () => {
		server({ [URL_]: LARGE });
		browser.full.after = 1;
		expect(same(await downloadAndCacheModel(URL_, 'decoder', () => {}), LARGE)).toBe(true);
		expect(browser.names()).toEqual([]);
	});

	it('works where the browser keeps nothing at all', async () => {
		server({ [URL_]: LARGE });
		vi.stubGlobal('caches', undefined);
		expect(same(await downloadAndCacheModel(URL_, 'decoder', () => {}), LARGE)).toBe(true);
		expect(await howMuchIsKept([URL_])).toBe('none');
	});

	it('takes the whole file from a server that gives no parts, and keeps it', async () => {
		server({ [URL_]: LARGE }, { ranges: false });
		expect(same(await downloadAndCacheModel(URL_, 'decoder', () => {}), LARGE)).toBe(true);
		vi.stubGlobal('fetch', vi.fn());
		expect(same(await downloadAndCacheModel(URL_, 'decoder', () => {}), LARGE)).toBe(true);
	});

	it('takes the whole file when something between ignores that a part was asked for', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async (_: string, init: RequestInit = {}) =>
				init.method === 'HEAD'
					? new Response(null, {
							headers: { 'content-length': `${LARGE.length}`, 'accept-ranges': 'bytes' },
						})
					: new Response(LARGE),
			),
		);
		expect(same(await downloadAndCacheModel(URL_, 'decoder', () => {}), LARGE)).toBe(true);
	});

	it('reads a body longer than the length given (a compressed transfer)', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async (_: string, init: RequestInit = {}) =>
				init.method === 'HEAD'
					? new Response(null, { status: 405 })
					: new Response(file(1200), { headers: { 'content-length': '300' } }),
			),
		);
		expect(same(await downloadAndCacheModel(URL_, 'decoder', () => {}), file(1200))).toBe(true);
		expect(await keptSize(URL_)).toBe(1200);
	});

	it.each([
		['a file that is not there', 404, '404'],
		['an answer without a body', 200, 'empty response'],
	])('says what is wrong with %s, asks once and keeps nothing', async (_, status, said) => {
		const fetch = vi.fn(async () => new Response(null, { status }));
		vi.stubGlobal('fetch', fetch);
		await expect(downloadAndCacheModel(URL_, 'decoder', () => {})).rejects.toThrow(said);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(browser.names()).toEqual([]);
	});
});

describe("downloadToFolder, in the desktop app's", () => {
	let desktop: ReturnType<typeof desktopFolder>;

	/** The models' server, and the folder beside it. */
	function servers(...how: Parameters<typeof server>) {
		const state = server(...how);
		const { fetch } = globalThis;
		vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
			url.startsWith('models:') ? desktop.answer(url, init) : fetch(url, init),
		);
		return state;
	}

	beforeEach(() => {
		desktop = desktopFolder();
		vi.stubGlobal('location', { protocol: 'tauri:' });
		vi.stubGlobal('XMLHttpRequest', desktop.Request);
		vi.spyOn(console, 'warn').mockImplementation(() => {});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it.each([
		['over the border between two parts', PART - 3, PART + 5],
		['of the last part', 2 * PART + 10, LARGE.length],
		['of all parts', 0, LARGE.length],
		['of none', 7, 7],
	])('gives the bytes %s, to a worker at once', async (_, from, to) => {
		servers({ [URL_]: LARGE });
		const got = (await downloadToFolder(URL_, 'decoder', () => {}))!;
		expect([got.size, got.fromCache]).toEqual([LARGE.length, false]);
		expect(same((await got.read(from, to)).buffer, LARGE.subarray(from, to))).toBe(true);
		expect(same(got.readNow(from, to).buffer, LARGE.subarray(from, to))).toBe(true);
	});

	it('says how far the download is', async () => {
		servers({ [URL_]: LARGE });
		const progress: DownloadProgress[] = [];
		await downloadToFolder(URL_, 'decoder', (p) => progress.push(p));
		expect(progress.at(-1)).toMatchObject({ loaded: LARGE.length, percent: 100 });
	});

	it('finds a file that is there, without its server and without reading it', async () => {
		servers({ [URL_]: LARGE });
		await downloadToFolder(URL_, 'decoder', () => {});
		servers({});
		desktop.given.most = 0;
		const progress: DownloadProgress[] = [];
		const again = (await downloadToFolder(URL_, 'decoder', (p) => progress.push(p)))!;
		expect(again.fromCache).toBe(true);
		expect(progress.map((p) => p.percent)).toEqual([100]);
		expect(desktop.given.most).toBeLessThan(1000);
		expect(same(again.readNow(PART, PART + 9).buffer, LARGE.subarray(PART, PART + 9))).toBe(true);
	});

	it.each([
		['shorter', 7],
		['empty', 0],
		['longer', PART + 1],
	])('fetches a part again that is %s than it was', async (_, length) => {
		const { asked } = servers({ [URL_]: LARGE });
		await downloadToFolder(URL_, 'decoder', () => {});
		const second = [...desktop.files.keys()].find((name) => name.includes(`bytes=${PART}-`))!;
		desktop.files.set(second, file(length).buffer);
		asked.length = 0;
		const got = (await downloadToFolder(URL_, 'decoder', () => {}))!;
		expect(asked).toEqual([`bytes=${PART}-${2 * PART - 1}`]);
		expect(same(got.readNow(0, LARGE.length).buffer, LARGE)).toBe(true);
	});

	it('fetches nothing where there is no room for it', async () => {
		const { asked } = servers({ [URL_]: LARGE });
		desktop.room.left = 0;
		expect(await downloadToFolder(URL_, 'decoder', () => {})).toBeNull();
		expect(asked).toEqual([]);
		expect(desktop.files.size).toBe(0);
	});

	it('leaves nothing of a file that there was no room for in the end', async () => {
		servers({ [URL_]: LARGE });
		desktop.room.left = 2;
		expect(await downloadToFolder(URL_, 'decoder', () => {})).toBeNull();
		expect(desktop.files.size).toBe(0);
	});

	it('leaves a file to others that cannot be had in parts', async () => {
		servers({ [URL_]: LARGE }, { ranges: false });
		expect(await downloadToFolder(URL_, 'decoder', () => {})).toBeNull();
	});

	it('says so when a part is gone while the file is in use', async () => {
		servers({ [URL_]: LARGE });
		const got = (await downloadToFolder(URL_, 'decoder', () => {}))!;
		await forget([URL_]);
		expect(() => got.readNow(0, 5)).toThrow('is gone');
		await expect(got.read(0, 5)).rejects.toThrow('is gone');
	});
});

describe('what is kept', () => {
	it('is said, read and removed file by file', async () => {
		const browser = browserCaches();
		vi.stubGlobal('caches', browser.api);
		const other = 'https://models/config.json';
		server({ [URL_]: file(10), [other]: new TextEncoder().encode('{"a":1}') });
		expect(await howMuchIsKept([URL_, other])).toBe('none');
		await downloadAndCacheModel(other, 'config', () => {});
		expect(await howMuchIsKept([URL_, other])).toBe('some');
		expect(await keptText(other)).toBe('{"a":1}');
		expect(await keptText(URL_)).toBeNull();
		await downloadAndCacheModel(URL_, 'decoder', () => {});
		expect(await howMuchIsKept([URL_, other])).toBe('all');
		await forget([URL_]);
		expect(await howMuchIsKept([URL_])).toBe('none');
		expect(await howMuchIsKept([other])).toBe('all');
		vi.unstubAllGlobals();
	});
});
