// ra-atr's own.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_MODELS } from '../reader-config';
import { desktopFolder, PrivateFiles } from '../stores.fixtures';
import type { Download } from './download';
import type { Addresses } from './pack-files';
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

/** Where a version of a model has its files. */
const of = (version: number): Addresses => ({
	modelBase: `https://files.example/resolve/${version}/web/`,
	packFolders: { fp16: '../fp16' },
	tokenizerBase: `https://files.example/resolve/${version}/`,
});
const FROM = of(1);
const AT = `${FROM.modelBase}fast32w16d/`;
const GRAPH = `${AT}decoder.onnx`;
const WEIGHTS = `${AT}decoder.onnx_data`;
const WORDS = `${FROM.tokenizerBase}tokenizer.json`;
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
const how = { keeps: true, allocate: (size: number) => new ArrayBuffer(size), from: FROM };

/** All that a page reader fetches for its start. */
async function load(name = NAME, urls = [GRAPH, WEIGHTS], words = WORDS, from = FROM) {
	const { packFiles } = await visit();
	const files = await packFiles(name, { ...how, from });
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

/** The addresses that the files on this computer came from. */
const cameFrom = () => {
	const inBrowser = [...browser.folders.values()].flatMap(({ files }) => [...files.values()]);
	return [...desktop.files.values(), ...inBrowser].flatMap(
		(bytes) => /^\{"at":"(.+)"\}$/.exec(new TextDecoder().decode(bytes))?.[1] ?? [],
	);
};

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
		expect(await howMuchOfPack(NAME, 100, FROM)).toBe('none');
		const first = await load();
		const isKept = { kept: true, keepError: undefined };
		expect(first.got).toMatchObject([
			{ ...isKept, fromCache: false, data: bytesOf(GRAPH) },
			{ ...isKept, fromCache: false, data: bytesOf(WEIGHTS) },
		]);
		expect(await howMuchOfPack(NAME, 100, FROM)).toBe('all');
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
		expect(await howMuchOfPack(NAME, 100, FROM)).toBe('some');
		breaksOff = false;
		expect((await load()).got).toMatchObject([{ fromCache: true }, { fromCache: false }]);
	});

	it('nothing is left of it once it is removed, and another model stays', async () => {
		const [other, words] = [`${AT}other.onnx`, `${AT}other.json`];
		await load();
		await load('nemotron-parse', [other], words);
		const { forgetPack, howMuchOfPack } = await visit();
		await forgetPack(NAME);
		expect(await howMuchOfPack(NAME, 100, FROM)).toBe('none');
		expect(await howMuchOfPack('nemotron-parse', 50, FROM)).toBe('all');
		await forgetPack('nemotron-parse');
		expect(kept()).toEqual([]);
		// And removing what is not there is no fault.
		await forgetPack(NAME);
	});

	it('its former version is told from the one that is read with, and makes room for that', async () => {
		await load();
		const { packFiles, howMuchOfPack } = await visit();
		expect(await howMuchOfPack(NAME, 100, of(2))).toBe('former');
		const [graph, weights, words] = [GRAPH, WEIGHTS, WORDS].map((url) => url.replace('/1/', '/2/'));
		// A part of the new one has come.
		const files = await packFiles(NAME, { ...how, from: of(2) });
		await files.expect([graph, weights, words]);
		await files.get(await files.head(graph), () => {});
		expect(cameFrom()).toEqual([graph]);
		expect(await howMuchOfPack(NAME, 1000, of(2))).toBe('some');
		await load(NAME, [graph, weights], words, of(2));
		expect(await howMuchOfPack(NAME, 100, of(2))).toBe('all');
		expect(cameFrom().toSorted()).toEqual([graph, weights, words].toSorted());
		// The one before it is the other one now.
		expect(await howMuchOfPack(NAME, 100, FROM)).toBe('former');
	});

	it('nothing is kept where that is not wanted', async () => {
		const { packFiles } = await visit();
		const files = await packFiles(NAME, { ...how, keeps: false });
		await files.json(WORDS);
		await files.expect([GRAPH]);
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
	expect(await howMuchOfPack(NAME, 1000, FROM)).toBe('some');
	files.set(name, new Uint8Array(1000));
	expect(await howMuchOfPack(NAME, 1000, FROM)).toBe('all');
});

