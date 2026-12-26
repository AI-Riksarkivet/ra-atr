import { splitBlocks } from '@ra-atr/reading';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blocksOf, foundBlocks, readerOf } from './model-server.ts';
import { BLUE, pictureOf } from './pictures.fixtures.ts';

const size = { width: 200, height: 100 };
const picture = pictureOf(200, 100, () => BLUE);
const signal = new AbortController().signal;

const ANSWER = '<x_0.1><y_0.2>Herr Jöns\n<x_0.5><y_0.6><class_Text>';

afterEach(() => vi.unstubAllGlobals());

/** A model server: its list of models, and its answers to what is posted. */
function serve(models: unknown, answer: (body: { item: { id: string } }) => unknown = () => ({})) {
	const asked = vi.fn(async (url: string | URL, init?: RequestInit) => {
		if (String(url).endsWith('/models')) return Response.json(models);
		return Response.json(answer(JSON.parse(String(init!.body))));
	});
	vi.stubGlobal('fetch', asked);
	return asked;
}
const openai = (...ids: string[]) => ({ data: ids.map((id) => ({ id })) });
const said = (content: string, more = {}) => ({
	choices: [{ message: { content }, finish_reason: 'stop', ...more }],
});

describe('a page reader’s answer', () => {
	it('is blocks in whole pixels, with how sure it was of each word, and about where that stands', () => {
		const word = (text: string, line: number, certainty: number, more = {}) => ({
			text,
			block: 0,
			line,
			certainty,
			...more,
		});
		const raw = '<x_0.1><y_0.2>Herr Jöns\nPaul<x_0.5><y_0.601><class_Text>';
		const looked = { spot: [15.3, 3.8], at: new Float32Array([28.24, 25.6, 0.754, 40, 25.6, 0.2]) };
		const words = [
			word('Herr', 0, 0.987, { box: [20.4, 21.6, 44.7, 30.2], looked }),
			word('Jöns', 0, 0.5),
			word('Paul', 1, 1),
		];
		expect(blocksOf({ blocks: splitBlocks(raw), words }, size)).toEqual([
			{
				kind: 'Text',
				box: { x: 20, y: 20, w: 80, h: 40 },
				lines: [
					{
						text: 'Herr Jöns',
						certainty: 0.74,
						words: [
							{ certainty: 0.99, near: [20, 22, 25, 8], looked: [28, 26, 0.75, 40, 26, 0.2] },
							{ certainty: 0.5 },
						],
					},
					{ text: 'Paul', certainty: 1, words: [{ certainty: 1 }] },
				],
			},
		]);
	});

	it('keeps the block that it broke off in, and says nothing of what is not known', () => {
		const raw = '<x_0.1><y_0.2>1<x_0.1><y_0.2><class_Page-header><x_0.1><y_0.3>Herr Jö';
		expect(blocksOf({ blocks: splitBlocks(raw) }, size)).toEqual([
			{ kind: 'Page-header', box: { x: 20, y: 20, w: 1, h: 1 }, lines: [{ text: '1' }] },
			{ kind: 'Text', box: null, lines: [{ text: 'Herr Jö' }] },
		]);
	});

	it('is the text of a model that does not say where it stands', () => {
		const blocks = splitBlocks('# Protokoll\n\nHerr Jöns', { finish: 'stop' });
		expect(blocksOf({ blocks }, size)).toEqual([
			{ kind: 'Title', box: null, lines: [{ text: 'Protokoll' }] },
			{ kind: 'Text', box: null, lines: [{ text: 'Herr Jöns' }] },
		]);
	});
});

it('has the lines of a line model where they stand, unless the text came in one piece', () => {
	const bbox = { x: 1.2, y: 2, w: 30.7, h: 0.2, confidence: 0.9 };
	const polygon = [
		{ x: 1.2, y: 2 },
		{ x: 30, y: 2.6 },
	];
	const line = { text: 'Herr', confidence: 0.876, bbox: { ...bbox, polygon } };
	const rect = { x: 0, y: 0, w: 50, h: 50 };
	expect(
		foundBlocks([
			{ rect, name: 'text (90%)', lines: [line, { ...line, bbox }] },
			{ rect, lines: [line], whole: true },
		]),
	).toEqual([
		{
			name: 'text (90%)',
			box: rect,
			lines: [
				{ text: 'Herr', certainty: 0.88, box: { x: 1, y: 2, w: 31, h: 1 }, polygon: [1, 2, 30, 3] },
				{ text: 'Herr', certainty: 0.88, box: { x: 1, y: 2, w: 31, h: 1 } },
			],
		},
		{ box: rect, lines: [{ text: 'Herr', certainty: 0.88 }] },
	]);
});

