import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { engine, library, isTauri, adapterOf } = vi.hoisted(() => ({
	engine: {
		id: 'page-reader',
		model: { name: { en: 'Swemotron-HTR' } } as object | null,
		fit: { on: 'card' } as object | null,
		phase: 'ready',
		failure: null as object | null,
	},
	library: { keeps: true },
	isTauri: vi.fn(() => false),
	adapterOf: vi.fn(async (): Promise<object | null> => null),
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri }));
vi.mock('#lib/engine/engine.svelte.ts', () => ({ engine }));
vi.mock('#lib/library/library.svelte.ts', () => ({ library }));
vi.mock('#lib/i18n.svelte.ts', () => ({ getLocale: () => 'sv' }));
vi.mock('#lib/version.ts', () => ({ versionText: '0.0.0 (abc1234)' }));
vi.mock('#lib/webgpu.ts', () => ({ adapterOf }));

const { aboutHere } = await import('./here.ts');

const card = (over: object = {}) => ({
	info: { vendor: 'nvidia', architecture: 'blackwell', description: '' },
	features: new Set(['subgroups']),
	limits: { maxBufferSize: 2 ** 32 },
	...over,
});
const browser = (over: object = {}) =>
	vi.stubGlobal('navigator', {
		userAgent: 'Chrome 151',
		hardwareConcurrency: 8,
		deviceMemory: 16,
		gpu: {},
		...over,
	});

beforeEach(() => {
	browser();
	const self = {};
	vi.stubGlobal('self', self);
	vi.stubGlobal('parent', self);
	vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900, devicePixelRatio: 2 });
	vi.stubGlobal('isSecureContext', true);
	vi.stubGlobal('SharedArrayBuffer', class {});
	adapterOf.mockResolvedValue(card());
	Object.assign(engine, { id: 'page-reader', fit: { on: 'card' }, phase: 'ready', failure: null });
	engine.model = { name: { en: 'Swemotron-HTR' } };
	library.keeps = true;
	return () => vi.unstubAllGlobals();
});
afterEach(() => isTauri.mockReturnValue(false));

const said = async () => Object.fromEntries(await aboutHere());

describe('where the app runs', () => {
	it('is told with what helps to look into a problem', async () => {
		expect(await said()).toEqual({
			'ra-atr': '0.0.0 (abc1234), in a browser',
			Browser: 'Chrome 151',
			Graphics: 'nvidia blackwell, with subgroups, buffers up to 4096 MB',
			Computer: 'at least 16 GB of memory, 8 threads',
			'Reads with': 'Swemotron-HTR on the graphics card: ready',
			Window: '1440 × 900 at 2×, sv',
			Pages: 'kept in this browser',
		});
	});

	it('may be inside another page, or the desktop app', async () => {
		vi.stubGlobal('parent', {});
		expect((await said())['ra-atr']).toContain('inside another page');
		isTauri.mockReturnValue(true);
		expect((await said())['ra-atr']).toContain('the desktop app');
	});

	it('may have no graphics card for the app, and says why', async () => {
		adapterOf.mockResolvedValue(null);
		expect((await said()).Graphics).toBe('WebGPU, but no graphics card for it');
		browser({ gpu: undefined });
		expect((await said()).Graphics).toBe('no WebGPU');
		vi.stubGlobal('isSecureContext', false);
		expect((await said()).Graphics).toBe('no WebGPU: the page did not come over https');
	});

	it('has a card that says little of itself', async () => {
		adapterOf.mockResolvedValue(card({ info: undefined, features: new Set() }));
		expect((await said()).Graphics).toBe('no name, without shader-f16, buffers up to 4096 MB');
		adapterOf.mockResolvedValue(card({ features: new Set(['subgroups', 'shader-f16']) }));
		expect((await said()).Graphics).toContain('with shader-f16 and subgroups');
	});

	it('says what is missing: memory that is not told or not shared, and pages that are not kept', async () => {
		browser({ deviceMemory: undefined });
		vi.stubGlobal('SharedArrayBuffer', undefined);
		library.keeps = false;
		expect(await said()).toMatchObject({
			Computer: 'memory not told, 8 threads, of which a page gets one',
			Pages: 'not kept: this browser stores nothing',
		});
	});

	it('names no server, and says what is wrong with what reads', async () => {
		Object.assign(engine, {
			id: 'endpoint',
			model: null,
			fit: null,
			phase: 'failed',
			failure: { trouble: 'unreachable', detail: 'http://gpu.example' },
		});
		const { 'Reads with': reads } = await said();
		expect(reads).toBe('a server with a page reader (OpenAI’s API): failed (unreachable)');
		Object.assign(engine, { phase: 'failed', failure: { detail: 'http://gpu.example' } });
		expect((await said())['Reads with']).not.toContain('gpu.example');
		Object.assign(engine, { model: { name: { en: 'Tridis' } }, fit: { on: 'processor' } });
		expect((await said())['Reads with']).toBe('Tridis on the processor: failed');
		engine.fit = null;
		expect((await said())['Reads with']).toBe('Tridis on this computer: failed');
	});
});
