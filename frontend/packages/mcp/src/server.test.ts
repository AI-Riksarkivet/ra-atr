import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ArchiveError, EndpointError, type ArchiveVolume, type Finding } from '@ra-atr/reading';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { clientOf, said, SHOWS_APPS, starterOf } from './client.fixtures.ts';
import type { PageReader } from './model-server.ts';
import { BLUE, pictureOf } from './pictures.fixtures.ts';
import { OpenReaders } from './open-readers.ts';
import { createServer } from './server.ts';
import { keepSpans, toldSpans } from './telemetry.fixtures.ts';
import {
	ORDER,
	orderSchema,
	PIECE,
	pieceSchema,
	READER_NAME,
	readerIn,
	READING,
	readingSchema,
	type Shown,
} from './wire.ts';

const finder = vi.hoisted(() => ({ findPages: vi.fn<() => Promise<Finding>>() }));
vi.mock('./finder.ts', () => finder);
const archive = vi.hoisted(() => ({
	findVolume: vi.fn<(text: string) => Promise<{ volume: ArchiveVolume; page?: number }>>(),
	fetchPageImage: vi.fn<() => Promise<Blob | null>>(),
}));
vi.mock('@ra-atr/reading', async (original) => ({
	...(await original<typeof import('@ra-atr/reading')>()),
	...archive,
}));

const picture = pictureOf(80, 40, () => BLUE);
const volume: ArchiveVolume = {
	id: 'A0065848',
	title: 'Domböcker',
	reference: 'SE/KrA/0082/I/1',
	pages: [1, 2, 4].map((number) => ({ number, size: { width: 80, height: 40 } })),
};

const read = vi.fn<PageReader['read']>();
const reader = vi.fn<() => Promise<PageReader>>();
let folder: string;

beforeAll(async () => {
	folder = await mkdtemp(join(tmpdir(), 'ra-atr-mcp-'));
	await writeFile(join(folder, 'letter 2.bmp.png'), await picture.bytes());
	await writeFile(join(folder, 'letter 10.png'), await picture.bytes());
	await mkdir(join(folder, 'empty'));
});
afterAll(() => rm(folder, { recursive: true }));

