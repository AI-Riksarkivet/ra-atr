// @vitest-environment node
import type { EndpointProblem, OwnPrompt } from '@ra-atr/reading';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note } from '#lib/log/note.ts';
import { CUT_OFF, named } from '#lib/trouble.ts';

const {
	servedAt,
	endpointReader,
	isOurs,
	protocolReader,
	asksFirst,
	askLeave,
	findGpuServer,
	LOCAL_GPU_SERVERS,
	useGpuServer,
	remembered,
	prompts,
	keepPrompt,
	blocks,
	lines,
	graphics,
	hasRoomFor,
	keptOf,
	forgetFormer,
	watchScreen,
	waits,
	tryClaude,
	claudeReader,
} = vi.hoisted(() => {
	const prompts = new Map<string, OwnPrompt | null>();
	const keepPrompt = vi.fn((name: string, own: OwnPrompt | null | undefined) => {
		if (own === undefined) prompts.delete(name);
		else prompts.set(name, own);
	});
	const isOurs = vi.fn(async (_: AbortSignal) => false);
	return {
		endpointReader: vi.fn((_: { onbusy?: (isBusy: boolean) => void; prompt?: OwnPrompt }) => ({
			model: 'reader',
			isOurs,
		})),
		isOurs,
		protocolReader: vi.fn((): object => ({})),
		servedAt: vi.fn(async (_: string): Promise<object> => ({
			kind: 'openai',
			models: [{ name: 'reader' }],
		})),
		tryClaude: vi.fn(async (_: string): Promise<void> => {}),
		claudeReader: vi.fn((_: { key: string; onused: (used: object) => void }) => ({})),
		asksFirst: vi.fn(async (_: string) => false),
		askLeave: vi.fn(async (_: string): Promise<string | null> => null),
		findGpuServer: vi.fn(async (_: string): Promise<string | null> => null),
		LOCAL_GPU_SERVERS: [] as string[],
		useGpuServer: vi.fn((_: string) => {}),
		remembered: {
			engine: null as string | null,
			connection: null as object | null,
			claudeKey: null as string | null,
			promptFor: (name: string) => prompts.get(name),
			keepPrompt,
		},
		/** What the person has the models asked. */
		prompts,
		keepPrompt,
		/** The models on this computer: those that read whole pages, and those that read lines. */
		blocks: {
			load: vi.fn(async (_: object) => {}),
			unload: vi.fn(),
			state: { step: '' },
			loaded: undefined as object | undefined,
		},
		lines: { loadModels: vi.fn(async (_: object) => {}), unload: vi.fn() },
		/** What the browser says of the graphics card, and what is in it of the models. */
		graphics: vi.fn(async (): Promise<unknown> => ({ maker: 'NVIDIA', isBuiltIn: false })),
		hasRoomFor: vi.fn(async (_: number) => true),
		keptOf: vi.fn(async (_: string) => 'none'),
		forgetFormer: vi.fn(async () => {}),
		watchScreen: vi.fn((_on: string | null | undefined) => () => ({})),
		/** The waits between two tries, after how many tries each was, and what ends the last one. */
		waits: { after: [] as number[], end: () => {} },
	};
});
vi.mock('./pause.ts', () => ({
	waitAfter: (tries: number) => tries,
	pause: (tries: number, signal: AbortSignal) =>
		new Promise<void>((resolve) => {
			waits.after.push(tries);
			waits.end = resolve;
			signal.addEventListener('abort', () => resolve());
		}),
}));
vi.mock('@ra-atr/reading', async (original) => ({
	...(await original<typeof import('@ra-atr/reading')>()),
	servedAt,
	endpointReader,
	protocolReader,
	asksFirst,
	askLeave,
	tryClaude,
	claudeReader,
}));
vi.mock('./engines.ts', async (original) => ({
	...(await original<typeof import('./engines.ts')>()),
	keptOf,
	forgetFiles: async () => {},
	forgetFormer,
}));
vi.mock('./remembered.ts', () => ({ remembered }));
vi.mock('./standstill.ts', () => ({ watchScreen }));
vi.mock('#lib/webgpu.ts', () => ({ graphics, hasRoomFor }));
vi.mock('#lib/gpu-client.ts', () => ({
	findGpuServer,
	LOCAL_GPU_SERVERS,
	useGpuServer,
}));
vi.mock('#lib/library/library.svelte.ts', () => ({ library: {} }));
vi.mock('#lib/reader-state.svelte.ts', () => ({
	PageReaderState: class {
		load = blocks.load;
		unload = blocks.unload;
		client = blocks;
	},
}));
vi.mock('#lib/worker-state.svelte.ts', () => ({
	HTRWorkerState: class {
		loadModels = lines.loadModels;
		unload = lines.unload;
		modelProgress = {};
	},
}));

const away = () => servedAt.mockRejectedValue(new Error('nobody there'));
/** The app as it is after a visit that ended with this server. */
async function started() {
	vi.resetModules();
	const { engine } = await import('./engine.svelte.ts');
	await engine.start();
	return engine;
}

/** What the app has noted since it was started, and what it notes from now on. */
async function notesOf(): Promise<Note[]> {
	const { onNote } = await import('#lib/log/note.ts');
	const notes: Note[] = [];
	onNote((noted) => void notes.push(noted));
	return notes;
}