describe('the model that reads', () => {
	it('is the one that was set, else the one that seems meant for pages, else the first', async () => {
		serve(openai('llama', 'my-htr', 'diffu-nemotron-parse-htr'));
		const nameWith = async (model?: string) =>
			(await readerOf({ url: 'http://gpu:8000', model })()).model;
		expect(await nameWith()).toBe('Swemotron-HTR');
		expect(await nameWith('my-htr')).toBe('my-htr');
		await expect(nameWith('gone')).rejects.toThrow(
			'has no model "gone" (RA_ATR_MODEL). It has: llama, my-htr, diffu-nemotron-parse-htr.',
		);
		serve(openai('llama', 'mistral'));
		expect(await nameWith()).toBe('llama');
	});

	it('is asked for with its key, and only once, until asking fails', async () => {
		const asked = serve(openai('htr'));
		const reader = readerOf({ url: 'http://gpu:8000', key: 'secret' });
		// It is asked a second time, whether anything is there at all.
		asked.mockRejectedValueOnce(new TypeError('no route'));
		asked.mockRejectedValueOnce(new TypeError('no route'));
		await expect(reader()).rejects.toMatchObject({ problem: 'unreachable' });
		await Promise.all([reader(), reader()]);
		await reader();
		expect(asked).toHaveBeenCalledTimes(3);
		expect(new Headers(asked.mock.calls[2]![1]!.headers).get('Authorization')).toBe(
			'Bearer secret',
		);
	});

	it('is missed in words where none is set', async () => {
		await expect(readerOf(null)()).rejects.toThrow('RA_ATR_MODEL_SERVER');
	});
});

describe('reading a page', () => {
	const read = async (answer: unknown) => {
		serve(openai('htr'), () => answer);
		const reader = await readerOf({ url: 'http://gpu:8000' })();
		return reader.read(picture, { id: 'a', size, signal });
	};

	it('is done when the model was, and has closed every block', async () => {
		expect(await read(said(ANSWER))).toEqual({
			blocks: [
				{ kind: 'Text', box: { x: 20, y: 20, w: 80, h: 40 }, lines: [{ text: 'Herr Jöns' }] },
			],
			isComplete: true,
		});
		expect(await read(said(`${ANSWER}<x_0.1><y_0.7>och`))).toMatchObject({ isComplete: false });
		expect(await read(said(ANSWER, { finish_reason: 'length' }))).toMatchObject({
			isComplete: false,
		});
		// One that never says where anything stands is done all the same.
		expect(await read(said('Herr Jöns'))).toEqual({
			blocks: [{ kind: 'Text', box: null, lines: [{ text: 'Herr Jöns' }] }],
			isComplete: true,
		});
	});

	it('is asked in the words that were set, of a model that knows more than one way', async () => {
		const asked = serve(openai('qwen'), () => said('Herr Jöns'));
		const prompt = 'Read the page.';
		const reader = await readerOf({ url: 'http://gpu:8000', prompt })();
		await reader.read(picture, { id: 'a', size, signal });
		const { messages } = JSON.parse(String(asked.mock.calls.at(-1)![1]!.body));
		expect(messages[0].content.at(-1)).toEqual({ type: 'text', text: prompt });
	});

	it('is asked of the model by its name, with the key', async () => {
		const asked = serve(openai('htr'), () => said(ANSWER));
		const reader = await readerOf({ url: 'http://gpu:8000', key: 'secret' })();
		await reader.read(picture, { id: 'a', size, signal });
		const [url, init] = asked.mock.calls.at(-1)!;
		expect(url).toBe('http://gpu:8000/v1/chat/completions');
		expect(JSON.parse(String(init!.body))).toMatchObject({ model: 'htr' });
		expect(new Headers(init!.headers).get('Authorization')).toBe('Bearer secret');
	});

	it('tells how much has been written, from a server that streams', async () => {
		serve(openai('htr'));
		const reader = await readerOf({ url: 'http://gpu:8000' })();
		const part = (content: string, finish_reason: string | null = null) =>
			`data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\n\n`;
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () =>
					new Response(part(ANSWER, 'stop') + 'data: [DONE]\n\n', {
						headers: { 'Content-Type': 'text/event-stream' },
					}),
			),
		);
		const onwritten = vi.fn<(characters: number) => void>();
		await reader.read(picture, { id: 'a', size, signal, onwritten });
		expect(onwritten).toHaveBeenCalledWith('Herr Jöns'.length);
	});

	it('goes to a server of the model protocol in its own words', async () => {
		const asked = serve(
			{
				protocol: '1',
				models: [
					{ name: 'lines', title: 'Lines', version: '2', reads: ['image'], returns: ['bbox'] },
				],
			},
			({ item }) => ({
				proposals: [
					{
						shape_type: 'bbox',
						x: 1,
						y: 2,
						width: 30,
						height: 4,
						text: item.id,
						score: 0.5,
					},
				],
			}),
		);
		const reader = await readerOf({ url: 'http://gpu:8000', key: 'secret' })();
		expect(reader.model).toBe('Lines 2');
		const stops = new AbortController();
		const ask = { id: 'A0065848_00010_left', size, signal: stops.signal };
		expect(await reader.read(picture, ask)).toEqual({
			blocks: [
				{
					box: { x: 1, y: 2, w: 30, h: 4 },
					lines: [
						{ text: 'A0065848_00010_left', certainty: 0.5, box: { x: 1, y: 2, w: 30, h: 4 } },
					],
				},
			],
			isComplete: true,
		});
		const [, init] = asked.mock.calls.at(-1)!;
		expect(new Headers(init!.headers).get('Authorization')).toBe('Bearer secret');
		stops.abort();
		expect(init!.signal!.aborted).toBe(true);
	});
});