beforeEach(() => {
	vi.resetAllMocks();
	vi.stubGlobal('fetch', async () => new Response(picture));
	finder.findPages.mockResolvedValue({ kind: 'two', opening: 1, fold: 0.5, turns: [0, 0] });
	archive.findVolume.mockResolvedValue({ volume, page: 2 });
	archive.fetchPageImage.mockResolvedValue(picture);
	reader.mockResolvedValue({ model: 'Swemotron-HTR', kind: 'endpoint', read });
	read.mockImplementation(async (_, { id }) => ({
		blocks: [
			{
				kind: 'Text',
				box: null,
				lines: [{ text: id, certainty: 0.5, words: [{ certainty: 0.5 }] }],
			},
		],
		isComplete: true,
	}));
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

const alone = () => createServer({ reader, folders: [], app: null });
const atHome = () => createServer({ reader, folders: [folder], app: null });
const ask = { name: 'read_page', arguments: { source: 'A0065848_00002' } };

describe('the tools', () => {
	it('offer a volume’s scans, and folders only where there are some', async () => {
		const { tools } = await (await clientOf(alone)).listTools();
		expect(tools.map(({ name }) => name)).toEqual(['read_page', 'list_scans']);
		expect(JSON.stringify(tools)).not.toMatch(/folder|picture’s name/i);
		expect(tools[1]!.inputSchema.required).toEqual(['source']);
		const home = (await (await clientOf(atHome)).listTools()).tools;
		expect(JSON.stringify(home[0])).toMatch(/folder.*picture’s name/);
		expect(home[1]!.description).toMatch(/folder/);
		expect(home[1]!.inputSchema.required ?? []).toEqual([]);
	});

	it('change nothing, and say so', async () => {
		const { tools } = await (await clientOf(atHome)).listTools();
		for (const { annotations } of tools) expect(annotations).toMatchObject({ readOnlyHint: true });
	});
});

describe('read_page', () => {
	it.each(['auto', 'legacy'] as const)('gives the text, and nothing else (%s)', async (mode) => {
		const result = await (await clientOf(alone, mode)).callTool(ask);
		expect(result.isError).toBeFalsy();
		expect(said(result)).toContain(
			'<page name="A0065848_00002_right">\nA0065848_00002_right[?]\n</page>',
		);
		// Some clients would give their model this in place of the text.
		expect(result.structuredContent).toBeUndefined();
		expect(result._meta?.[READING]).toBeUndefined();
	});

	it('takes the number of the scan and the side of it', async () => {
		const client = await clientOf(alone);
		const wanted = { source: 'SE/KrA/0082/I/1', scan: 4, side: 'left' };
		const result = await client.callTool({ name: 'read_page', arguments: wanted });
		expect(said(result)).toContain('A0065848_00004_left');
		expect(said(result)).not.toContain('_right');
	});

	it('says whether what the user is looking for stands there', async () => {
		const client = await clientOf(alone);
		const wanted = { source: 'A0065848_00002', find: ['left', 'Nils'] };
		const result = await client.callTool({ name: 'read_page', arguments: wanted });
		expect(said(result)).toContain('Found: “left” in line 1 of the left page of scan 2.');
		expect(said(result)).toContain('Not in the text as it was read: “Nils”.');
	});

	it('reads a picture of a folder', async () => {
		const client = await clientOf(atHome);
		const wanted = { source: 'letter 10.png', side: 'left' };
		expect(said(await client.callTool({ name: 'read_page', arguments: wanted }))).toMatch(
			/^letter 10\.png\. Read by Swemotron-HTR/,
		);
	});

	it('says in words what cannot be done', async () => {
		const client = await clientOf(alone);
		archive.findVolume.mockRejectedValueOnce(new ArchiveError('unknown', 'SE/X/1'));
		const unknown = await client.callTool({ name: 'read_page', arguments: { source: 'SE/X/1' } });
		expect(unknown.isError).toBe(true);
		expect(said(unknown)).toContain('"SE/X/1"');
		reader.mockRejectedValueOnce(new EndpointError('key'));
		expect(said(await client.callTool(ask))).toContain('RA_ATR_MODEL_KEY');
	});

	it('keeps to itself what nobody foresaw, and writes it down', async () => {
		const written = vi.spyOn(console, 'error').mockImplementation(() => {});
		read.mockRejectedValue(new TypeError('secret detail'));
		const result = await (await clientOf(alone)).callTool(ask);
		expect(result.isError).toBe(true);
		expect(said(result)).toBe(
			'Something went wrong in this server that nobody foresaw. Its log says what.',
		);
		expect(String(written.mock.calls[0])).toContain('secret detail');
	});

	it('says now and then that it goes on, to a client that wants to hear it', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
		const waits = Promise.withResolvers<void>();
		read.mockImplementation(async (_, { onwritten }) => {
			onwritten?.(700);
			await waits.promise;
			return { blocks: [], isComplete: true };
		});
		const news: unknown[] = [];
		const client = await clientOf(alone);
		const result = client.callTool(ask, { onprogress: ({ message }) => news.push(message) });
		await vi.waitUntil(() => read.mock.calls.length === 2);
		vi.advanceTimersByTime(2000);
		await vi.waitUntil(() => news.length === 1);
		expect(news).toEqual(['1400 characters so far']);
		waits.resolve();
		await result;
		vi.advanceTimersByTime(10_000);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('starts no clock for one that does not', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
		read.mockImplementation(async () => {
			expect(vi.getTimerCount()).toBe(0);
			return { blocks: [], isComplete: true };
		});
		expect((await (await clientOf(alone)).callTool(ask)).isError).toBeFalsy();
		expect(read).toHaveBeenCalled();
	});

	it('stops when the client does not want it any more', async () => {
		const stopped = Promise.withResolvers<void>();
		read.mockImplementation((_, { signal }) => {
			signal.addEventListener('abort', () => stopped.resolve());
			return new Promise((_, reject) =>
				signal.addEventListener('abort', () => reject(signal.reason)),
			);
		});
		const written = vi.spyOn(console, 'error').mockImplementation(() => {});
		const leaves = new AbortController();
		const client = await clientOf(alone);
		const result = client.callTool(ask, { signal: leaves.signal }).catch((error: Error) => error);
		await vi.waitUntil(() => read.mock.calls.length === 2);
		leaves.abort();
		await stopped.promise;
		expect(await result).toBeInstanceOf(Error);
		expect(written).not.toHaveBeenCalled();
	});
});

describe('what is told of a call', () => {
	beforeAll(keepSpans);
	beforeEach(toldSpans);
	const picturesOf = (scan: number) => ({
		name: 'read_page',
		arguments: { source: `A0065848_0000${scan}` },
	});

	it('is what took its time, and nothing of what was asked for or read', async () => {
		await (await clientOf(alone)).callTool(ask);
		const told = toldSpans().filter(({ name }) => !/^(server|initialize|notifications)/.test(name));
		expect(told.map(({ name, of }) => `${of ?? ''} > ${name}`).toSorted()).toEqual([
			' > tools/call read_page',
			'read page > get picture',
			'read page > get picture',
			'tools/call read_page > find pages',
			'tools/call read_page > find scan',
			'tools/call read_page > read page',
			'tools/call read_page > read page',
		]);
		const known = {
			'gen_ai.request.model': 'Swemotron-HTR',
			'ra_atr.engine': 'endpoint',
			'ra_atr.device': 'server',
		};
		expect(told.find(({ name }) => name === 'read page')!.attributes).toEqual({
			...known,
			'ra_atr.outcome': 'read',
			'ra_atr.line_count': 1,
		});
		expect(told.find(({ name }) => name === 'find pages')!.attributes).toEqual({
			'ra_atr.scan.kind': 'two',
		});
		expect(JSON.stringify(told)).not.toMatch(/A0065848|Dombok|KrA/);
	});

	it.each([
		['incomplete', { blocks: [{ box: null, lines: [{ text: 'x' }] }], isComplete: false }, 1],
		['nothing', { blocks: [{ box: null, lines: [] }], isComplete: true }, 0],
	])('is how a page’s reading ended: %s', async (outcome, page, lines) => {
		read.mockResolvedValue(page);
		await (await clientOf(alone)).callTool(picturesOf(1));
		expect(toldSpans().filter(({ name }) => name === 'read page')).toMatchObject([
			{ attributes: { 'ra_atr.outcome': outcome, 'ra_atr.line_count': lines } },
			{ attributes: { 'ra_atr.outcome': outcome, 'ra_atr.line_count': lines } },
		]);
	});

	it('is why it failed', async () => {
		read.mockRejectedValue(new EndpointError('busy', 'http://gpu:8000'));
		await (await clientOf(alone)).callTool(ask);
		const told = toldSpans();
		expect(told.find(({ name }) => name === 'read page')).toMatchObject({
			wrong: 'busy',
			attributes: { 'ra_atr.engine': 'endpoint', 'ra_atr.outcome': 'failed', 'error.type': 'busy' },
		});
		expect(told.find(({ name }) => name === 'tools/call read_page')!.attributes['error.type']).toBe(
			'tool_error',
		);
		expect(JSON.stringify(told)).not.toContain('gpu:8000');
	});
});

describe('list_scans', () => {
	const list = async (server: typeof alone, source?: string) => {
		const client = await clientOf(server);
		return client.callTool({ name: 'list_scans', arguments: source ? { source } : {} });
	};

	it('says what a volume is and which numbers its scans have', async () => {
		expect(said(await list(alone, 'A0065848'))).toBe(
			'Domböcker, SE/KrA/0082/I/1 (A0065848)\n3 scans: 1–2, 4',
		);
	});

	it('names the pictures of the folders', async () => {
		expect(said(await list(atHome))).toBe('letter 2.bmp.png\nletter 10.png');
		const empty = () => createServer({ reader, folders: [join(folder, 'empty')], app: null });
		expect(said(await list(empty))).toBe(
			'There are no pictures in the folders that can be read here.',
		);
	});

	it('names no more pictures than anybody would choose from', async () => {
		const many = await mkdtemp(join(tmpdir(), 'ra-atr-mcp-'));
		await Promise.all(
			Array.from({ length: 502 }, (_, i) => writeFile(join(many, `${i + 1}.jpg`), '')),
		);
		const names = said(
			await list(() => createServer({ reader, folders: [many], app: null })),
		).split('\n');
		await rm(many, { recursive: true });
		expect([names.length, ...names.slice(-2)]).toEqual([501, '500.jpg', '… and 2 more']);
	});

	it('is refused what is no volume, in words', async () => {
		const result = await list(atHome, 'letters');
		expect(result.isError).toBe(true);
		expect(said(result)).toContain('SE/KrA/0082/I/1');
	});
});

describe('a reader that is open in a chat', () => {
	const readers = new OpenReaders();
	const withReaders = () =>
		createServer({ reader, folders: [], app: '<main>the app</main>', readers });
	const nameIn = (result: Awaited<ReturnType<Client['callTool']>>) => readerIn(said(result))!;
	const what = (names: string[], shown?: Shown) => ({
		name: 'what_to_show',
		arguments: { names, shown },
	});

	it('is steered by a model of either generation, over HTTP and beside it', async () => {
		for (const connect of [clientOf, starterOf])
			for (const mode of ['auto', 'legacy'] as const) {
				const client = await connect(withReaders, mode, SHOWS_APPS);
				const name = nameIn(await client.callTool(ask));
				expect(name).toMatch(READER_NAME);
				const question = client.callTool(what([name]));
				const wanted = { find: ['ney'], colour: '#ff0000' };
				const wish = client.callTool({
					name: 'show_in_reader',
					arguments: { reader: name, ...wanted },
				});
				const { order } = orderSchema.parse((await question)._meta?.[ORDER]);
				expect(order?.wanted).toEqual(wanted);
				const next = client.callTool(what([name], { id: order!.id, text: 'It is in view.' }));
				const answer = await wish;
				expect(said(answer)).toBe('It is in view.');
				expect(answer.isError).toBeUndefined();
				const last = client.callTool(what([name]));
				expect((await next)._meta?.[ORDER]).toEqual({ isOver: true });
				void last.catch(() => {});
			}
	});

	it('says itself what could not be shown', async () => {
		const client = await clientOf(withReaders, 'auto', SHOWS_APPS);
		const name = nameIn(await client.callTool({ name: 'open_reader', arguments: {} }));
		const question = client.callTool(what([name]));
		const wish = client.callTool({
			name: 'show_in_reader',
			arguments: { reader: name, line: 99 },
		});
		const { order } = orderSchema.parse((await question)._meta?.[ORDER]);
		void client
			.callTool(what([name], { id: order!.id, text: 'There is no line 99.', isError: true }))
			.catch(() => {});
		const answer = await wish;
		expect([said(answer), answer.isError]).toEqual(['There is no line 99.', true]);
	});

	it('has a name in the text of whatever is shown in it, another each time', async () => {
		const client = await clientOf(withReaders, 'auto', SHOWS_APPS);
		const data = Buffer.from(await picture.arrayBuffer()).toString('base64');
		const handed = { name: 'letter.png', mimeType: 'image/png', data };
		const names = [
			await client.callTool(ask),
			await client.callTool(ask),
			await client.callTool({ name: 'open_reader', arguments: {} }),
			await client.callTool({ name: 'read_picture', arguments: handed }),
		].map(nameIn);
		expect(new Set(names).size).toBe(4);
		for (const name of names) expect(name).toMatch(READER_NAME);
	});

	it('is not spoken of to a client that shows none, nor where whoever runs the server wants none', async () => {
		const blind = await clientOf(withReaders);
		expect(nameIn(await blind.callTool(ask))).toBeNull();
		const names = (await blind.listTools()).tools.map(({ name }) => name);
		expect(names).toEqual(['read_page', 'list_scans']);
		const without = await clientOf(
			() => createServer({ reader, folders: [], app: '<main></main>' }),
			'auto',
			SHOWS_APPS,
		);
		expect(nameIn(await without.callTool(ask))).toBeNull();
		expect(nameIn(await without.callTool({ name: 'open_reader', arguments: {} }))).toBeNull();
		expect(JSON.stringify(await without.listTools())).not.toMatch(/show_in_reader|what_to_show/);
	});

	it('is asked for by its name, and by nothing that is none', async () => {
		const client = await clientOf(withReaders, 'auto', SHOWS_APPS);
		for (const wrong of [
			{ name: 'show_in_reader', arguments: { reader: 'the reader' } },
			{ name: 'show_in_reader', arguments: { reader: '0123456789abcdef', colour: 'red' } },
			what([]),
			what(['x']),
		]) {
			const answer = await client.callTool(wrong).catch((error: Error) => error);
			expect(answer instanceof Error || answer.isError).toBe(true);
		}
	});

	it('is offered to the model as a tool that opens no other, and the question to the reader alone', async () => {
		const { tools } = await (await clientOf(withReaders, 'auto', SHOWS_APPS)).listTools();
		const [steer, asks] = ['show_in_reader', 'what_to_show'].map((name) =>
			tools.find((tool) => tool.name === name)!,
		);
		expect(steer!._meta?.ui).toBeUndefined();
		expect(steer!.inputSchema.required).toEqual(['reader']);
		expect(asks!._meta?.ui).toMatchObject({ visibility: ['app'] });
	});
});

describe('the app', () => {
	const withApp = () => createServer({ reader, folders: [folder], app: '<main>the app</main>' });
	const namesOf = async (client: Awaited<ReturnType<typeof clientOf>>) =>
		(await client.listTools()).tools.map(({ name }) => name);
	const FOR_ALL = ['read_page', 'list_scans'];
	const WITH_IT = [...FOR_ALL, 'open_reader', 'read_picture', 'page_picture'];

	it('comes with tools of its own, for a client that shows apps or does not say', async () => {
		expect(await namesOf(await clientOf(withApp, 'auto', SHOWS_APPS))).toEqual(WITH_IT);
		expect(await namesOf(await starterOf(withApp, 'auto', SHOWS_APPS))).toEqual(WITH_IT);
		expect(await namesOf(await starterOf(withApp, 'legacy', SHOWS_APPS))).toEqual(WITH_IT);
		expect(await namesOf(await clientOf(withApp, 'legacy'))).toEqual(WITH_IT);
	});

	it('is not offered to one that shows none', async () => {
		expect(await namesOf(await clientOf(withApp))).toEqual(FOR_ALL);
		expect(await namesOf(await starterOf(withApp, 'auto'))).toEqual(FOR_ALL);
		expect(await namesOf(await starterOf(withApp, 'legacy'))).toEqual(FOR_ALL);
		const other = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/plain'] } } };
		expect(await namesOf(await starterOf(withApp, 'legacy', other))).toEqual(FOR_ALL);
	});

	it('is not spoken of where nobody has built it', async () => {
		const client = await clientOf(alone, 'auto', SHOWS_APPS);
		const { tools } = await client.listTools();
		expect(tools.map(({ name }) => name)).toEqual(FOR_ALL);
		expect(tools.map(({ _meta }) => _meta?.ui)).toEqual([undefined, undefined]);
		expect(client.getServerCapabilities()).toEqual({ tools: { listChanged: false } });
		const { resources } = (await clientOf(withApp)).getServerCapabilities()!;
		expect(resources).toEqual({ listChanged: false });
	});

	it('is one page, which asks nobody but the archive', async () => {
		const client = await clientOf(withApp, 'auto', SHOWS_APPS);
		const { resources } = await client.listResources();
		const archives = ['https://lbiiif.riksarkivet.se'];
		const ui = expect.objectContaining({
			csp: { connectDomains: archives, resourceDomains: archives },
			permissions: { clipboardWrite: {} },
		});
		const page = { uri: 'ui://ra-atr/reader.html', mimeType: 'text/html;profile=mcp-app' };
		expect(resources).toEqual([expect.objectContaining({ ...page, _meta: { ui } })]);
		const { contents } = await client.readResource({ uri: page.uri });
		expect(contents).toEqual([{ ...page, text: '<main>the app</main>', _meta: { ui } }]);
	});

	it('shows what was read, and keeps to itself what no model can use', async () => {
		const { tools } = await (await clientOf(withApp, 'auto', SHOWS_APPS)).listTools();
		const ui = Object.fromEntries(tools.map(({ name, _meta }) => [name, _meta?.ui]));
		const resourceUri = 'ui://ra-atr/reader.html';
		expect(ui).toEqual({
			read_page: { resourceUri },
			list_scans: undefined,
			open_reader: { resourceUri, entrypoints: [{ type: 'global' }, { type: 'thread' }] },
			read_picture: { resourceUri, visibility: ['app'] },
			page_picture: { resourceUri, visibility: ['app'] },
		});
	});

	it('is handed the reading beside the text, by a client that shows it or may', async () => {
		const readingFor = async (client: Awaited<ReturnType<typeof clientOf>>) => {
			const result = await client.callTool(ask);
			expect(said(result)).toContain('A0065848_00002_right[?]');
			expect(result.structuredContent).toBeUndefined();
			return result._meta?.[READING];
		};
		const { pages } = readingSchema.parse(
			await readingFor(await clientOf(withApp, 'auto', SHOWS_APPS)),
		);
		expect(pages.map(({ side }) => side)).toEqual(['left', 'right']);
		expect(await readingFor(await clientOf(withApp, 'legacy'))).toBeDefined();
		expect(await readingFor(await clientOf(withApp))).toBeUndefined();
		expect(await readingFor(await clientOf(alone, 'auto', SHOWS_APPS))).toBeUndefined();
	});

	it('is opened without anything to read', async () => {
		const client = await clientOf(withApp, 'auto', SHOWS_APPS);
		const result = await client.callTool({ name: 'open_reader', arguments: {} });
		expect(result.isError).toBeFalsy();
		expect(said(result)).toMatch(/open/);
		expect(result._meta?.[READING]).toBeUndefined();
	});

	it('has a picture read that a person hands in', async () => {
		const client = await clientOf(withApp, 'auto', SHOWS_APPS);
		const wanted = {
			name: 'own letter.png',
			mimeType: 'image/png',
			data: Buffer.from(await picture.bytes()).toString('base64'),
		};
		const result = await client.callTool({ name: 'read_picture', arguments: wanted });
		const { scan, pages } = readingSchema.parse(result._meta?.[READING]);
		expect(scan).toEqual({ name: 'own letter.png', width: 80, height: 40 });
		expect(pages).toHaveLength(2);
		expect(said(result)).toMatch(/^own letter\.png\. Read by Swemotron-HTR/);
		// One page is read from the very file.
		finder.findPages.mockResolvedValueOnce({ kind: 'one', opening: 0, fold: 0, turns: [0] });
		await client.callTool({ name: 'read_picture', arguments: wanted });
		expect(read.mock.lastCall![0]).toMatchObject({ type: 'image/png', size: picture.size });
		const none = { ...wanted, data: 'bm90IGEgcGljdHVyZQ==' };
		const refused = await client.callTool({ name: 'read_picture', arguments: none });
		expect(refused.isError).toBe(true);
		expect(said(refused)).toContain('own letter.png');
	});

	it('fetches the picture of a page', async () => {
		const client = await clientOf(withApp, 'auto', SHOWS_APPS);
		const part = { rect: { x: 40, y: 0, w: 40, h: 40 }, turn: 0 };
		const wanted = { source: 'letter 10.png', part };
		const result = await client.callTool({ name: 'page_picture', arguments: wanted });
		const { width, height, data } = pieceSchema.parse(result._meta?.[PIECE]);
		expect([width, height]).toEqual([40, 40]);
		expect(Buffer.from(data, 'base64').subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
		const away = { ...wanted, part: { ...part, rect: { x: 80, y: 0, w: 40, h: 40 } } };
		const refused = await client.callTool({ name: 'page_picture', arguments: away });
		expect(refused.isError).toBe(true);
		expect(said(refused)).toContain('80 × 40');
	});
});