beforeEach(() => {
	for (const level of ['warn', 'error'] as const)
		vi.spyOn(console, level).mockImplementation(() => {});
	blocks.state.step = '';
	blocks.loaded = undefined;
	waits.after = [];
	servedAt.mockReset();
	servedAt.mockResolvedValue({ kind: 'openai', models: [{ name: 'reader', title: 'Reader' }] });
	asksFirst.mockResolvedValue(false);
	findGpuServer.mockReset();
	findGpuServer.mockResolvedValue(null);
	LOCAL_GPU_SERVERS.length = 0;
	for (const mock of [useGpuServer, blocks.load, blocks.unload, lines.loadModels, lines.unload])
		mock.mockReset();
	for (const mock of [graphics, hasRoomFor, keptOf]) mock.mockReset();
	const connection = { address: 'http://gpu.example', name: 'reader' };
	Object.assign(remembered, { engine: 'endpoint', connection, claudeKey: null });
	tryClaude.mockReset();
	claudeReader.mockClear();
	prompts.clear();
	for (const mock of [endpointReader, keepPrompt]) mock.mockClear();
	isOurs.mockReset();
	isOurs.mockResolvedValue(false);
	return () => vi.unstubAllGlobals();
});

it('the server of the last visit is taken up when the app starts', async () => {
	const engine = await started();
	expect(engine.phase).toBe('ready');
	expect(engine.name).toBe('Reader');
});

it('what an earlier version of the app downloaded goes when this one starts', async () => {
	forgetFormer.mockClear();
	await started();
	expect(forgetFormer).toHaveBeenCalledOnce();
});

it('a model on a server is recorded by the name that the server has for it', async () => {
	const engine = await started();
	const name = 'Gabriel/diffu-nemotron-parse-htr';
	servedAt.mockResolvedValue({ kind: 'openai', models: [{ name, title: 'Swemotron-HTR' }] });
	await engine.connect('http://gpu.example');
	expect([engine.name, engine.recordName]).toEqual(['Swemotron-HTR', name]);
	engine.select('page-reader');
	expect([engine.name, engine.recordName]).toEqual(['Swemotron-HTR', name]);
	// One with the model protocol has a name of its own for it, and says which version it is.
	const models = [{ name: 'htr', title: 'Handskrift' }];
	servedAt.mockResolvedValue({ kind: 'protocol', models });
	protocolReader.mockReturnValue({ version: '2.1' });
	await engine.connect('http://models.example');
	expect([engine.name, engine.recordName]).toEqual(['Handskrift', 'Handskrift 2.1']);
});

describe('what a model on a server is asked', () => {
	const GENERAL = expect.stringMatching(/^Read the text on this page/);
	/** The app connected by hand to a server with these models. */
	async function connected(models: string[], wanted?: string) {
		const engine = await started();
		servedAt.mockResolvedValue({
			kind: 'openai',
			models: models.map((name) => ({ name, title: name, root: `/models/${name}` })),
		});
		endpointReader.mockClear();
		expect(await engine.connect('http://gpu.example', 'key', wanted)).toBeNull();
		return engine;
	}
	const last = () => endpointReader.mock.lastCall![0];

	it('is nothing that a person can say to one of this project', async () => {
		const engine = await connected(['llama', 'swemotron-htr']);
		expect(engine.connection!.model).toBe('swemotron-htr');
		expect(engine.asked).toBeNull();
		expect(last()).toMatchObject({ url: 'http://gpu.example', key: 'key', name: 'swemotron-htr' });
		expect(isOurs).not.toHaveBeenCalled();
		engine.askIn('Läs sidan.');
		engine.askForRegions(true);
		expect(keepPrompt).not.toHaveBeenCalled();
	});

	it('is what its authors say, where it is known, and nobody has to find out what it is', async () => {
		const engine = await connected(['swemotron-htr', 'LightOnOCR-3-1B'], 'LightOnOCR-3-1B');
		const usual = { words: 'grounding', isKnown: true };
		expect(engine.asked).toEqual({ words: 'grounding', usual });
		expect(engine.blocks.remote).toBe(endpointReader.mock.results.at(-1)!.value);
		expect(last()).toMatchObject({ name: 'LightOnOCR-3-1B', root: '/models/LightOnOCR-3-1B' });
		expect(last().prompt).toBeUndefined();
		expect(isOurs).not.toHaveBeenCalled();
		// It goes with the server.
		engine.select('page-reader');
		expect([engine.asked, engine.blocks.remote]).toEqual([null, null]);
	});

	it('is what the person says instead, from then on and on later visits', async () => {
		const engine = await connected(['qwen']);
		expect(engine.asked).toEqual({ words: GENERAL, usual: { words: GENERAL, isKnown: false } });
		engine.askIn('Läs sidan.');
		const prompt = { words: 'Läs sidan.' };
		expect(engine.asked).toMatchObject({ ...prompt, own: prompt });
		expect(last()).toMatchObject({ name: 'qwen', key: 'key', prompt });
		const next = await connected(['qwen']);
		expect(next.asked!.words).toBe('Läs sidan.');
		expect(last().prompt).toEqual(prompt);
		next.askIn('');
		expect([next.asked!.words, last().prompt]).toEqual(['', { words: '' }]);
		next.askIn(next.asked!.usual.words);
		expect(prompts.size).toBe(0);
		expect([next.asked!.own, last().prompt]).toEqual([undefined, undefined]);
	});

	it('is to answer by regions where the person wants that, in other words or in theirs', async () => {
		const engine = await connected(['qwen']);
		const { usual } = engine.asked!;
		engine.askForRegions(true);
		expect(last().prompt).toEqual({ asRegions: true });
		expect(engine.asked).toEqual({
			words: engine.asked!.usual.words,
			usual: { words: GENERAL, isKnown: false },
			own: { asRegions: true },
		});
		// These say nothing of Markdown.
		expect(engine.asked!.words).not.toBe(usual.words);
		engine.askIn('Läs sidan.');
		expect(last().prompt).toEqual({ words: 'Läs sidan.', asRegions: true });
		const next = await connected(['qwen']);
		expect(next.asked!.own).toEqual({ words: 'Läs sidan.', asRegions: true });
		next.askForRegions(false);
		expect(last().prompt).toEqual({ words: 'Läs sidan.' });
		next.askIn(usual.words);
		expect(next.asked).toEqual({ words: usual.words, usual, own: undefined });
		expect(prompts.size).toBe(0);
	});

	it('has a form of its own where the model is known, whatever was chosen before that', async () => {
		prompts.set('glm-ocr', { asRegions: true });
		const engine = await connected(['glm-ocr']);
		expect(engine.asked).toMatchObject({ usual: { isKnown: true }, own: undefined });
	});

	it('is nothing after all where one with a name that tells nothing is of this project', async () => {
		isOurs.mockResolvedValue(true);
		const engine = await connected(['reader']);
		await vi.waitUntil(() => engine.asked === null);
		expect([...prompts]).toEqual([['reader', null]]);
		// It is known on the next visit, when nobody asks a server anything before there is something to read.
		isOurs.mockClear();
		const next = await started();
		expect(next.asked).toBeNull();
		expect(isOurs).not.toHaveBeenCalled();
		// A server that does not say so once more takes nothing back.
		isOurs.mockRejectedValueOnce(new Error('gone'));
		await next.connect('http://gpu.example');
		await vi.waitUntil(() => isOurs.mock.settledResults.length > 0);
		expect([...prompts]).toEqual([['reader', null]]);
		// Another one may have come under that name.
		isOurs.mockResolvedValue(false);
		await next.connect('http://gpu.example');
		await vi.waitUntil(() => next.asked !== null);
		expect(prompts.size).toBe(0);
	});

	it('is nothing then also where it was changed before the server has said so', async () => {
		let say!: (isOurs: boolean) => void;
		isOurs.mockImplementation(() => new Promise((resolve) => (say = resolve)));
		const engine = await connected(['reader']);
		engine.askForRegions(true);
		engine.askIn('Läs sidan.');
		expect([...prompts]).toEqual([['reader', { words: 'Läs sidan.', asRegions: true }]]);
		say(true);
		await vi.waitUntil(() => engine.asked === null);
		expect([...prompts]).toEqual([['reader', null]]);
	});

	it.each([
		['does not say', () => Promise.reject(new Error('gone')), 'reader'],
		[
			'says it when another reads',
			() => new Promise<boolean>((yes) => setTimeout(yes, 5, true)),
			'',
		],
	])('stays as it is where the server %s', async (_, answer, wanted) => {
		prompts.set('reader', { words: 'Läs sidan.' });
		isOurs.mockImplementation(answer);
		const engine = await connected(['reader', 'glm-ocr'], 'reader');
		if (!wanted) await engine.connect('http://gpu.example', 'key', 'glm-ocr');
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect([...prompts]).toEqual([['reader', { words: 'Läs sidan.' }]]);
		expect(engine.asked!.words).toBe(wanted ? 'Läs sidan.' : engine.asked!.usual.words);
	});
});

