// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { failureOf } from './lib/engine/failure.ts';
import { untold, type Told } from './lib/trouble.ts';

/** The runtime makes sessions, and the picture of a line fails as the test says. */
const { runtime, failing } = vi.hoisted(() => {
	const session = { inputNames: [], outputNames: [], inputMetadata: [] };
	return {
		runtime: {
			env: { wasm: {}, webgpu: {} },
			InferenceSession: { create: async () => session },
		},
		failing: { with: new Error() },
	};
});
vi.mock('onnxruntime-web/wasm', () => runtime);
vi.mock('onnxruntime-web/webgpu', () => runtime);
vi.mock('./lib/pictures', () => ({
	Pictures: class {
		of = () => Promise.reject(failing.with);
	},
}));
vi.mock('./lib/tokenizer', () => ({
	createTokenizer: () => ({}),
	ByteLevelDecoder: class {
		decode = () => '';
	},
}));
vi.mock('./lib/model-cache', () => {
	const files = { vision: {}, decoder: {} };
	const config = { format: 1, vocab: 1, hidden: 1, files, cpu_nodes: [], eos_token_ids: [] };
	const file = (name: string) =>
		name === 'config'
			? new TextEncoder().encode(JSON.stringify(config))
			: name === 'tokenizer'
				? new TextEncoder().encode('{}')
				: new Uint8Array(2).buffer;
	return { downloadAndCacheModel: async (_: string, name: string) => file(name) };
});

type Message = { type: string; payload: Told & { failed?: string } };
let told: Message[];

beforeEach(() => {
	told = [];
	vi.resetModules();
	vi.spyOn(console, 'log').mockImplementation(() => {});
	const { error } = console;
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.stubGlobal('self', {
		location: { origin: 'http://app.example' },
		postMessage: (message: Message) => told.push(message),
	});
	vi.stubGlobal('addEventListener', () => {});
	vi.stubGlobal('navigator', { gpu: {}, hardwareConcurrency: 4 });
	return () => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		console.error = error;
	};
});

const WORKERS = [
	['TrOCR', () => import('./worker-transcribe.ts')],
	['MiniCPM-OCR', () => import('./worker-transcribe-minicpm.ts')],
] as const;

/** What the worker tells of a line that fails so. */
async function toldOf(load: () => Promise<unknown>, error: Error): Promise<Message[]> {
	failing.with = error;
	await load();
	const tell = (type: string, payload: object) =>
		self.onmessage?.({ data: { type, payload } } as MessageEvent);
	await tell('load_models', { baseUrl: 'http://files.example' });
	expect(told.at(-1)).toEqual({ type: 'ready' });
	told = [];
	const bbox = { x: 0, y: 0, w: 10, h: 10 };
	void tell('transcribe_line', { imageId: 'page', regionId: 'region', lineIndex: 0, bbox });
	await vi.waitUntil(() => told.some(({ type }) => type === 'line_done'));
	return told;
}

it.each(WORKERS)('%s: a runtime that broke off is told of beside the line', async (_, load) => {
	const [first, line] = await toldOf(load, new WebAssembly.RuntimeError('unreachable'));
	expect(first.type).toBe('error');
	expect(failureOf(untold(first.payload)).trouble).toBe('broken');
	expect(line).toMatchObject({ type: 'line_done', payload: { failed: 'unreachable' } });
});

it.each(WORKERS)('%s: so is a graphics card whose memory is full', async (_, load) => {
	const [first] = await toldOf(load, new Error('WebGPU device error(3): out of memory'));
	expect(first.type).toBe('error');
	expect(failureOf(untold(first.payload)).trouble).toBe('memory');
});

it.each(WORKERS)('%s: a line that cannot be read is no more than that', async (_, load) => {
	const all = await toldOf(load, new Error('No image data for page'));
	expect(all).toMatchObject([{ type: 'line_done', payload: { failed: 'No image data for page' } }]);
});
