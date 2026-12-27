// ra-atr's own.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_MODELS } from '../reader-config';
import { desktopFolder, PrivateFiles } from '../stores.fixtures';
import type { Download } from './download';
import type { WorkerResponse } from './types';

/** How many sessions the worker has made, with a runtime that makes them of anything. */
const { made } = vi.hoisted(() => ({ made: { sessions: 0 } }));
vi.mock('onnxruntime-web/webgpu', () => ({
	env: { wasm: {}, webgpu: {}, versions: {} },
	Tensor: class {},
	InferenceSession: {
		create: async () => {
			made.sessions++;
			return { inputNames: [], inputMetadata: [] };
		},
	},
}));
vi.mock('@huggingface/tokenizers', () => ({
	Tokenizer: class {},
	ByteLevelDecoder: class {},
}));

const AT = 'https://files.example/resolve/1/pack/';
const GRAPH = `${AT}decoder.onnx`;
const WEIGHTS = `${AT}decoder.onnx_data`;
const WORDS = `${AT}tokenizer.json`;
const bytesOf = (url: string) => new TextEncoder().encode(`{"at":"${url}"}`);

let desktop: ReturnType<typeof desktopFolder>;
let browser: PrivateFiles;
let isOnline: boolean;
/** The servers say what they have, and break off when they are to give it. */
let breaksOff: boolean;
/** The addresses whose bytes were fetched, from the site itself or from elsewhere. */
let fetched: string[];

/** Servers with something at every address. */
async function answer(url: string, { method, headers }: RequestInit = {}): Promise<Response> {
	if (!isOnline) throw new TypeError('Failed to fetch');
	const bytes = bytesOf(url);
	const said = { 'content-length': `${bytes.length}`, etag: 'x', 'accept-ranges': 'bytes' };
	if (method === 'HEAD') return new Response(null, { headers: said });
	if (breaksOff) throw new TypeError('Failed to fetch');
	fetched.push(url);
	const isPart = !!(headers as Record<string, string> | undefined)?.Range;
	const inTwo = new ReadableStream({
		start(body) {
			body.enqueue(bytes.slice(0, 5));
			body.enqueue(bytes.slice(5));
			body.close();
		},
	});
	return new Response(inTwo, { status: isPart ? 206 : 200, headers: said });
}

/** As when the app has been started anew. */
async function visit() {
	vi.resetModules();
	return import('./pack-files');
}

/** A file with all of its bytes. */
const whole = async ({ read, ...got }: Download) => ({ ...got, data: await read() });

const NAME = 'htr-packs';
const how = { keeps: true, allocate: (size: number) => new ArrayBuffer(size) };

/** All that a page reader fetches for its start. */
async function load(name = NAME, urls = [GRAPH, WEIGHTS], words = WORDS) {
	const { packFiles } = await visit();
	const files = await packFiles(name, how);
	const json = await files.json(words);
	await files.expect([...urls, words]);
	const heads = await Promise.all(urls.map((url) => files.head(url)));
	let counted = 0;
	const got = await Promise.all(
		heads.map(async (head) => whole(await files.get(head, (n) => (counted += n)))),
	);
	return { json, got, counted, expected: heads.reduce((sum, { size }) => sum + size, 0) };
}

const kept = () => [...desktop.files.keys(), ...browser.folders.keys()];

beforeEach(() => {
	desktop = desktopFolder();
	browser = new PrivateFiles();
	isOnline = true;
	breaksOff = false;
	fetched = [];
	vi.stubGlobal('navigator', { storage: { getDirectory: async () => browser } });
	vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
		url.startsWith('models:') ? desktop.answer(url, init) : answer(url, init),
	);
	vi.stubGlobal('XMLHttpRequest', desktop.Request);
	return () => vi.unstubAllGlobals();
});