it('a server with a page reader is given several pages at once, and fewer when that is too much', async () => {
	const engine = await started();
	expect(engine.atOnce).toBe(4);
	const { onbusy } = endpointReader.mock.lastCall![0];
	onbusy!(true);
	expect(engine.atOnce).toBe(3);
	for (let i = 0; i < 5; i++) onbusy!(true);
	expect(engine.atOnce).toBe(1);
	// It is busy for as long as one of them waits, and takes no more after that.
	for (let i = 0; i < 5; i++) onbusy!(false);
	expect([engine.serverIsBusy, engine.atOnce]).toEqual([true, 1]);
	onbusy!(false);
	expect([engine.serverIsBusy, engine.atOnce]).toEqual([false, 1]);
	// Another one, or the same one asked anew, may have more room.
	await engine.connect('http://gpu.example');
	expect(engine.atOnce).toBe(4);
	engine.select('page-reader');
	expect(engine.atOnce).toBe(1);
});

it('a server is noted when it is connected and when it fails, and not where it is or what it is called', async () => {
	const engine = await started();
	const notes = await notesOf();
	const { length } = notes;
	const { EndpointError } = await import('@ra-atr/reading');
	servedAt.mockRejectedValue(new EndpointError('key', '401'));
	engine.letGo();
	await engine.ready();
	expect(length).toBe(1);
	expect(notes).toMatchObject([
		{
			level: 'info',
			name: 'engine.start',
			what: 'A server was connected',
			facts: { engine: 'endpoint', on: 'server' },
		},
		{
			level: 'warning',
			name: 'engine.fail',
			facts: { engine: 'endpoint', on: 'server', trouble: 'key' },
		},
	]);
	expect(JSON.stringify(notes)).not.toMatch(/gpu\.example|[rR]eader/);
	// One of the project's own, too.
	findGpuServer.mockResolvedValue('A card');
	await engine.connect('http://gpu.example');
	expect(notes[2]).toMatchObject({ facts: { engine: 'server', on: 'server' } });
});

it('that it does not answer is told beside the pages once somebody wants to read', async () => {
	away();
	const engine = await started();
	expect([engine.phase, engine.told]).toEqual(['failed', 'off']);
	expect(engine.failure).toEqual({ trouble: 'answer', detail: 'http://gpu.example' });
	expect(await engine.ready()).toBe(false);
	expect([engine.phase, engine.told]).toEqual(['failed', 'failed']);
});

