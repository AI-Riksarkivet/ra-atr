import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Block } from './answer.ts';
import { CLAUDE, claudeReader, costOf, sideForClaude, tryClaude, type Used } from './claude.ts';
import { picturesOf } from './pictures.fixtures.ts';

const PAGE = JSON.stringify({
	regions: [
		{ category: 'Title', bbox: [100, 50, 900, 150], lines: ['Protokoll'] },
		{ category: 'Text', bbox: [100, 200, 900, 400], lines: ['Anno 1734 den', '3 Maji'] },
		{
			category: 'Table',
			bbox: [0, 500, 1000, 2000],
			rows: [
				['År', 'Summa'],
				['1734', '12'],
			],
		},
	],
});

const event = (type: string, data: object) =>
	`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;

/** An answer as Anthropic streams it, in the given pieces. */
const answerOf = (pieces: readonly string[], why = 'end_turn', details: object | null = null) =>
	[
		event('message_start', {
			message: {
				id: 'msg_1',
				type: 'message',
				role: 'assistant',
				model: CLAUDE.model,
				content: [],
				stop_reason: null,
				stop_sequence: null,
				usage: { input_tokens: 5000, output_tokens: 1 },
			},
		}),
		event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
		...pieces.map((text) =>
			event('content_block_delta', { index: 0, delta: { type: 'text_delta', text } }),
		),
		event('content_block_stop', { index: 0 }),
		event('message_delta', {
			delta: { stop_reason: why, stop_sequence: null, stop_details: details },
			usage: { output_tokens: 1500 },
		}),
		event('message_stop', {}),
	].join('');

const streamed = (body: BodyInit) =>
	new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
const refusedWith = (status: number, message: string, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify({ type: 'error', error: { type: 'some_error', message } }), {
		status,
		headers: { 'Content-Type': 'application/json', 'x-should-retry': 'false', ...headers },
	});

/** Read a page of the given size. No request leaves this computer. */
async function read(
	answer: () => Response | Promise<Response>,
	size = { width: 1000, height: 2000 },
	how = {},
) {
	const asked = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => answer());
	vi.stubGlobal('fetch', asked);
	const seen: Block[][] = [];
	const used: Used[] = [];
	const reader = claudeReader({ key: 'secret', onused: (u) => used.push(u) }, picturesOf(size));
	const work = reader.read(new Blob(['x'], { type: 'image/png' }), {
		signal: new AbortController().signal,
		onWritten: (blocks) => seen.push(blocks),
		...how,
	});
	const outcome = await work.then(
		(value) => ({ value, error: undefined }),
		(error: unknown) => ({ value: undefined, error }),
	);
	const body = () => JSON.parse(String(asked.mock.calls[0]![1]!.body));
	return { ...outcome, asked, body, seen, used };
}

afterEach(() => vi.unstubAllGlobals());

describe('sideForClaude', () => {
	it('leaves a picture that Claude sees as it is', () => {
		expect(sideForClaude({ width: 1000, height: 2000 })).toBe(2000);
	});

	it.each([
		{ width: 5000, height: 7000 },
		{ width: 7000, height: 5000 },
		{ width: 9000, height: 900 },
		{ width: 3001, height: 2999 },
	])('makes $width x $height as large as it may be, and no larger', (size) => {
		const side = sideForClaude(size);
		const squares = (at: number) => {
			const scale = at / Math.max(size.width, size.height);
			const [w, h] = [Math.ceil(size.width * scale), Math.ceil(size.height * scale)];
			return { count: Math.ceil(w / 28) * Math.ceil(h / 28), side: Math.ceil(at / 28) * 28 };
		};
		expect(squares(side).count).toBeLessThanOrEqual(4784);
		expect(squares(side).side).toBeLessThanOrEqual(2576);
		const more = squares(side + 1);
		expect(more.count > 4784 || more.side > 2576).toBe(true);
	});
});

it('counts what a page costs', () => {
	expect(costOf({ input: 5000, output: 1500 })).toBeCloseTo(0.05);
});

describe('claudeReader', () => {
	it('gives the regions with their places, lines and cells, and what was used up', async () => {
		const { value, used } = await read(() => streamed(answerOf([PAGE])));
		expect(value?.finish).toBe('stop');
		expect(value?.blocks.map(({ cls, lines }) => [cls, lines])).toEqual([
			['Title', ['Protokoll']],
			['Text', ['Anno 1734 den', '3 Maji']],
			['Table', ['År\tSumma', '1734\t12']],
		]);
		expect(value?.blocks[1]!.box).toEqual([0.1, 0.1, 0.9, 0.2]);
		expect(used).toEqual([{ input: 5000, output: 1500 }]);
	});

	it('asks Anthropic with the key, and sends the picture so that its places are right', async () => {
		const { asked, body } = await read(() => streamed(answerOf([PAGE])), {
			width: 5000,
			height: 7000,
		});
		const [url, init] = asked.mock.calls[0]!;
		expect(String(url)).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/);
		expect(new Headers(init!.headers).get('Authorization')).toBe('Bearer secret');
		const [{ content }] = body().messages;
		expect(content[0].transformations).toEqual({ oversized_image: 'error' });
		expect(content[0].source.media_type).toBe('image/jpeg');
		const [, width, height] = content[1].text.match(/which is (\d+) wide and (\d+) high/);
		expect(Math.max(width, height)).toBe(sideForClaude({ width: 5000, height: 7000 }));
	});

	it('shows the text while it is written', async () => {
		const { seen } = await read(() => streamed(answerOf([PAGE.slice(0, 80), PAGE.slice(80)])));
		expect(seen[0]?.[0]?.lines).toEqual(['Protokoll']);
	});

	it('says that an answer was cut off for want of room', async () => {
		const { value } = await read(() => streamed(answerOf([PAGE.slice(0, 120)], 'max_tokens')));
		expect(value?.finish).toBe('length');
		expect(value?.blocks[0]?.lines).toEqual(['Protokoll']);
	});

	it.each([
		['refusal', { type: 'refusal', category: null, explanation: 'Not this one' }, 'Not this one'],
		['schema_enforcement_failed', null, 'The answer had not the form it was asked for'],
	])('gives nothing of an answer that ends with %s', async (why, details, message) => {
		const { error } = await read(() => streamed(answerOf([PAGE.slice(0, 120)], why, details)));
		expect(error).toMatchObject({ problem: 'answer', said: 'failed', message });
	});

	it.each([
		[401, 'claudeKey'],
		[402, 'claudeKey'],
		[403, 'claudeKey'],
		[400, 'answer'],
		[429, 'claudeAway'],
		[529, 'claudeAway'],
	])('tells what is wrong at %i', async (status, problem) => {
		const { error } = await read(() => refusedWith(status, 'said so', { 'Retry-After': '7' }));
		expect(error).toMatchObject({ problem });
		expect((error as Error).message).toContain('said so');
		expect((error as { retryAfter?: number }).retryAfter).toBe(
			problem === 'claudeAway' ? 7 : undefined,
		);
	});

	it('keeps what was written when it is stopped', async () => {
		const stop = new AbortController();
		const open = () =>
			new ReadableStream<Uint8Array>({
				start(to) {
					const whole = answerOf([PAGE.slice(0, 80)]);
					to.enqueue(
						new TextEncoder().encode(whole.slice(0, whole.indexOf('event: content_block_stop'))),
					);
				},
			});
		const { value } = await read(() => streamed(open()), undefined, {
			signal: stop.signal,
			onWritten: () => stop.abort(),
		});
		expect(value?.finish).toBe('stopped');
		expect(value?.blocks[0]?.lines).toEqual(['Protokoll']);
	});
});

describe('tryClaude', () => {
	it('asks for the model, which costs nothing, with the key', async () => {
		const asked = vi.fn(async (_url: string, _init?: RequestInit) =>
			Response.json({ id: CLAUDE.model }),
		);
		vi.stubGlobal('fetch', asked);
		await tryClaude('secret');
		expect(asked).toHaveBeenCalledOnce();
		const [url, init] = asked.mock.calls[0]!;
		expect(url).toBe(`https://api.anthropic.com/v1/models/${CLAUDE.model}`);
		expect(init!.method?.toUpperCase()).toBe('GET');
	});

	it('says that the key is not taken', async () => {
		vi.stubGlobal('fetch', async () => refusedWith(401, 'invalid x-api-key'));
		await expect(tryClaude('wrong')).rejects.toMatchObject({ problem: 'claudeKey' });
	});
});
