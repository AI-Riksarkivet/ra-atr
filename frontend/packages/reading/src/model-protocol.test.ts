import { Ajv2020 } from 'ajv/dist/2020.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { servedAt } from './endpoint.ts';
import protocol from './model-protocol-openapi.json';
import { blocksOf, protocolReader, servedModels, type ServedModel } from './model-protocol.ts';
import { picturesOf } from './pictures.fixtures.ts';

/** The workbench's own statement of its protocol, as it publishes it: what is asked and answered here must fit it. */
const ajv = new Ajv2020({ strict: false });
ajv.addSchema(protocol, 'protocol');
function fits(name: keyof typeof protocol.components.schemas, value: unknown): string {
	const check = ajv.getSchema(`protocol#/components/schemas/${name}`)!;
	return check(value) ? 'fits' : ajv.errorsText(check.errors);
}

const model = {
	name: 'swedish-lion',
	version: '2024.08',
	title: 'Swedish Lion',
	reads: ['image'],
	prompts: ['box'],
	returns: ['bbox', 'polygon'],
	assesses: [],
};
const listing = {
	protocol: '1',
	models: [
		model,
		{ name: 'tagger', version: '1', reads: ['image'], returns: ['tag'] },
		{ name: 'names', version: '1', reads: ['text'], returns: ['bbox'] },
		{ name: 'judge', version: '1', reads: ['image'], assesses: ['bbox'] },
	],
};

const box = (x: number, y: number, width: number, height: number, text = '', label = '') => ({
	shape_type: 'bbox',
	x,
	y,
	width,
	height,
	text,
	label,
	score: 0.9,
});

const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), init);