it('and so where that was while it was being asked', async () => {
	let answer = (_: Error) => {};
	servedAt.mockImplementation(() => new Promise((_, no) => (answer = no)));
	vi.resetModules();
	const { engine } = await import('./engine.svelte.ts');
	const start = engine.start();
	await vi.waitUntil(() => engine.phase === 'loading');
	expect(engine.told).toBe('off');
	const ready = engine.ready();
	expect(engine.told).toBe('loading');
	await vi.waitUntil(() => servedAt.mock.calls.length > 0);
	answer(new Error('nobody there'));
	expect(await ready).toBe(false);
	await start;
	expect(engine.told).toBe('failed');
});

it('a server that the browser would ask about first is left until somebody wants to read', async () => {
	asksFirst.mockResolvedValue(true);
	const engine = await started();
	expect(servedAt).not.toHaveBeenCalled();
	expect([engine.phase, engine.told]).toEqual(['off', 'off']);
});

describe('Claude', () => {
	it('reads with the person’s key, and what was chosen before it is chosen again after it', async () => {
		const engine = await started();
		expect(await engine.connectClaude('secret')).toBeNull();
		expect([engine.id, engine.phase, engine.gives]).toEqual(['claude', 'ready', 'blocks']);
		expect(engine.recordName).toBe('claude-opus-5-6');
		expect(remembered).toMatchObject({ claudeKey: 'secret', engine: 'endpoint' });
		engine.leaveClaude();
		expect([engine.id, engine.phase]).toEqual(['endpoint', 'off']);
		expect(remembered.claudeKey).toBeNull();
	});

	it('leaves what reads in its place where Anthropic does not take the key', async () => {
		const engine = await started();
		const { EndpointError } = await import('@ra-atr/reading');
		tryClaude.mockRejectedValue(new EndpointError('claudeKey'));
		expect(await engine.connectClaude('wrong')).toBe('claudeKey');
		expect([engine.id, engine.phase]).toEqual(['endpoint', 'ready']);
		expect(remembered.claudeKey).toBeNull();
	});

	it('is there again when the app is loaded anew on the same visit', async () => {
		remembered.claudeKey = 'secret';
		const engine = await started();
		expect([engine.id, engine.phase]).toEqual(['claude', 'ready']);
		expect(claudeReader).toHaveBeenCalledWith(
			expect.objectContaining({ key: 'secret' }),
			expect.anything(),
		);
	});

	it('gives way to a model on this computer, and its key is forgotten', async () => {
		const engine = await started();
		await engine.connectClaude('secret');
		engine.select('page-reader');
		expect(engine.id).toBe('page-reader');
		expect(remembered.claudeKey).toBeNull();
	});

	it('counts what its pages have cost', async () => {
		const engine = await started();
		await engine.connectClaude('secret');
		const { onused } = claudeReader.mock.lastCall![0];
		onused({ input: 5000, output: 1500 });
		onused({ input: 5000, output: 1500 });
		expect(engine.spent.pages).toBe(2);
		expect(engine.spent.dollars).toBeCloseTo(0.1);
	});

	it('puts nothing of its key in the app’s notes', async () => {
		const engine = await started();
		const notes = await notesOf();
		await engine.connectClaude('a-secret-key');
		expect(notes).not.toHaveLength(0);
		expect(JSON.stringify(notes)).not.toContain('a-secret-key');
	});
});

