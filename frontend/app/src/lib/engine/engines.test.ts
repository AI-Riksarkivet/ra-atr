import { TAGGER_FILES } from '@ra-atr/reading';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	FORMER_FILES,
	getModelUrls,
	MODEL_PROFILES,
	type ModelProfileId,
} from '#lib/model-config.ts';
import { PAGE_MODELS } from '#lib/reader-config.ts';
import { browserCaches, desktopFolder, PrivateFiles, PrivateFolder } from '#lib/stores.fixtures.ts';
import { BROWSER_ENGINES, ENGINES_BY_KIND } from './engines.ts';

describe('a model that runs in a browser', () => {
	it.each(BROWSER_ENGINES)('$name.en says what it needs, in both languages', (engine) => {
		const { name, about, repo, card, processor, megabytes } = engine;
		for (const words of [name, about]) expect(words.en && words.sv).toBeTruthy();
		expect(repo).toMatch(/^[\w.-]+\/[\w.-]+$/);
		expect(card ?? processor).toBeTruthy();
		if (card) expect(card.most).toBeGreaterThanOrEqual(card.least);
		if (processor) expect(processor.minutes).toBeGreaterThan(0);
		expect(megabytes).toBeGreaterThan(1000);
	});

	it('runs on what its profile says, and on nothing else', () => {
		const runsOn = (id: string) => {
			const { card, processor } = BROWSER_ENGINES.find((engine) => engine.id === id)!;
			return { card: !!card, processor: !!processor };
		};
		expect(runsOn('minicpm-ocr-htr')).toEqual({ card: true, processor: false });
		expect(runsOn('swedish-lion')).toEqual({ card: false, processor: true });
	});

	it('stands with those for the same pages, of which one is advised where there are several', () => {
		const kinds = ENGINES_BY_KIND;
		expect(kinds.map(({ kind }) => kind)).toEqual(['handwriting', 'print', 'medieval']);
		const idsOf = (models: typeof BROWSER_ENGINES) => models.map(({ id }) => id).toSorted();
		expect(idsOf(kinds.flatMap(({ models }) => models))).toEqual(idsOf(BROWSER_ENGINES));
		for (const { models } of kinds)
			expect(models.filter(({ isAdvised }) => isAdvised)).toHaveLength(models.length > 1 ? 1 : 0);
	});
});