/** Answer the asks one after another, the last one again and again. */
function serve(...answers: (() => Response)[]) {
	const asked = vi.fn((_url: string, _init?: RequestInit) =>
		Promise.resolve((answers.length > 1 ? answers.shift()! : answers[0]!)()),
	);
	vi.stubGlobal('fetch', asked);
	return asked;
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('servedModels', () => {
	it('gives the models that find places on a picture', () => {
		expect(fits('ModelListing', listing)).toBe('fits');
		expect(servedModels(listing)).toEqual([
			{ name: 'swedish-lion', title: 'Swedish Lion', version: '2024.08', takesBox: true },
		]);
	});

	it.each([
		['a listing of OpenAI\u2019s API', { object: 'list', data: [{ id: 'reader' }] }],
		['a later version of the protocol', { ...listing, protocol: '2' }],
		['nothing', null],
	])('does not take %s for its own', (_, other) => {
		expect(servedModels(other)).toBeNull();
	});

	it('is told apart from OpenAI\u2019s API by its listing', async () => {
		serve(() => json(listing));
		expect(await servedAt('localhost:8000', 'token')).toMatchObject({
			kind: 'protocol',
			models: [{ name: 'swedish-lion' }],
		});
	});
});

describe('blocksOf', () => {
	it('puts each line in the region around it, and both in reading order', () => {
		const blocks = blocksOf([
			box(600, 120, 300, 40, 'right, second'),
			box(110, 70, 300, 40, 'left'),
			box(600, 60, 300, 40, 'right, first'),
			box(580, 50, 340, 200, '', 'TextRegion'),
			box(100, 50, 340, 200, '', 'TextRegion'),
		]);
		expect(blocks.map(({ name, lines }) => [name, lines.map(({ text }) => text)])).toEqual([
			['TextRegion (90%)', ['left']],
			['TextRegion (90%)', ['right, first', 'right, second']],
		]);
		expect(blocks[0]!.rect).toEqual({ x: 100, y: 50, w: 340, h: 200 });
		expect(blocks[0]!.lines[0]).toEqual({
			bbox: { x: 110, y: 70, w: 300, h: 40, confidence: 0.9 },
			text: 'left',
			confidence: 0.9,
		});
	});

	it('gives a line to the innermost region, and lines in no region to a block of their own', () => {
		const blocks = blocksOf([
			box(0, 0, 1000, 500, '', 'Page'),
			box(100, 100, 300, 100, '', 'Table'),
			box(120, 120, 200, 40, 'in the table'),
			box(100, 700, 400, 40, 'below'),
		]);
		expect(blocks.map(({ name, lines }) => [name, lines.map(({ text }) => text)])).toEqual([
			['Page (90%)', []],
			['Table (90%)', ['in the table']],
			[undefined, ['below']],
		]);
		expect(blocks[2]!.rect).toEqual({ x: 100, y: 700, w: 400, h: 40 });
	});

	it('takes a polygon, and the box around it', () => {
		const line = {
			shape_type: 'polygon',
			polygon: [10, 20, 110, 25, 108, 60, 12, 55],
			text: 'words',
			score: 0.5,
		};
		expect(fits('Proposal', line)).toBe('fits');
		expect(blocksOf([line])[0]!.lines[0]!.bbox).toEqual({
			x: 10,
			y: 20,
			w: 100,
			h: 40,
			confidence: 0.5,
			polygon: [
				{ x: 10, y: 20 },
				{ x: 110, y: 25 },
				{ x: 108, y: 60 },
				{ x: 12, y: 55 },
			],
		});
	});

	it('says that the lines of a text in one piece have no places of their own', () => {
		const [block] = blocksOf([box(10, 10, 500, 300, 'first\nsecond\n', 'Text')]);
		expect(block!.whole).toBe(true);
		expect(block!.lines.map(({ text }) => text)).toEqual(['first', 'second']);
	});

	it('leaves out what lies outside the box that was asked for, and shapes with no place', () => {
		const tag = { shape_type: 'tag', label: 'letter', score: 1 };
		const all = [box(10, 10, 50, 20, 'in'), box(10, 500, 50, 20, 'out'), tag];
		const blocks = blocksOf(all, { x: 0, y: 0, w: 100, h: 100 });
		expect(blocks.flatMap(({ lines }) => lines.map(({ text }) => text))).toEqual(['in']);
	});
});

describe('protocolReader', () => {
	const served = servedModels(listing)![0]!;
	const onbusy = vi.fn<(isBusy: boolean) => void>();
	const reader = (url = 'localhost:8000', model: ServedModel = served) =>
		protocolReader({ url, key: 'token', model, onbusy }, picturesOf({ width: 1000, height: 1500 }));
	const picture = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
	const answer = { model: 'swedish-lion', version: '2024.08', proposals: [box(1, 2, 3, 4, 'hej')] };
	const asking = { id: 'volume-1/page 2', signal: new AbortController().signal };
	const bodyOf = (asked: ReturnType<typeof serve>, call = 0) =>
		JSON.parse(String(asked.mock.calls[call]![1]?.body));

	it('asks for a page as the protocol says, and reads the answer', async () => {
		expect(fits('ProposalsResponse', answer)).toBe('fits');
		const asked = serve(() => json(answer));
		const blocks = await reader('gpu.local:8000/models').read(picture, asking);
		expect(blocks[0]!.lines[0]!.text).toBe('hej');
		const [url, init] = asked.mock.calls[0]!;
		expect(url).toBe('http://gpu.local:8000/models/v1/proposals');
		expect(init?.headers).toMatchObject({ Authorization: 'Bearer token' });
		expect(fits('ProposalsRequest', bodyOf(asked))).toBe('fits');
		expect(bodyOf(asked).item.content).toEqual({ kind: 'image', mime: 'image/png', data: 'AQID' });
		expect(bodyOf(asked).prompts).toBeUndefined();
	});

	it('asks for one box of it where the model takes a box', async () => {
		const asked = serve(() => json(answer));
		const box = { x: 0, y: 0, w: 10, h: 10 };
		await reader().read(picture, { ...asking, box });
		expect(fits('ProposalsRequest', bodyOf(asked))).toBe('fits');
		expect(bodyOf(asked).prompts).toEqual({ box: { x: 0, y: 0, width: 10, height: 10 } });
		await reader(undefined, { ...served, takesBox: false }).read(picture, { ...asking, box });
		expect(bodyOf(asked, 1).prompts).toBeUndefined();
	});

	it.each([
		['when it says', '7', 7],
		['after a short time when it names a date', 'Wed, 21 Oct 2026 07:28:00 GMT', 2],
	])('asks a busy server again %s', async (_, after, seconds) => {
		vi.useFakeTimers();
		const busy = () => json({}, { status: 503, headers: { 'Retry-After': after } });
		const asked = serve(busy, () => json(answer));
		onbusy.mockClear();
		const read = reader().read(picture, asking);
		await vi.advanceTimersByTimeAsync(seconds * 1000 - 100);
		expect(asked).toHaveBeenCalledTimes(1);
		expect(onbusy.mock.calls).toEqual([[true]]);
		await vi.advanceTimersByTimeAsync(200);
		expect((await read)[0]!.lines[0]!.text).toBe('hej');
		expect(onbusy.mock.calls).toEqual([[true], [false]]);
	});

	it('gives up a wait for a busy server when it is stopped', async () => {
		serve(() => json({}, { status: 429 }));
		const stop = new AbortController();
		const read = reader().read(picture, {
			id: 'page',
			signal: stop.signal,
		});
		setTimeout(() => stop.abort(), 5);
		await expect(read).rejects.toMatchObject({ name: 'AbortError' });
	});

	it('takes a stop in the middle of an answer for a stop', async () => {
		const stop = new AbortController();
		serve(() => {
			const body = new ReadableStream({
				start(answer) {
					answer.enqueue(new TextEncoder().encode('{"proposals"'));
					stop.signal.addEventListener('abort', () => answer.error(stop.signal.reason));
				},
			});
			return new Response(body);
		});
		const read = reader().read(picture, {
			id: 'page',
			signal: stop.signal,
		});
		setTimeout(() => stop.abort(), 5);
		await expect(read).rejects.toMatchObject({ name: 'AbortError' });
	});

	it('gives up a server that says nothing, not even whether it is there', async () => {
		vi.useFakeTimers();
		const asked = vi.fn(
			(_: string, { signal }: RequestInit) =>
				new Promise<Response>((_, reject) => {
					signal!.addEventListener('abort', () => reject(signal!.reason));
				}),
		);
		vi.stubGlobal('fetch', asked);
		const one = reader();
		// Both are asked of one server: it is asked once.
		const reads = [1, 2].map(() => one.read(picture, asking));
		const ended = Promise.all(
			reads.map((read) => expect(read).rejects.toMatchObject({ problem: 'unreachable' })),
		);
		await vi.advanceTimersByTimeAsync(15 * 60_000);
		await ended;
		expect(asked.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
			'/v1/proposals',
			'/v1/proposals',
			'/v1/models',
		]);
	});

	it('says what the server says is wrong', async () => {
		serve(() => json({ status: 422, detail: 'the picture is not one' }, { status: 422 }));
		await expect(reader().read(picture, asking)).rejects.toThrow('the picture is not one (422)');
	});
});