describe('a model on this computer', () => {
	/** The app with this model chosen, that is loaded when the test says so. */
	async function app(id: string) {
		remembered.engine = id;
		vi.resetModules();
		const { engine } = await import('./engine.svelte.ts');
		const loading = Promise.withResolvers<void>();
		for (const load of [blocks.load, lines.loadModels]) load.mockReturnValue(loading.promise);
		const ready = engine.ready();
		await vi.waitUntil(() => engine.phase === 'loading');
		return { engine, ready, loading };
	}

	it.each([
		['page-reader', blocks.load, lines.loadModels],
		['swedish-lion', lines.loadModels, blocks.load],
	])('is loaded once for all that want to read: %s', async (id, load, other) => {
		const { engine, ready, loading } = await app(id);
		const also = engine.ready();
		loading.resolve();
		expect(await Promise.all([ready, also])).toEqual([true, true]);
		expect(await engine.ready()).toBe(true);
		expect([engine.phase, load.mock.calls.length, other.mock.calls.length]).toEqual([
			'ready',
			1,
			0,
		]);
	});

	it.each(['is there', 'fails'])('that is given up stays so when it %s', async (end) => {
		const { engine, ready, loading } = await app('page-reader');
		engine.unload();
		if (end === 'fails') loading.reject(new Error('no memory'));
		else loading.resolve();
		expect(await ready).toBe(false);
		expect([engine.phase, engine.failure]).toEqual(['off', null]);
	});

	it.each([
		['is loaded', 'page-reader', { maker: 'NVIDIA', isBuiltIn: false }],
		['is asked about', 'page-reader', 'noCard'],
		['fails', 'print-reader', 'noCard'],
	])(
		'that is given up before it is known whether there is a graphics card neither %s nor comes back',
		async (_, id, its) => {
			graphics.mockResolvedValue(its);
			remembered.engine = id;
			vi.resetModules();
			const { engine } = await import('./engine.svelte.ts');
			const ready = engine.ready();
			engine.unload();
			expect(await Promise.race([ready, new Promise((stay) => setTimeout(stay, 20))])).toBe(false);
			expect([engine.phase, engine.failure]).toEqual(['off', null]);
			expect(blocks.load).not.toHaveBeenCalled();
		},
	);

	it('that cannot be loaded says why, holds nothing, and can be tried again', async () => {
		const { engine, ready, loading } = await app('page-reader');
		loading.reject(new Error('no such file'));
		expect(await ready).toBe(false);
		expect(engine.phase).toBe('failed');
		expect(engine.failure?.detail).toContain('no such file');
		expect(blocks.unload).toHaveBeenCalledOnce();
		blocks.load.mockResolvedValue();
		expect(await engine.ready()).toBe(true);
		expect([engine.phase, engine.failure]).toEqual(['ready', null]);
	});

	it('is noted when it is started, with how long that took and each step of it', async () => {
		blocks.state.step = 'warmup';
		watchScreen.mockReturnValueOnce(() => ({ stillSeconds: 1.5 }));
		const { engine, ready, loading } = await app('page-reader');
		const notes = await notesOf();
		blocks.loaded = { pack: 'fast32w16d', speed: { estimate: 1.34 } };
		loading.resolve();
		await ready;
		expect(watchScreen).toHaveBeenLastCalledWith('card');
		// A model that reads lines has no such things to tell, and one on the processor has not measured the card.
		engine.select('swedish-lion');
		await engine.ready();
		blocks.loaded = { pack: 'fast32w16d' };
		engine.select('print-reader');
		await engine.ready();
		expect(notes).toMatchObject([
			{
				level: 'info',
				name: 'engine.start',
				what: 'A model was started',
				facts: {
					engine: 'Swemotron-HTR',
					on: 'card',
					pack: 'fast32w16d',
					imageSeconds: 1.3,
					stillSeconds: 1.5,
				},
				took: expect.any(Number),
				steps: { warmup: expect.any(Number) },
			},
			{ facts: { engine: 'Swedish Lion 2024', on: 'processor' } },
			{ facts: { engine: 'Nemotron', on: 'card', pack: 'fast32w16d' } },
		]);
		expect(notes.slice(1).map(({ facts }) => Object.keys(facts!).length)).toEqual([2, 3]);
	});

	it('is noted when it cannot be loaded, as a fault of the app or of what is round it', async () => {
		const { engine, ready, loading } = await app('page-reader');
		const notes = await notesOf();
		loading.reject(new Error('no such file'));
		await ready;
		blocks.load.mockRejectedValue(named(CUT_OFF, new TypeError('Failed to fetch')));
		void engine.ready();
		await vi.waitUntil(() => engine.phase === 'away');
		engine.fail({ detail: '' });
		expect(notes).toMatchObject([
			{
				level: 'error',
				name: 'engine.fail',
				facts: { engine: 'Swemotron-HTR', on: 'card', trouble: 'unknown' },
				fault: { message: 'no such file', stack: expect.any(String) },
			},
			{ level: 'warning', facts: { trouble: 'network' }, fault: { type: CUT_OFF } },
			{ level: 'error', facts: { trouble: 'unknown' } },
		]);
		expect(notes[2]).not.toHaveProperty('fault');
	});

	it('is let go of when its files are removed, and when a server takes its place', async () => {
		const { engine, ready, loading } = await app('page-reader');
		loading.resolve();
		await ready;
		await engine.forget('print-reader');
		expect(engine.phase).toBe('ready');
		await engine.forget('page-reader');
		expect([engine.phase, blocks.unload.mock.calls.length]).toEqual(['off', 1]);
		await engine.ready();
		await engine.connect('http://gpu.example');
		expect([engine.id, blocks.unload.mock.calls.length]).toEqual(['endpoint', 2]);
	});

	it('gives way to a GPU server of the project’s own, too, which reads from then on', async () => {
		const { engine, ready, loading } = await app('page-reader');
		loading.resolve();
		await ready;
		findGpuServer.mockResolvedValue('A card');
		expect(await engine.connect('gpu.example:8000')).toBeNull();
		expect([engine.id, engine.phase, engine.recordName]).toEqual(['server', 'ready', 'A card']);
		expect(blocks.unload).toHaveBeenCalledOnce();
		expect(useGpuServer.mock.lastCall).toEqual(['http://gpu.example:8000']);
	});
});