describe('what is kept of a model', () => {
	let caches: ReturnType<typeof browserCaches>;
	let files: PrivateFiles;

	beforeEach(() => {
		caches = browserCaches();
		files = new PrivateFiles();
		vi.stubGlobal('caches', caches.api);
		vi.stubGlobal('navigator', { storage: { getDirectory: async () => files } });
		return () => vi.unstubAllGlobals();
	});

	/** As when the app has been started anew. */
	async function visit() {
		vi.resetModules();
		const { keptOf, forgetFiles, forgetFormer, modelsHere } = await import('./engines.ts');
		const { keepText } = await import('#lib/model-cache.ts');
		return { keptOf, forgetFiles, forgetFormer, modelsHere, keepText };
	}

	/** The files that only this model has, and those that find the lines, for all line models. */
	function filesOf(id: ModelProfileId) {
		const { yolo, layout, ...own } = getModelUrls(MODEL_PROFILES[id]);
		return { own: Object.values(own), finders: [yolo, layout] };
	}

	it('a line model is here once all of its files are, and in part before', async () => {
		const { keptOf, keepText } = await visit();
		const { own, finders } = filesOf('swedish-lion');
		expect(await keptOf('swedish-lion')).toBe('none');
		await keepText(own[0], 'x');
		expect(await keptOf('swedish-lion')).toBe('some');
		for (const url of [...own, ...finders]) await keepText(url, 'x');
		expect(await keptOf('swedish-lion')).toBe('all');
	});

	it('the files that find the lines stay as long as a model here needs them', async () => {
		const { keptOf, forgetFiles, keepText } = await visit();
		const [lion, tridis] = [filesOf('swedish-lion'), filesOf('tridis')];
		const shared = lion.finders;
		for (const url of [...lion.own, ...shared, ...tridis.own]) await keepText(url, 'x');
		const large = filesOf('swedish-lion-large-char');
		expect(large.finders).toEqual(shared);
		// They came with the other model: of this one there is nothing.
		expect(await keptOf('swedish-lion-large-char')).toBe('none');
		for (const url of large.own) await keepText(url, 'x');
		await forgetFiles('swedish-lion');
		expect(await keptOf('swedish-lion')).toBe('none');
		expect(await keptOf('swedish-lion-large-char')).toBe('all');
		await forgetFiles('swedish-lion-large-char');
		expect(await keptOf('tridis')).toBe('all');
		await forgetFiles('tridis');
		expect(caches.names().some((name) => shared.some((url) => name.startsWith(url)))).toBe(false);
	});

	it('what an earlier version of the app left is removed, and nothing else', async () => {
		const { keptOf, forgetFormer, keepText } = await visit();
		const { own, finders } = filesOf('swedish-lion');
		// The first versions kept a file whole, under its address alone.
		const [whole, ...inParts] = FORMER_FILES;
		for (const url of [...own, ...finders, ...inParts]) await keepText(url, 'x');
		caches.stored.set('htr-models-old', new Map([[whole, new Uint8Array(3)]]));
		const left = () =>
			caches.names().filter((name) => FORMER_FILES.some((url) => name.startsWith(url)));
		expect(left().length).toBeGreaterThan(FORMER_FILES.length);
		await forgetFormer();
		expect(left()).toEqual([]);
		expect(await keptOf('swedish-lion')).toBe('all');
	});

	it('nothing goes wrong where a browser lets nothing be removed', async () => {
		vi.stubGlobal('caches', {
			match: async () => new Response('{"size":1,"parts":["a"]}'),
			keys: async () => {
				throw new DOMException('Not here', 'SecurityError');
			},
		});
		const { forgetFormer } = await visit();
		await expect(forgetFormer()).resolves.toBeUndefined();
	});

	it('a model that lists its files itself is asked for them', async () => {
		const { keptOf, forgetFiles, keepText } = await visit();
		const { baseUrl } = MODEL_PROFILES['minicpm-ocr-htr'];
		const list = {
			vision: { graph: 'vision.onnx', data: 'vision.data' },
			decoder: { graph: 'decoder.onnx', data: 'decoder.data' },
			embed: 'embed.bin',
			tokenizer: 'words.json',
		};
		await keepText(`${baseUrl}/config.json`, JSON.stringify({ files: list }));
		expect(await keptOf('minicpm-ocr-htr')).toBe('some');
		const names = ['vision.onnx', 'vision.data', 'decoder.onnx', 'decoder.data', 'embed.bin'];
		const own = [...names, 'words.json'].map((name) => `${baseUrl}/${name}`);
		for (const url of [...own, ...filesOf('minicpm-ocr-htr').finders]) await keepText(url, 'x');
		expect(await keptOf('minicpm-ocr-htr')).toBe('all');
		await forgetFiles('minicpm-ocr-htr');
		expect(caches.names()).toEqual([]);
	});

	it('a page reader is here in part until it has its size', async () => {
		const { keptOf, forgetFiles } = await visit();
		expect(await keptOf('page-reader')).toBe('none');
		const folder = new PrivateFolder();
		folder.files.set('decoder', new Uint8Array(1000));
		files.folders.set(PAGE_MODELS['page-reader'].store, folder);
		expect(await keptOf('page-reader')).toBe('some');
		await forgetFiles('page-reader');
		expect(await keptOf('page-reader')).toBe('none');
	});

	it("a page reader in the desktop app's folder is removed without the other models", async () => {
		vi.stubGlobal('location', new URL('tauri://localhost/'));
		const desktop = desktopFolder();
		vi.stubGlobal('fetch', desktop.answer);
		const { keptOf, forgetFiles, keepText } = await visit();
		const { own, finders } = filesOf('swedish-lion');
		for (const url of [...own, ...finders]) await keepText(url, 'x');
		const { packFiles } = await import('#lib/reader/pack-files.ts');
		const { store, files: from } = PAGE_MODELS['page-reader'];
		const allocate = (size: number) => new ArrayBuffer(size);
		const words = `${from.tokenizerBase}tokenizer.json`;
		// First what another version of it had.
		for (const url of ['https://a/tokenizer.json', words]) {
			await (await packFiles(store, { keeps: true, allocate, from })).expect([url]);
			await keepText(url, 'x');
			expect(await keptOf('page-reader')).toBe(url === words ? 'all' : 'former');
		}
		await forgetFiles('page-reader');
		expect(await keptOf('page-reader')).toBe('none');
		expect(await keptOf('swedish-lion')).toBe('all');
	});

	it('says of each model what room it takes, also in part, and of none that is not here', async () => {
		const { modelsHere, keepText } = await visit();
		expect(await modelsHere()).toEqual([]);
		const { own, finders } = filesOf('swedish-lion');
		await keepText(own[0], 'x'.repeat(100));
		await keepText(own[1], 'x'.repeat(20));
		for (const url of [...finders, TAGGER_FILES.model]) await keepText(url, 'xxx');
		const folder = new PrivateFolder();
		folder.files.set('decoder', new Uint8Array(1000));
		folder.files.set('encoder.part', new Uint8Array(500));
		files.folders.set(PAGE_MODELS['page-reader'].store, folder);
		const nameOf = (id: string) => BROWSER_ENGINES.find((engine) => engine.id === id)!.name;
		const here = await modelsHere();
		expect(here).toHaveLength(4);
		expect(here).toEqual(
			expect.arrayContaining([
				{ name: nameOf('page-reader'), bytes: 1500 },
				{ name: nameOf('swedish-lion'), bytes: 120 },
				{ name: 'tags', bytes: 3 },
				{ name: 'finders', bytes: 6 },
			]),
		);
	});

	it('is nothing where the browser keeps nothing', async () => {
		vi.stubGlobal('navigator', {});
		const { keptOf } = await visit();
		expect(await keptOf('page-reader')).toBe('none');
	});
});