describe('in a browser', () => {
	beforeEach(() => void vi.stubGlobal('location', new URL('https://app.example/')));

	it('what the same version has for another graphics card, or for none, stays', async () => {
		const others = ['web/fast16', 'fp16'].map((pack) => `${FROM.tokenizerBase}${pack}/vision.onnx`);
		await load(NAME, others);
		await load();
		expect(cameFrom().toSorted()).toEqual([...others, GRAPH, WEIGHTS, WORDS].toSorted());
	});

	it('the files of a model that takes them from several places are all of its version', async () => {
		const [here, there] = ['1/fp16/decoder.onnx_data', '3/draft/model.safetensors'].map(
			(path) => `https://files.example/resolve/${path}`,
		);
		const from = (draft: string) => {
			const files = {
				vision_encoder: {},
				decoder_model_merged: { 'decoder.onnx_data': here },
				draft: { 'model.safetensors': draft },
			};
			const own = { graphs: '/own/', files, table: { file: 'decoder.onnx_data', offset: 0, length: 1 } };
			return { modelBase: '', tokenizerBase: 'https://files.example/resolve/1/fp16/', own };
		};
		const words = 'https://files.example/resolve/1/fp16/tokenizer.json';
		await load('nemotron-parse', [here, there], words, from(there));
		const { howMuchOfPack } = await visit();
		expect(await howMuchOfPack('nemotron-parse', 100, from(there))).toBe('all');
		await load('nemotron-parse', [here, there], words, from(there));
		expect(fetched).toHaveLength(3);
		// One of the places has another version.
		await load('nemotron-parse', [here], words, from(there.replace('/3/', '/4/')));
		expect(cameFrom().toSorted()).toEqual([here, words].toSorted());
	});

	it('what came with the app itself is not kept a second time, and asked for anew', async () => {
		const asked = vi.fn(answer);
		vi.stubGlobal('fetch', asked);
		const own = 'https://app.example/nemotron-parse/draft.onnx';
		const { got } = await load(NAME, [own, GRAPH]);
		expect(got.map((file) => file.kept)).toEqual([false, true]);
		expect(cameFrom().toSorted()).toEqual([GRAPH, WORDS].toSorted());
		// The browser may have it of an earlier version of the app, at the same address.
		expect(asked).toHaveBeenCalledWith(own, { cache: 'no-cache' });
	});

	it('a file whose name does not say where it came from is taken for one of this version', async () => {
		const files = new Map([['fast32w16d__decoder.onnx__7__0a1b2c3d', new Uint8Array(7)]]);
		browser.folders.set(NAME, Object.assign(await browser.getDirectoryHandle(NAME, { create: true }), { files }));
		const { packFiles, howMuchOfPack } = await visit();
		expect(await howMuchOfPack(NAME, 7, FROM)).toBe('all');
		await (await packFiles(NAME, how)).expect([GRAPH]);
		expect([...files.keys()]).toHaveLength(1);
	});
});

describe("in the desktop app's folder", () => {
	beforeEach(() => void vi.stubGlobal('location', new URL('tauri://localhost/')));

	it('the files of another version of a model make room for the new ones', async () => {
		await load();
		const [graph, words] = [GRAPH, WORDS].map((url) => url.replace('/1/', '/2/'));
		await load(NAME, [graph], words, of(2));
		expect(kept().filter((name) => name.includes('/resolve/1/'))).toEqual([]);
		const { howMuchOfPack } = await visit();
		expect(await howMuchOfPack(NAME, 0, of(2))).toBe('all');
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
		expect(await howMuchOfPack(NAME, 0, FROM)).toBe('all');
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