describe('a model is looked at against this computer before it is downloaded', () => {
	/** The app as somebody finds it who has chosen this model, or none. */
	async function app(id: string | null) {
		remembered.engine = id;
		if (!id) remembered.connection = null;
		return started();
	}

	it('it is the one that reads whole pages, also without a graphics card', async () => {
		vi.stubGlobal('location', { hostname: 'app.example' });
		expect((await app(null)).id).toBe('page-reader');
		graphics.mockResolvedValue('noWebGpu');
		const engine = await app(null);
		expect([engine.id, engine.fit]).toEqual(['page-reader', { on: 'processor' }]);
	});

	it('on the processor it is loaded when the person has said that slow is all right', async () => {
		graphics.mockResolvedValue('noCard');
		const engine = await app('page-reader');
		const ready = engine.ready();
		await vi.waitUntil(() => engine.phase === 'asking');
		engine.answer(false);
		expect(await ready).toBe(false);
		expect([engine.phase, blocks.load.mock.calls.length]).toEqual(['off', 0]);
		const again = engine.ready();
		await vi.waitUntil(() => engine.phase === 'asking');
		engine.answer(true);
		expect(await again).toBe(true);
		// Which holds from then on.
		engine.unload();
		expect(await engine.ready()).toBe(true);
		expect(hasRoomFor).not.toHaveBeenCalled();
	});

	it('nor is that asked where it was told before', async () => {
		graphics.mockResolvedValue('noCard');
		const engine = await app('page-reader');
		engine.answer(true);
		expect(await engine.ready()).toBe(true);
	});

	it('one that was chosen for the processor is not asked about', async () => {
		for (const its of ['noCard', { maker: 'NVIDIA', isBuiltIn: false }]) {
			graphics.mockResolvedValue(its);
			const engine = await app('swedish-lion');
			expect(await engine.ready()).toBe(true);
		}
		expect(lines.loadModels).toHaveBeenCalledTimes(2);
		expect(hasRoomFor).not.toHaveBeenCalled();
	});

	it('one that needs a graphics card says so where there is none', async () => {
		graphics.mockResolvedValue('noWebGpu');
		const engine = await app('print-reader');
		expect(engine.fit).toEqual({ on: null, why: 'noWebGpu' });
		expect(await engine.ready()).toBe(false);
		expect([engine.phase, engine.failure?.trouble]).toEqual(['failed', 'graphics']);
		expect(blocks.load).not.toHaveBeenCalled();
	});

	it('it is not downloaded where the graphics card has no room for it', async () => {
		const engine = await app('page-reader');
		hasRoomFor.mockResolvedValue(false);
		expect(await engine.ready()).toBe(false);
		expect([engine.phase, engine.failure?.trouble]).toEqual(['failed', 'memory']);
		expect(hasRoomFor).toHaveBeenCalledExactlyOnceWith(2.5e9);
		expect(blocks.load).not.toHaveBeenCalled();
		// Other programs may have been closed since.
		hasRoomFor.mockResolvedValue(true);
		expect(await engine.ready()).toBe(true);
		expect(blocks.load).toHaveBeenCalledOnce();
	});

	it('what is here of each is known, also where that is of a former version', async () => {
		const much: Record<string, string> = {
			'page-reader': 'former',
			'print-reader': 'all',
			'swedish-lion': 'some',
		};
		keptOf.mockImplementation(async (id) => much[id] ?? 'none');
		const { kept, begun, former } = await app('page-reader');
		expect([kept, begun, former].map((ids) => [...ids])).toEqual([
			['print-reader'],
			['swedish-lion'],
			['page-reader'],
		]);
	});

	it('one that is here already finds out by itself whether there is room', async () => {
		keptOf.mockResolvedValue('all');
		hasRoomFor.mockResolvedValue(false);
		const engine = await app('page-reader');
		expect(await engine.ready()).toBe(true);
		expect(hasRoomFor).not.toHaveBeenCalled();
	});

	it.each([true, false])(
		'it can be given up meanwhile, whether there is room or not: %s',
		async (is) => {
			const looked = Promise.withResolvers<boolean>();
			hasRoomFor.mockReturnValue(looked.promise);
			const engine = await app('page-reader');
			const ready = engine.ready();
			await vi.waitUntil(() => hasRoomFor.mock.calls.length > 0);
			expect(engine.phase).toBe('loading');
			engine.unload();
			looked.resolve(is);
			expect(await ready).toBe(false);
			expect([engine.phase, engine.failure]).toEqual(['off', null]);
			expect(blocks.load).not.toHaveBeenCalled();
		},
	);
});

describe('while a server has not answered', () => {
	const [LAST, A, B] = ['http://gpu.example', 'http://a.example', 'http://b.example'];
	/** What the servers that were asked answer, by their address. */
	let answers: Map<string, { yes: () => void; no: () => void }>;
	const hasAsked = (address: string) => vi.waitUntil(() => answers.has(address));

	/** The app with servers that answer when the test says so. */
	async function app() {
		vi.resetModules();
		const { engine } = await import('./engine.svelte.ts');
		const { EndpointError } = await import('@ra-atr/reading');
		answers = new Map();
		servedAt.mockImplementation(
			(address) =>
				new Promise((resolve, reject) => {
					answers.set(address, {
						yes: () => resolve({ kind: 'openai', models: [{ name: 'reader', title: 'Reader' }] }),
						no: () => reject(new EndpointError('unreachable')),
					});
				}),
		);
		return { engine, state: () => [engine.phase, engine.connection?.address] };
	}

	it('the one that was chosen after it reads, though it answers later', async () => {
		const { engine, state } = await app();
		const first = engine.connect(A);
		await hasAsked(A);
		const second = engine.connect(B);
		await hasAsked(B);
		answers.get(A)!.yes();
		expect(await first).toBeNull();
		expect(state()).toEqual(['ready', A]);
		answers.get(B)!.yes();
		expect(await second).toBeNull();
		expect(state()).toEqual(['ready', B]);
		expect(remembered.connection).toMatchObject({ address: B });
	});

	it.each(['yes', 'no'] as const)(
		'the one that was chosen after it goes on reading, when its answer comes late: %s',
		async (answer) => {
			const { engine, state } = await app();
			const first = engine.ready();
			await hasAsked(LAST);
			const second = engine.connect(B);
			await hasAsked(B);
			answers.get(B)!.yes();
			expect(await second).toBeNull();
			answers.get(LAST)![answer]();
			expect(await first).toBe(true);
			expect(state()).toEqual(['ready', B]);
			expect(engine.failure).toBeNull();
			expect(remembered.connection).toMatchObject({ address: B });
		},
	);

	it('it is waited for still when the one that was chosen after it fails', async () => {
		const { engine, state } = await app();
		const first = engine.connect(A);
		await hasAsked(A);
		const second = engine.connect(B);
		await hasAsked(B);
		answers.get(B)!.no();
		expect(await second).toBe('unreachable');
		answers.get(A)!.yes();
		expect(await first).toBeNull();
		expect(state()).toEqual(['ready', A]);
	});

	it('its failure leaves the one that was chosen after it on its way', async () => {
		const { engine, state } = await app();
		const first = engine.ready();
		await hasAsked(LAST);
		const second = engine.connect(B);
		await hasAsked(B);
		answers.get(LAST)!.no();
		await vi.waitUntil(() => engine.phase === 'away');
		answers.get(B)!.yes();
		await second;
		// Whatever waited for the one that is away is read by the other.
		expect(await first).toBe(true);
		expect(state()).toEqual(['ready', B]);
	});

	it('its answer comes too late where it was away, and another one was connected', async () => {
		const { engine, state } = await app();
		const first = engine.ready();
		await hasAsked(LAST);
		answers.get(LAST)!.no();
		await vi.waitUntil(() => engine.phase === 'away');
		const second = engine.connect(B);
		await hasAsked(B);
		answers.delete(LAST);
		waits.end();
		await hasAsked(LAST);
		answers.get(B)!.yes();
		await second;
		answers.get(LAST)!.yes();
		expect(await first).toBe(true);
		expect(state()).toEqual(['ready', B]);
	});

	it.each(['yes', 'no'] as const)('it can be given up, whatever it answers: %s', async (answer) => {
		const { engine } = await app();
		const first = engine.ready();
		const other = engine.connect(B);
		await Promise.all([hasAsked(LAST), hasAsked(B)]);
		const before = { ...remembered };
		engine.unload();
		answers.get(LAST)![answer]();
		answers.get(B)![answer]();
		expect(await first).toBe(false);
		expect(await other).toBeNull();
		expect([engine.phase, engine.failure]).toEqual(['off', null]);
		expect(remembered).toEqual(before);
	});

	it('it can be given up while the browser asks the person about it', async () => {
		const { engine } = await app();
		asksFirst.mockResolvedValue(true);
		let isAnswered = (_: string | null) => {};
		askLeave.mockImplementationOnce(() => new Promise((resolve) => (isAnswered = resolve)));
		const first = engine.ready();
		await vi.waitUntil(() => engine.browserAsks);
		engine.unload();
		isAnswered('barred');
		expect(await first).toBe(false);
		expect([engine.phase, engine.failure]).toEqual(['off', null]);
	});

	it('a model that is chosen meanwhile stays', async () => {
		const { engine } = await app();
		const first = engine.ready();
		await hasAsked(LAST);
		engine.select('swedish-lion');
		answers.get(LAST)!.yes();
		expect(await first).toBe(false);
		expect([engine.id, engine.phase]).toEqual(['swedish-lion', 'off']);
		expect(remembered.engine).toBe('swedish-lion');
	});

	it('the model that was chosen before stays when it is chosen again', async () => {
		remembered.engine = 'swedish-lion';
		const { engine } = await app();
		const first = engine.connect(A);
		await hasAsked(A);
		engine.select('swedish-lion');
		answers.get(A)!.yes();
		expect(await first).toBeNull();
		expect([engine.id, engine.phase]).toEqual(['swedish-lion', 'off']);
	});

	it('it is waited for still when the files of a model are removed', async () => {
		remembered.engine = 'swedish-lion';
		const { engine, state } = await app();
		const first = engine.connect(A);
		await hasAsked(A);
		await engine.forget('swedish-lion');
		answers.get(A)!.yes();
		await first;
		expect(state()).toEqual(['ready', A]);
	});
});