describe.each([
	['in a browser', 'https://app.example/'],
	["in the desktop app's window on Linux", 'tauri://localhost/'],
])('%s', (_, page) => {
	beforeEach(() => void vi.stubGlobal('location', new URL(page)));

	it('a page reader that was downloaded is there without its server', async () => {
		const { howMuchOfPack } = await visit();
		expect(await howMuchOfPack(NAME, 100)).toBe('none');
		const first = await load();
		const isKept = { kept: true, keepError: undefined };
		expect(first.got).toMatchObject([
			{ ...isKept, fromCache: false, data: bytesOf(GRAPH) },
			{ ...isKept, fromCache: false, data: bytesOf(WEIGHTS) },
		]);
		expect(await howMuchOfPack(NAME, 100)).toBe('all');
		isOnline = false;
		const again = await load();
		expect(again.got).toMatchObject([
			{ ...isKept, fromCache: true, data: bytesOf(GRAPH) },
			{ ...isKept, fromCache: true, data: bytesOf(WEIGHTS) },
		]);
		expect(again.json).toEqual({ at: WORDS });
		// How far it is was told of every byte, once.
		for (const { counted, expected } of [first, again]) expect(counted).toBe(expected);
		expect(fetched).toHaveLength(3);
	});

	it('a part of it is there after a download that broke off, and the rest is fetched', async () => {
		vi.stubGlobal('setTimeout', (run: () => void) => queueMicrotask(run));
		const { packFiles, howMuchOfPack } = await visit();
		const files = await packFiles(NAME, how);
		await files.expect([GRAPH, WEIGHTS]);
		const [graph, weights] = [await files.head(GRAPH), await files.head(WEIGHTS)];
		await files.get(graph, () => {});
		breaksOff = true;
		await expect(files.get(weights, () => {})).rejects.toThrow('Failed to');
		expect(await howMuchOfPack(NAME, 100)).toBe('some');
		breaksOff = false;
		expect((await load()).got).toMatchObject([{ fromCache: true }, { fromCache: false }]);
	});

	it('nothing is left of it once it is removed, and another model stays', async () => {
		const [other, words] = [`${AT}other.onnx`, `${AT}other.json`];
		await load();
		await load('nemotron-parse', [other], words);
		const { forgetPack, howMuchOfPack } = await visit();
		await forgetPack(NAME);
		expect(await howMuchOfPack(NAME, 100)).toBe('none');
		expect(await howMuchOfPack('nemotron-parse', 50)).toBe('all');
		await forgetPack('nemotron-parse');
		expect(kept()).toEqual([]);
		// And removing what is not there is no fault.
		await forgetPack(NAME);
	});

	it('nothing is kept where that is not wanted', async () => {
		const { packFiles } = await visit();
		const files = await packFiles(NAME, { ...how, keeps: false });
		await files.json(WORDS);
		expect(await files.get(await files.head(GRAPH), () => {})).toMatchObject({ kept: false });
		expect(kept()).toEqual([]);
	});

	it('its worker starts with what was downloaded, without its server', async () => {
		/** Load it in a worker of its own. */
		const start = async () => {
			vi.resetModules();
			made.sessions = 0;
			vi.stubGlobal('addEventListener', () => {});
			let onmessage = (_: { data: object }) => {};
			const loaded = new Promise<void>((resolve, reject) => {
				vi.stubGlobal('self', {
					addEventListener: (_: string, listen: typeof onmessage) => (onmessage = listen),
					postMessage: (said: WorkerResponse) => {
						if (said.type === 'result') resolve();
						else if (said.type === 'error') reject(new Error(said.error.message));
					},
				});
			});
			await import('./reader.worker');
			const { store, files } = PAGE_MODELS['page-reader'];
			const options = { ortBase: '/ort/', selfcheckBase: '/', pack: 'auto', backend: 'auto', cache: true };
			onmessage({ data: { ...files, ...options, store, type: 'initialize', id: '1' } });
			return loaded;
		};
		const { log, info, debug, warn, error } = console;
		await start();
		// The three graphs with their weights, and the tokenizer's two files.
		const ofModel = () => fetched.filter((url) => url.startsWith('https://huggingface.co/'));
		expect([ofModel().length, made.sessions]).toEqual([8, 3]);
		isOnline = false;
		await start();
		expect([ofModel().length, made.sessions]).toEqual([8, 3]);
		Object.assign(console, { log, info, debug, warn, error });
	});
});

it('a file that is still arriving in the browser does not make a model whole', async () => {
	vi.stubGlobal('location', new URL('https://app.example/'));
	await load();
	const { howMuchOfPack } = await visit();
	const { files } = browser.folders.get(NAME)!;
	const [name] = files.keys();
	files.set(`${name}.part`, new Uint8Array(1000));
	expect(await howMuchOfPack(NAME, 1000)).toBe('some');
	files.set(name, new Uint8Array(1000));
	expect(await howMuchOfPack(NAME, 1000)).toBe('all');
});

describe("in the desktop app's folder", () => {
	beforeEach(() => void vi.stubGlobal('location', new URL('tauri://localhost/')));

	it('the files of another version of a model make room for the new ones', async () => {
		await load();
		const [graph, words] = [GRAPH, WORDS].map((url) => url.replace('/1/', '/2/'));
		await load(NAME, [graph], words);
		expect(kept().filter((name) => name.includes('/resolve/1/'))).toEqual([]);
		const { howMuchOfPack } = await visit();
		expect(await howMuchOfPack(NAME, 0)).toBe('all');
	});

	it('is what a worker reads that cannot wait, a piece at a time', async () => {
		await load();
		const { packFiles } = await visit();
		const files = await packFiles(NAME, how);
		const { size, readNow } = await files.get(await files.head(WEIGHTS), () => {});
		expect(size).toBe(bytesOf(WEIGHTS).length);
		expect(readNow(2, 9)).toEqual(bytesOf(WEIGHTS).slice(2, 9));
		expect(readNow()).toEqual(bytesOf(WEIGHTS));
	});

	it('is nothing that came with the app itself', async () => {
		const own = ['/nemotron-parse/draft.onnx', 'tauri://localhost/decoders/a.onnx'];
		const { got } = await load(NAME, [...own, GRAPH]);
		expect(got.map((file) => file.kept)).toEqual([false, false, true]);
		expect(kept().filter((name) => /draft|decoders/.test(name))).toEqual([]);
		const { howMuchOfPack } = await visit();
		expect(await howMuchOfPack(NAME, 0)).toBe('all');
	});

	it('is nothing of a file that it had no room for, and the model is there all the same', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { packFiles } = await visit();
		const files = await packFiles(NAME, how);
		await files.expect([GRAPH]);
		// Room for what says that a file is on its way, and not for the file.
		desktop.room.left = 1;
		const got = await whole(await files.get(await files.head(GRAPH), () => {}));
		expect(got).toMatchObject({ kept: false, data: bytesOf(GRAPH) });
		expect(got.keepError).toBeTruthy();
		expect(kept().filter((name) => name.includes('decoder'))).toEqual([]);
	});
});