describe('a server that goes away', () => {
	/** Of a kind of trouble with it that passes, unless the test says another. */
	async function isGone(trouble: EndpointProblem = 'unreachable') {
		const { EndpointError } = await import('@ra-atr/reading');
		servedAt.mockRejectedValue(new EndpointError(trouble));
	}
	const isBack = () =>
		servedAt.mockResolvedValue({ kind: 'openai', models: [{ name: 'reader', title: 'Reader' }] });

	/** The app that has read on a server, which breaks down over a page and does not answer any more. */
	async function app(trouble?: EndpointProblem) {
		const engine = await started();
		await isGone(trouble);
		engine.letGo();
		servedAt.mockClear();
		const ready = engine.ready();
		await vi.waitUntil(() => ['away', 'failed'].includes(engine.phase));
		return { engine, ready };
	}
	/** Have it tried again, till it is away once more. */
	async function tryAgain() {
		const { length } = waits.after;
		waits.end();
		await vi.waitUntil(() => waits.after.length > length);
	}

	it('is asked again after longer and longer waits, and reads when it answers', async () => {
		const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
		const { engine, ready } = await app();
		expect([engine.phase, engine.told]).toEqual(['away', 'away']);
		expect(engine.failure).toEqual({ trouble: 'unreachable', detail: 'http://gpu.example' });
		now.mockReturnValue(9000);
		await tryAgain();
		await isGone('busy');
		await tryAgain();
		expect(waits.after).toEqual([1, 2, 3]);
		expect([engine.failure?.trouble, engine.absence?.since]).toEqual(['busy', 1000]);
		isBack();
		waits.end();
		expect(await ready).toBe(true);
		expect([engine.phase, engine.failure, engine.absence]).toEqual(['ready', null, null]);
		expect(servedAt).toHaveBeenCalledTimes(4);
		// The next time it begins anew.
		engine.letGo();
		await isGone();
		void engine.ready();
		await vi.waitUntil(() => engine.phase === 'away');
		expect([waits.after.at(-1), engine.absence?.since]).toEqual([1, 9000]);
	});

	it('is one for all that wait for it, and asked at once when the person says so', async () => {
		const { engine, ready } = await app();
		const others = [engine.ready(), engine.ready()];
		const answer = Promise.withResolvers<object>();
		servedAt.mockReturnValue(answer.promise);
		const absence = engine.absence!;
		expect(absence.isTried).toBe(false);
		absence.tryNow();
		await vi.waitUntil(() => servedAt.mock.calls.length > 1);
		expect([engine.phase, absence.isTried]).toEqual(['away', true]);
		answer.resolve({ kind: 'openai', models: [{ name: 'reader', title: 'Reader' }] });
		expect(await Promise.all([ready, ...others])).toEqual([true, true, true]);
		expect(servedAt).toHaveBeenCalledTimes(2);
	});

	it('is not asked again once it is given up, and anew when somebody wants to read', async () => {
		const { engine, ready } = await app();
		engine.unload();
		expect(await ready).toBe(false);
		expect([engine.phase, engine.failure, engine.absence]).toEqual(['off', null, null]);
		expect(servedAt).toHaveBeenCalledOnce();
		isBack();
		expect(await engine.ready()).toBe(true);
	});

	it('gives way to a model on this computer, which is loaded when it is needed', async () => {
		const { engine, ready } = await app();
		engine.select('swedish-lion');
		expect(await ready).toBe(false);
		expect([engine.id, engine.phase]).toEqual(['swedish-lion', 'off']);
	});

	it.each(['closed', 'answer'] as const)(
		'may have something answer in its place, which is not to be asked for pages: %s',
		async (trouble) => {
			const { engine } = await app(trouble);
			expect(engine.phase).toBe('away');
		},
	);

	it('is not waited for where it is the person who has to do something', async () => {
		const { engine, ready } = await app();
		await isGone('key');
		waits.end();
		expect(await ready).toBe(false);
		expect([engine.phase, engine.failure?.trouble, engine.absence]).toEqual([
			'failed',
			'key',
			null,
		]);
	});

	it.each([
		['unreachable', 'away'],
		['closed', 'failed'],
		['answer', 'failed'],
	] as const)(
		'and has not answered on this visit yet may want something else: %s',
		async (trouble, phase) => {
			await isGone(trouble);
			const engine = await started();
			expect([engine.phase, engine.told]).toEqual(['failed', 'off']);
			void engine.ready();
			await vi.waitUntil(() => engine.told !== 'off' && engine.phase !== 'loading');
			expect(engine.phase).toBe(phase);
		},
	);

	it('is noted when it goes, when it is back, and not each time that it is asked', async () => {
		const engine = await started();
		const notes = await notesOf();
		notes.length = 0;
		await isGone();
		engine.letGo();
		const ready = engine.ready();
		await vi.waitUntil(() => engine.phase === 'away');
		await tryAgain();
		isBack();
		waits.end();
		await ready;
		expect(notes.map(({ name }) => name)).toEqual(['engine.fail', 'engine.start']);
	});
});

it('a model whose download breaks off goes on with it by itself', async () => {
	Object.assign(remembered, { engine: 'page-reader', connection: null });
	const engine = await started();
	blocks.load.mockRejectedValueOnce(named(CUT_OFF, new TypeError('Failed to fetch')));
	blocks.unload.mockClear();
	const ready = engine.ready();
	await vi.waitUntil(() => engine.phase === 'away');
	expect(engine.failure?.trouble).toBe('network');
	expect(blocks.unload).toHaveBeenCalled();
	const loading = Promise.withResolvers<void>();
	blocks.load.mockReturnValueOnce(loading.promise);
	waits.end();
	// How far it is with it is seen again.
	await vi.waitUntil(() => engine.phase === 'loading');
	loading.resolve();
	expect(await ready).toBe(true);
	expect([engine.phase, engine.failure, engine.absence]).toEqual(['ready', null, null]);
});

describe('the GPU server on this computer', () => {
	/** It is looked for, and answers when the test says so. */
	async function app() {
		vi.stubGlobal('location', new URL('http://localhost:5173/'));
		Object.assign(remembered, { engine: null, connection: null });
		LOCAL_GPU_SERVERS.push('/gpu');
		let isFound = (_: string | null) => {};
		findGpuServer.mockImplementationOnce(() => new Promise((resolve) => (isFound = resolve)));
		vi.resetModules();
		const { engine } = await import('./engine.svelte.ts');
		const start = engine.start();
		await vi.waitUntil(() => findGpuServer.mock.calls.length > 0);
		const answer = (name: string | null = 'A card') => {
			isFound(name);
			return start;
		};
		return { engine, answer };
	}

	it('is taken when nothing was chosen, and not remembered', async () => {
		const { engine, answer } = await app();
		await answer();
		expect([engine.id, engine.phase, engine.name]).toEqual(['server', 'ready', 'A card']);
		expect(remembered.engine).toBeNull();
	});

	it('is looked for at each of the addresses that it may have', async () => {
		const { engine, answer } = await app();
		LOCAL_GPU_SERVERS.push('http://localhost:8000');
		findGpuServer.mockResolvedValueOnce('Another card');
		await answer(null);
		expect([engine.id, engine.name]).toEqual(['server', 'Another card']);
	});

	it('gives way to a server that was asked for meanwhile and has not answered', async () => {
		const { engine, answer } = await app();
		let isServed = (_: object) => {};
		servedAt.mockImplementation(() => new Promise((resolve) => (isServed = resolve)));
		const other = engine.connect('http://b.example');
		await vi.waitUntil(() => servedAt.mock.calls.length > 0);
		await answer();
		expect(engine.phase).toBe('off');
		isServed({ kind: 'openai', models: [{ name: 'reader', title: 'Reader' }] });
		await other;
		expect([engine.id, engine.phase]).toEqual(['endpoint', 'ready']);
	});

	it('gives way to a model that was chosen meanwhile, also where nothing can be remembered', async () => {
		const { engine, answer } = await app();
		engine.select('tridis');
		remembered.engine = null;
		await answer();
		expect([engine.id, engine.phase]).toEqual(['tridis', 'off']);
	});

	it('gives way to a model that is being loaded', async () => {
		const { engine, answer } = await app();
		blocks.load.mockReturnValue(new Promise(() => {}));
		void engine.ready();
		await vi.waitUntil(() => engine.phase === 'loading');
		await answer();
		expect([engine.id, engine.phase]).toEqual(['page-reader', 'loading']);
	});
});
