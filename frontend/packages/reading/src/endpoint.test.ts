import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Block } from './answer.ts';
import { apiRoot, type EndpointProblem } from './asking.ts';
import { endpointReader, servedAt, type Endpoint } from './endpoint.ts';
import { picturesOf } from './pictures.fixtures.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Answer every request with `answer`, and give what was asked. */
function serve(answer: () => Response) {
	const asked = vi.fn(async (_url: string, _init?: RequestInit) => answer());
	vi.stubGlobal('fetch', asked);
	return asked;
}

/** The answer of a server that says nothing: the ask only ends when it is ended. */
const silent = ({ signal }: RequestInit) =>
	new Promise<Response>((_, reject) => {
		signal!.addEventListener('abort', () => reject(signal!.reason));
	});

const problemOf = (work: Promise<unknown>): Promise<EndpointProblem | 'none'> =>
	work.then(
		() => 'none',
		(error: { problem: EndpointProblem }) => error.problem,
	);

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('apiRoot', () => {
	it.each([
		['localhost:8000', 'http://localhost:8000/v1'],
		['  http://gpu.local:8000/  ', 'http://gpu.local:8000/v1'],
		['https://host.example/v1', 'https://host.example/v1'],
		['https://host.example/v1/', 'https://host.example/v1'],
		['https://host.example/models/htr/v1', 'https://host.example/models/htr/v1'],
		['http://localhost:8000/v1/chat/completions', 'http://localhost:8000/v1'],
		['https://host.example/htr/v1/models/', 'https://host.example/htr/v1'],
		['https://host.example/v1/models/htr', 'https://host.example/v1/models/htr/v1'],
		['/gpu', 'https://app.example/gpu/v1'],
	])('takes %s', (typed, root) => {
		expect(apiRoot(typed, 'https://app.example')).toBe(root);
	});

	it.each(['', '   ', 'http://', 'http://a b'])('refuses %j', (typed) => {
		expect(() => apiRoot(typed, 'https://app.example')).toThrow(
			expect.objectContaining({ problem: 'address' }),
		);
	});
});

describe('servedAt', () => {
	it('gives the names of the models and where they are from, and sends the key', async () => {
		const asked = serve(() =>
			json({ data: [{ id: 'reader', root: '/model' }, { id: 'other', root: null }, {}] }),
		);
		expect(await servedAt('localhost:8000', 'secret')).toEqual({
			kind: 'openai',
			models: [
				{ name: 'reader', title: 'reader', takesBox: false, root: '/model' },
				{ name: 'other', title: 'other', takesBox: false },
			],
		});
		const [url, init] = asked.mock.calls[0]!;
		expect(url).toBe('http://localhost:8000/v1/models');
		expect(init?.headers).toEqual({ Authorization: 'Bearer secret' });
	});

	it.each([
		['Gabriel/diffu-nemotron-parse-htr', 'Swemotron-HTR'],
		['diffu-nemotron-parse-htr', 'Swemotron-HTR'],
		['swemotron-htr', 'Swemotron-HTR'],
		['nemotron', 'Nemotron'],
		['nvidia/Nemotron-3.5-Parse', 'Nemotron'],
		['nemotron-3.5-parse', 'Nemotron'],
		['diffu-nemotron-parse-htr-next', 'diffu-nemotron-parse-htr-next'],
	])('calls %s what it is called in this browser: %s', async (name, title) => {
		serve(() => json({ data: [{ id: name }] }));
		expect((await servedAt('localhost:8000')).models).toEqual([{ name, title, takesBox: false }]);
	});

	it('leaves out the models that take no pictures, where the server says so', async () => {
		const taking = (id: string, ...input_modalities: string[]) => ({
			id,
			architecture: { input_modalities },
		});
		const namesOf = async (...data: object[]) => {
			serve(() => json({ data }));
			return (await servedAt('localhost:8080')).models.map(({ name }) => name);
		};
		const text = taking('llama', 'text');
		expect(await namesOf(text, taking('reader', 'text', 'image'), { id: 'other' })).toEqual([
			'reader',
			'other',
		]);
		// It says best itself what is missing: llama.cpp's server names the file that it was not given.
		expect(await namesOf(text)).toEqual(['llama']);
	});

	it.each([
		['key', () => json({}, 401)],
		['key', () => json({}, 403)],
		['answer', () => json({}, 404)],
		['answer', () => json({}, 500)],
		['busy', () => json({}, 502)],
		['busy', () => json({}, 503)],
		['answer', () => new Response('<!doctype html>')],
		['answer', () => json({ data: [] })],
		['answer', () => json(null)],
		// The model protocol, but nothing that finds a place on a picture.
		['answer', () => json({ protocol: '1', models: [] })],
	] as const)('says what is wrong: %s', async (problem, answer) => {
		serve(answer);
		expect(await problemOf(servedAt('localhost:8000'))).toBe(problem);
	});

	it('says that a server cannot be reached', async () => {
		vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
		expect(await problemOf(servedAt('localhost:8000'))).toBe('unreachable');
	});

	it('says that a server is there, but closed to this site', async () => {
		vi.stubGlobal('fetch', (_: string, { mode }: RequestInit) =>
			mode === 'no-cors'
				? Promise.resolve(new Response())
				: Promise.reject(new TypeError('Failed to fetch')),
		);
		expect(await problemOf(servedAt('localhost:8000'))).toBe('closed');
	});

	it('says what the browser has against it', async () => {
		vi.stubGlobal('location', new URL('https://app.example/'));
		vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')));
		expect(await problemOf(servedAt('http://gpu.example:8000'))).toBe('insecure');
		expect(await problemOf(servedAt('http://localhost:8000'))).toBe('unreachable');
	});
});

describe('endpointReader', () => {
	const picture = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
	const PAGE = { width: 1000, height: 1500 };
	const reader = (more: Partial<Endpoint> = {}, pictures = picturesOf(PAGE)) =>
		endpointReader({ url: 'localhost:8000', name: 'swemotron-htr', ...more }, pictures);
	const asking = { signal: new AbortController().signal, onWritten: () => {} };
	const textOf = (blocks: readonly Block[]) =>
		blocks.map(({ lines }) => lines.join('\n')).join('\n\n');
	const answer =
		(content: unknown, finish_reason = 'stop') =>
		() =>
			json({ choices: [{ message: { content }, finish_reason }] });
	const bodyOf = ([, init]: [string, RequestInit?]) => JSON.parse(String(init?.body));
	/** The first ask of all: whether the server says where its model looks. */
	const isQuestion = (init?: RequestInit) => JSON.parse(String(init?.body)).max_tokens === 1;

	it('asks as the model card says, with the picture in the request', async () => {
		const asked = serve(answer('text'));
		await reader().read(picture, asking);
		const [url] = asked.mock.lastCall!;
		expect(url).toBe('http://localhost:8000/v1/chat/completions');
		const body = bodyOf(asked.mock.lastCall!);
		expect(body).toMatchObject({
			model: 'swemotron-htr',
			temperature: 0,
			top_k: 1,
			max_tokens: 9000,
			skip_special_tokens: false,
		});
		// The served model has its own.
		expect(body).not.toHaveProperty('repetition_penalty');
		expect(body.messages[0].content[1].image_url.url).toBe('data:image/png;base64,AQID');
	});

	/** An answer that comes in the given pieces of text, as a server's network may cut it. */
	/** `brokenOff`: its connection is, after these. */
	const stream =
		(pieces: readonly string[], brokenOff = false) =>
		() => {
			const bytes = new TextEncoder();
			const waiting = [...pieces];
			const body = new ReadableStream({
				pull(controller) {
					const piece = waiting.shift();
					if (piece !== undefined) controller.enqueue(bytes.encode(piece));
					else if (brokenOff) controller.error(new TypeError('network error'));
					else controller.close();
				},
			});
			return new Response(body, {
				headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
			});
		};
	const event = (part: object) => `data: ${JSON.stringify(part)}\n\n`;
	/** Tokens as vLLM sends them, one or several a part: two of them make the Å. */
	const written = (tokens: [string, number][], finish_reason: string | null = null) =>
		event({
			choices: [
				{
					delta: { content: tokens.map(([token]) => token).join('') },
					logprobs: { content: tokens.map(([token, p]) => ({ token, logprob: Math.log(p) })) },
					finish_reason,
				},
			],
		});
	const PARTS = [
		event({ choices: [{ delta: { role: 'assistant', content: '' }, finish_reason: null }] }),
		written([
			['<x_0.1>', 1],
			['<y_0.2>', 1],
			['Kära', 0.9],
		]),
		written([
			[' ', 0.5],
			['', 0.5],
			['Å', 0.8],
		]),
		written([
			['ke', 0.5],
			['\n', 1],
			['hej', 0.7],
		]),
		written(
			[
				['<x_0.9>', 1],
				['<y_0.3>', 1],
				['<class_Text>', 1],
				['</s>', 1],
			],
			'stop',
		),
		event({ choices: [], usage: { total_tokens: 12 } }),
		'data: [DONE]\n\n',
	];
	const READ: Block = {
		cls: 'Text',
		box: [0.1, 0.2, 0.9, 0.3],
		isOpen: false,
		lines: ['Kära Åke', 'hej'],
	};

	it('gives the text while it is written, and how sure the model was of each word', async () => {
		const asked = serve(stream(PARTS));
		const seen: Block[][] = [];
		vi.spyOn(performance, 'now').mockImplementation(() => seen.length * 1000 + 1000);
		const onWritten = (blocks: Block[]) => void seen.push(blocks);
		const read = await reader().read(picture, { ...asking, onWritten });
		expect(bodyOf(asked.mock.lastCall!)).toMatchObject({ stream: true, logprobs: true });
		expect(seen[0]).toEqual([
			{ cls: null, box: null, start: [0.1, 0.2], isOpen: true, lines: ['Kära'] },
		]);
		expect(seen.at(-1)).toEqual([READ]);
		expect(read).toMatchObject({ blocks: [READ], finish: 'stop' });
		expect(read.words!.map(({ text, line }) => [text, line])).toEqual([
			['Kära', 0],
			['Åke', 0],
			['hej', 1],
		]);
		const sure = read.words!.map(({ certainty }) => certainty);
		[0.9, 0.5 * 0.8 * 0.5, 0.7].forEach((p, i) => expect(sure[i]).toBeCloseTo(p));
	});

	it('knows the words of a page with a character that the model did not finish', async () => {
		// Its bytes are a token without a text, and a mark in the answer that no token has.
		const corner = ['<x_0.1>', '<y_0.2>'];
		const end = ['<x_0.9>', '<y_0.3>', '<class_Text>', '</s>'];
		const logprobs = {
			content: [...corner, '2', ' ', '', '℔:', ...end].map((token) => ({
				token,
				logprob: Math.log(0.5),
			})),
		};
		const content = [...corner, '2 \ufffd℔:', ...end].join('');
		serve(
			stream([
				event({ choices: [{ delta: { content }, logprobs, finish_reason: 'stop' }] }),
				'data: [DONE]\n\n',
			]),
		);
		const { words } = await reader().read(picture, asking);
		expect(words?.map(({ text }) => text)).toEqual(['2', '℔:']);
		expect(words?.[1]?.certainty).toBeCloseTo(0.25);
	});

	describe('of a region that is a table', () => {
		const table = { ...asking, asTable: true };
		it('gives the server the beginning, and has the words of what it wrote', async () => {
			const seen: Block[][] = [];
			vi.spyOn(performance, 'now').mockImplementation(() => seen.length * 1000 + 1000);
			const asked = serve(
				stream([
					written([
						['}{', 1],
						['cc', 0.5],
						['}\n', 1],
						['Råg', 0.9],
						[' &', 1],
						[' 4', 0.6],
						['\\\\\n', 1],
						['\\end{tabular}', 1],
						['<x_0.9>', 1],
						['<y_0.9>', 1],
						['<class_Table>', 1],
					]),
					written([['</s>', 1]], 'stop'),
				]),
			);
			const onWritten = (blocks: Block[]) => void seen.push(blocks);
			const read = await reader().read(picture, { ...table, onWritten });
			const { messages, ...body } = bodyOf(asked.mock.lastCall!);
			expect(body).toMatchObject({ continue_final_message: true, add_generation_prompt: false });
			expect(messages).toHaveLength(2);
			const [, { role, content: begun }] = messages;
			expect([role, begun.slice(-14)]).toEqual(['assistant', '\\begin{tabular']);
			const whole = { cls: 'Table', box: [0.001, 0.001, 0.9, 0.9], lines: ['Råg\t4'] };
			expect(seen[0]).toMatchObject([whole]);
			expect(read.blocks).toMatchObject([whole]);
			expect(read.words!.map(({ text, certainty }) => [text, certainty.toFixed(1)])).toEqual([
				['Råg', '0.9'],
				['4', '0.6'],
			]);
		});

		it('takes the whole answer of a server that does not go on from it', async () => {
			serve(stream(PARTS));
			const read = await reader().read(picture, table);
			expect(read.blocks).toEqual([READ]);
			expect(read.words).toHaveLength(3);
		});

		it('is the only one that is begun so', async () => {
			const asked = serve(stream(PARTS));
			await reader().read(picture, asking);
			const body = bodyOf(asked.mock.lastCall!);
			expect(body.messages).toHaveLength(1);
			expect(body).not.toHaveProperty('continue_final_message');
		});
	});

	it('takes a stream however the network cuts it', async () => {
		serve(stream(PARTS.join('').split(/(?<=^[^]{17}(?:[^]{29})*)/)));
		expect((await reader().read(picture, asking)).blocks).toEqual([READ]);
	});

	it.each([400, 422])(
		'asks a server that refuses to give the probabilities without them, and does not try again: %s',
		async (status) => {
			const asked = vi.fn((_: string, init: RequestInit) =>
				Promise.resolve(
					String(init.body).includes('logprobs')
						? json({ error: { message: 'logprobs are not available' } }, status)
						: stream(PARTS)(),
				),
			);
			vi.stubGlobal('fetch', asked);
			const one = reader();
			for (const _ of [1, 2]) expect((await one.read(picture, asking)).blocks).toEqual([READ]);
			expect(asked.mock.calls.filter(([, init]) => !isQuestion(init))).toHaveLength(3);
		},
	);

	it('keeps what was written when it is stopped', async () => {
		const stopped = new AbortController();
		vi.stubGlobal('fetch', (_: string, init: RequestInit) => {
			if (isQuestion(init)) return Promise.resolve(answer('')());
			const body = new ReadableStream({
				start(controller) {
					controller.enqueue(new TextEncoder().encode(PARTS[1]));
					stopped.signal.onabort = () => controller.error(stopped.signal.reason);
				},
			});
			return Promise.resolve(
				new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }),
			);
		});
		const read = await reader().read(picture, {
			signal: stopped.signal,
			onWritten: () => stopped.abort(),
		});
		expect(read).toMatchObject({ blocks: [{ lines: ['Kära'], isOpen: true }], finish: 'stopped' });
	});

	describe('and a server that says where its model looked', () => {
		/** `np.save` of the 16-bit numbers [9, 0, 0, 1, 27, 27, 28, 0], in the shape (8, 1, 1). */
		const LOOKED =
			'k05VTVBZAQB2AHsnZGVzY3InOiAnPHUyJywgJ2ZvcnRyYW5fb3JkZXInOiBGYWxzZSwgJ3NoYXBlJzogKDgsIDEsIDEpLCB9ICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAoJAAAAAAABABsAGwAcAAAA';
		const TOKENS = ['<x_0.1>', '<y_0.2>', 'Kära', ' Å', 'ke', '<x_0.9>', '</s>'];
		const whole = (routed_experts: string | undefined) => () =>
			json({
				choices: [
					{
						message: { content: TOKENS.join('') },
						logprobs: { content: TOKENS.map((token) => ({ token, logprob: 0 })) },
						routed_experts,
						finish_reason: 'stop',
					},
				],
			});

		it('has the places of the words from an answer that comes whole', async () => {
			const asked = serve(whole(LOOKED));
			const one = reader();
			const [first] = [await one.read(picture, asking), await one.read(picture, asking)];
			// It is asked once whether it does, and then for the pages.
			expect(asked.mock.calls.map(([, init]) => isQuestion(init))).toEqual([true, false, false]);
			const [, page, next] = asked.mock.calls;
			expect(bodyOf(page!)).toMatchObject({ stream: false, logprobs: true, max_tokens: 9000 });
			expect(page![1]?.headers).toMatchObject({ 'x-drop-repeated-blocks': '0' });
			// The same picture again is looked at again.
			expect(bodyOf(page!).cache_salt).not.toBe(bodyOf(next!).cache_salt);
			// "Kära" from cell 1 in the first row; "Åke" from cell 11 of the second, 16 being in a row.
			expect(first.words!.map(({ text, box }) => [text, box])).toEqual([
				['Kära', [64, 0, 118.4, 24]],
				['Åke', [704, 8, 758.4, 40]],
			]);
		});

		it('takes the text and the certainties where the places do not fit the text', async () => {
			serve(whole(LOOKED));
			const { words } = await reader({}, picturesOf(null)).read(picture, asking);
			expect(words!.map(({ text, certainty, box }) => [text, certainty, box])).toEqual([
				['Kära', 1, undefined],
				['Åke', 1, undefined],
			]);
		});

		/** How each page was asked for: streamed, or whole for its places. */
		const pagesOf = (asked: ReturnType<typeof serve>) =>
			asked.mock.calls
				.filter(([, init]) => init?.body && !isQuestion(init))
				.map((call) => (bodyOf(call).stream ? 'streamed' : 'whole'));

		it('is asked again when it was gone', async () => {
			let up = false;
			const asked = serve(() => {
				if (!up) throw new TypeError('Failed to fetch');
				return whole(LOOKED)();
			});
			const one = reader();
			await expect(one.read(picture, asking)).rejects.toMatchObject({ problem: 'unreachable' });
			up = true;
			await one.read(picture, asking);
			expect(pagesOf(asked)).toEqual(['streamed', 'whole']);
		});

		it('is asked once when it takes pages, but not the question', async () => {
			const asked = vi.fn((_: string, init: RequestInit) =>
				isQuestion(init)
					? Promise.reject(new TypeError('Failed to fetch'))
					: Promise.resolve(whole(LOOKED)()),
			);
			vi.stubGlobal('fetch', asked);
			const one = reader();
			for (const _ of [1, 2])
				expect(textOf((await one.read(picture, asking)).blocks)).toContain('Kära Åke');
			expect(asked.mock.calls.filter(([, init]) => init.body && isQuestion(init))).toHaveLength(1);
			// Its name says what it is.
			const [text] = bodyOf(asked.mock.lastCall!).messages[0].content;
			expect(text.text).toContain('<predict_bbox>');
		});

		it('is asked once by pages that begin together', async () => {
			const asked = serve(whole(LOOKED));
			const one = reader();
			await Promise.all([1, 2, 3].map(() => one.read(picture, asking)));
			expect(asked.mock.calls.filter(([, init]) => isQuestion(init))).toHaveLength(1);
			expect(pagesOf(asked)).toEqual(['whole', 'whole', 'whole']);
		});

		it('is asked by the next page when the one that asked is stopped', async () => {
			const stopped = new AbortController();
			const answers = [silent, async () => whole(LOOKED)()];
			const asked = vi.fn((_: string, init: RequestInit = {}) =>
				(answers.length > 1 ? answers.shift()! : answers[0]!)(init),
			);
			vi.stubGlobal('fetch', asked);
			const one = reader();
			const first = one.read(picture, { ...asking, signal: stopped.signal });
			const others = Promise.all([1, 2].map(() => one.read(picture, asking)));
			stopped.abort();
			await expect(first).rejects.toMatchObject({ name: 'AbortError' });
			await others;
			expect(asked.mock.calls.filter(([, init]) => isQuestion(init))).toHaveLength(2);
			expect(pagesOf(asked)).toEqual(['whole', 'whole']);
		});

		it('is not taken for one when it names the experts of its model', async () => {
			const experts =
				'k05VTVBZAQB2AHsnZGVzY3InOiAnPHUyJywgJ2ZvcnRyYW5fb3JkZXInOiBGYWxzZSwgJ3NoYXBlJzogKDIsIDEsIDIpLCB9ICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAoBAAIAAwAEAA==';
			const asked = serve(whole(experts));
			await reader().read(picture, asking);
			expect(pagesOf(asked)).toEqual(['streamed']);
		});

		it('leaves the others to stream', async () => {
			const asked = serve(whole(undefined));
			await reader().read(picture, asking);
			expect(bodyOf(asked.mock.lastCall!).stream).toBe(true);
			expect(asked.mock.lastCall![1]?.headers).not.toHaveProperty('x-drop-repeated-blocks');
		});
	});

	describe('asks another model', () => {
		const chandra: Partial<Endpoint> = { name: 'chandra-ocr-2' };
		const page = '<div data-bbox="0 0 1000 500" data-label="Text"><p>Hej</p></div>';
		const { signal } = asking;
		const told = (tokens: string[]) =>
			stream([written(tokens.map((token) => [token, 0.5])), written([['<|im_end|>', 1]], 'stop')]);

		it('in its own words, with the picture first and at the size that it takes', async () => {
			const asked = serve(
				told(['<div data-bbox="0 0 1000 500" data-label="Text">', '<p>Hej</p></div>']),
			);
			const largest = picturesOf({ width: 1000, height: 1540 });
			const read = await reader({ name: 'LightOnOCR-2-1B' }, largest).read(picture, asking);
			// It is known, so there is nothing to find out first.
			expect(asked).toHaveBeenCalledOnce();
			const body = bodyOf(asked.mock.lastCall!);
			expect(body).toMatchObject({ model: 'LightOnOCR-2-1B', stream: true, temperature: 0 });
			expect(body.messages).toHaveLength(1);
			// The picture is no larger than it takes: it goes as it is.
			expect(body.messages[0].content).toEqual([
				{ type: 'image_url', image_url: { url: 'data:image/png;base64,AQID' } },
			]);
			expect(read.blocks).toEqual([
				{ cls: 'Text', box: [0, 0, 1, 0.5], isOpen: false, lines: ['Hej'] },
			]);
			expect(read.scaledTo).toBeUndefined();
		});

		it('about a larger picture at that size, which is no loss to tell of', async () => {
			const asked = serve(told([page]));
			const large = picturesOf({ width: 3000, height: 4096 });
			const read = await reader(chandra, large).read(picture, asking);
			const [{ image_url }] = bodyOf(asked.mock.lastCall!).messages[0].content;
			expect(image_url.url).toMatch(/^data:image\/jpeg/);
			expect(read.scaledTo).toBeUndefined();
			// Smaller than that is one, but not for a picture that has no more itself.
			const readAt = async (maxSide: number, pictures = large) =>
				(await reader(chandra, pictures).read(picture, { ...asking, maxSide })).scaledTo;
			expect(await readAt(1024)).toBe(1024);
			expect(await readAt(0)).toBeUndefined();
			expect(await readAt(2048)).toBeUndefined();
			expect(await readAt(4000)).toBeUndefined();
			expect(await readAt(1600, picturesOf(PAGE))).toBeUndefined();
		});

		it('about a picture of a size or a kind that nobody can tell', async () => {
			const asked = serve(told([page]));
			const smaller = vi.fn(async () => ({
				picture: new Blob([new Uint8Array([4])]),
				size: PAGE,
				full: PAGE,
			}));
			await reader(chandra, { ...picturesOf(null), smaller }).read(picture, asking);
			expect(smaller).toHaveBeenCalledOnce();
			const [{ image_url }] = bodyOf(asked.mock.lastCall!).messages[0].content;
			expect(image_url.url).toBe('data:image/jpeg;base64,BA==');
		});

		it('about one table, and has it as one', async () => {
			const asked = serve(told(['<table><tr><td>Råg</td><td>4</td></tr></table>']));
			const table = { ...asking, isRegion: true, asTable: true };
			const { blocks } = await reader(chandra).read(picture, table);
			expect(blocks).toEqual([
				{ cls: 'Table', box: [0, 0, 1, 1], isOpen: false, lines: ['Råg\t4'] },
			]);
			expect(bodyOf(asked.mock.lastCall!).messages).toHaveLength(1);
		});

		it('and finds places in the pixels of the picture that it was given', async () => {
			serve(told(['[{"bbox": [0, 0, 768, 1024], "category": "Text", "text": "Hej"}]']));
			const large = picturesOf({ width: 3000, height: 4096 });
			const boxIn = async (pictures = large) =>
				(await reader({ name: 'dots.mocr' }, pictures).read(picture, asking)).blocks[0]!.box;
			expect(await boxIn()).toEqual([0, 0, 768 / 1500, 0.5]);
			// One that went as it is.
			expect(await boxIn(picturesOf({ width: 1536, height: 1280 }))).toEqual([0, 0, 0.5, 0.8]);
		});

		it('and knows how sure it was, though its last token is not in the text', async () => {
			const content = ['Hej', ' du'].map((token) => ({ token, logprob: Math.log(0.5) }));
			const end = { token: '<|im_end|>', logprob: 0 };
			serve(
				stream([
					event({ choices: [{ delta: { content: 'Hej du' }, logprobs: { content } }] }),
					event({
						choices: [{ delta: {}, logprobs: { content: [end] }, finish_reason: 'stop' }],
					}),
				]),
			);
			const { words } = await reader(chandra).read(picture, asking);
			expect(words!.map(({ text, certainty }) => [text, certainty])).toEqual([
				['Hej', 0.5],
				['du', 0.5],
			]);
		});

		it('in the words that a person wrote', async () => {
			const asked = serve(told([page]));
			const prompt = { words: 'Läs sidan.' };
			const own = reader({ ...chandra, prompt });
			await own.read(picture, asking);
			expect(bodyOf(asked.mock.lastCall!).messages[0].content[1].text).toBe('Läs sidan.');
			// For the record of what it reads.
			expect([own.ownPrompt!(), reader(chandra).ownPrompt!()]).toEqual([prompt, undefined]);
		});

		it('for the regions of the page, and has them with their places', async () => {
			const region = { kind: 'Text', box: [0, 0, 1000, 500], lines: ['Hej', 'du'] };
			const asked = serve(told([JSON.stringify({ regions: [region] })]));
			const own = reader({ name: 'mistral-ocr', prompt: { asRegions: true } });
			const { blocks } = await own.read(picture, asking);
			expect(blocks).toEqual([
				{ cls: 'Text', box: [0, 0, 1, 0.5], isOpen: false, lines: ['Hej', 'du'] },
			]);
			expect(bodyOf(asked.mock.lastCall!)).toHaveProperty('response_format.type', 'json_schema');
			expect(own.ownPrompt!()).toEqual({ asRegions: true });
		});

		it('about a region, whose text stands there though it does not say where', async () => {
			serve(told(['Ett.\n\nTvå.']));
			const seen: Block[][] = [];
			const onWritten = (blocks: Block[]) => void seen.push(blocks);
			const { blocks } = await reader({ name: 'glm-ocr' }).read(picture, {
				...asking,
				isRegion: true,
				onWritten,
			});
			const block = { cls: 'Text', box: [0, 0, 1, 1], lines: ['Ett.', 'Två.'] };
			expect(seen[0]).toEqual([{ ...block, isOpen: true }]);
			expect(blocks).toEqual([{ ...block, isOpen: false }]);
		});

		describe('that nobody knows', () => {
			const unknown: Partial<Endpoint> = { name: 'reader' };

			it('once whether it is a page reader of this project, which begins with a corner', async () => {
				const asked = vi.fn((_: string, init?: RequestInit) =>
					Promise.resolve(isQuestion(init) ? answer('<x_0.02>')() : stream(PARTS)()),
				);
				vi.stubGlobal('fetch', asked);
				const one = reader({ ...unknown, prompt: { words: 'Läs sidan.' } });
				for (const _ of [1, 2]) expect((await one.read(picture, asking)).blocks).toEqual([READ]);
				expect(asked).toHaveBeenCalledTimes(3);
				const [first] = bodyOf(asked.mock.lastCall as [string, RequestInit]).messages[0].content;
				expect(first).toMatchObject({
					type: 'text',
					text: expect.stringContaining('<predict_bbox>'),
				});
				// Such a one heeds no words but its own.
				expect(one.ownPrompt!()).toBeUndefined();
			});

			it('and says so to whoever wants to know, without asking twice', async () => {
				const asked = serve(answer('<x_0.02>'));
				const one = reader(unknown);
				expect(await Promise.all([one.isOurs(signal), one.isOurs(signal)])).toEqual([true, true]);
				expect(await one.isOurs(signal)).toBe(true);
				expect(asked).toHaveBeenCalledOnce();
				serve(answer('The picture is empty.'));
				expect(await reader(unknown).isOurs(signal)).toBe(false);
				// Where the name says it, nobody has to be asked.
				const silent = serve(() => json({}, 500));
				expect(await reader().isOurs(signal)).toBe(true);
				expect(await reader(chandra).isOurs(signal)).toBe(false);
				expect(silent).not.toHaveBeenCalled();
				// Nor can it be said by one that does not answer.
				expect(await reader(unknown).isOurs(signal)).toBe(false);
			});

			it.each([
				['answers something else', answer('The picture is empty.')],
				['does not take the question', () => json({ message: 'top_k: extra fields' }, 400)],
			])('in words of ours when it %s', async (_, reply) => {
				const asked = vi.fn((_: string, init?: RequestInit) =>
					Promise.resolve(isQuestion(init) ? reply() : told(['Hej'])()),
				);
				vi.stubGlobal('fetch', asked);
				const one = reader(unknown);
				for (const _ of [1, 2])
					expect(textOf((await one.read(picture, asking)).blocks)).toBe('Hej');
				expect(asked).toHaveBeenCalledTimes(3);
				const { messages } = bodyOf(asked.mock.lastCall as [string, RequestInit]);
				expect(messages[0].content[1].text).toMatch(/^Read the text on this page/);
			});
		});

		describe('without what its server refuses', () => {
			const EXTRAS = [
				'temperature',
				'logprobs',
				'max_tokens',
				'chat_template_kwargs',
				'reasoning_effort',
				'response_format',
			];
			const but = (...names: string[]) => EXTRAS.filter((name) => !names.includes(name));
			/** What the requests had of these, for pages from a server that says so about what it does not take. */
			const extrasOf = async (
				refusal: (body: Record<string, unknown>) => string | undefined,
				pages = 1,
			) => {
				const sent: string[][] = [];
				vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
					if (isQuestion(init)) return answer('x')();
					const body = JSON.parse(String(init.body));
					sent.push(EXTRAS.filter((name) => name in body));
					const message = refusal(body);
					return message ? json({ error: { message } }, 400) : told(['Hej'])();
				});
				const one = reader({ name: 'some-model', prompt: { asRegions: true } });
				for (let i = 0; i < pages; i++) await one.read(picture, asking);
				return sent;
			};

			it('takes away the one that it names, and does not ask for it again', async () => {
				const sent = await extrasOf(
					({ max_tokens }) =>
						max_tokens
							? "This model's maximum context length is 8192 tokens. However, you requested 9913."
							: undefined,
					2,
				);
				expect(sent).toEqual([EXTRAS, but('max_tokens'), but('max_tokens')]);
			});

			it.each([
				['reasoning_effort', '"some-model" does not support thinking'],
				['reasoning_effort', "Unsupported parameter: 'reasoning_effort'"],
				['response_format', 'response_format is not supported by this server'],
				['response_format', "Invalid 'json_schema': unsupported keyword 'minItems'"],
				['response_format', 'failed to parse grammar'],
			])('knows %s where the server says: %s', async (name, message) => {
				const sent = await extrasOf((body) => (name in body ? message : undefined));
				expect(sent).toEqual([EXTRAS, but(name)]);
			});

			it('takes them away one after the other', async () => {
				const sent = await extrasOf((body) =>
					'chat_template_kwargs' in body
						? 'Unrecognized request argument supplied: chat_template_kwargs'
						: 'max_tokens' in body
							? "Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens' instead."
							: undefined,
				);
				expect(sent.at(-1)).toEqual(but('chat_template_kwargs', 'max_tokens'));
				expect(sent).toHaveLength(3);
			});

			it('takes away all where it names none', async () => {
				const sent = await extrasOf((body) => ('logprobs' in body ? 'Bad request' : undefined));
				expect(sent).toEqual([EXTRAS, []]);
			});

			it('says what is wrong when it is none of them', async () => {
				await expect(extrasOf(() => 'cannot identify image file')).rejects.toThrow(
					'cannot identify image file (400)',
				);
			});
		});

		it('and stops one that has run away', async () => {
			let isGone = false;
			let sent = 0;
			const body = new ReadableStream({
				pull(controller) {
					const text = sent++ === 0 ? 'Först detta, ' : 'och de måtte, at de kunne, '.repeat(10);
					controller.enqueue(new TextEncoder().encode(written([[text, 0.5]])));
				},
				cancel() {
					isGone = true;
				},
			});
			serve(() => new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }));
			vi.spyOn(performance, 'now').mockImplementation(() => sent * 1000);
			const { blocks, finish } = await reader(chandra).read(picture, asking);
			expect(finish).toBe('length');
			expect(blocks).toMatchObject([
				{ lines: ['Först detta, och de måtte, at de kunne,'], isOpen: true },
			]);
			expect(isGone).toBe(true);
			expect(sent).toBeLessThan(30);
		});
	});

	it('says when a picture was made smaller than it is', async () => {
		serve(stream(PARTS));
		const large = picturesOf({ width: 3000, height: 4000 });
		const small = await reader({}, large).read(picture, { ...asking, maxSide: 1536 });
		expect(small.scaledTo).toBe(1536);
		expect((await reader({}, large).read(picture, asking)).scaledTo).toBeUndefined();
	});

	it('says what went wrong after the answer had begun', async () => {
		serve(stream([PARTS[1]!, event({ error: { message: 'out of memory' } }), 'data: [DONE]\n\n']));
		await expect(reader().read(picture, asking)).rejects.toMatchObject({
			message: 'out of memory',
			said: 'failed',
		});
	});

	it('tells a whole answer from one that was cut off', async () => {
		serve(answer('text'));
		expect((await reader().read(picture, asking)).finish).toBe('stop');
		serve(() => json({ choices: [{ message: { content: 'text' } }] }));
		expect((await reader().read(picture, asking)).finish).toBe('stop');
		serve(answer('text', 'length'));
		expect((await reader().read(picture, asking)).finish).toBe('length');
	});

	describe('takes a stream that ends', () => {
		const isThere = async () => json({ data: [] });
		/** What comes of these parts, and how often the server was asked meanwhile whether it is there. */
		const ended = async (
			parts: readonly string[],
			models: (init: RequestInit) => Promise<Response> = isThere,
			{ signal, brokenOff }: { signal: AbortSignal; brokenOff?: boolean } = asking,
		) => {
			let questions = 0;
			vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
				if (!url.endsWith('/models'))
					return isQuestion(init) ? stream(PARTS)() : stream(parts, brokenOff)();
				questions++;
				return models(init);
			});
			const { finish } = await reader().read(picture, { ...asking, signal });
			return [finish, questions];
		};
		const because = (finish_reason: string) => event({ choices: [{ delta: {}, finish_reason }] });
		const UNSAID = PARTS.slice(0, 4);

		it('for whole when it was done, however the server says so', async () => {
			// Without a last mark, and with the reason in a part of its own.
			expect(await ended(PARTS.slice(0, 5))).toEqual(['stop', 0]);
			for (const why of ['stop', 'eos_token'])
				expect(await ended([...UNSAID, because(why)])).toEqual(['stop', 0]);
		});

		it.each(['length', 'abort', 'error', 'repetition', 'content_filter'])(
			'for not whole when it ended for “%s”',
			async (why) => {
				expect(await ended([...UNSAID, because(why)])).toEqual(['length', 0]);
			},
		);

		it('for not whole when nothing says why it ended, and the server is there', async () => {
			expect(await ended(UNSAID)).toEqual(['length', 1]);
			expect(await ended([...UNSAID, 'data: [DONE]\n\n'])).toEqual(['length', 1]);
			// It has another answer now, or wants a key: somebody is there.
			expect(await ended(UNSAID, async () => json({}, 404))).toEqual(['length', 1]);
			expect(await ended(UNSAID, async () => json({}, 401))).toEqual(['length', 1]);
		});

		it('for not whole when its connection broke off, and the server is there', async () => {
			expect(await ended(UNSAID, isThere, { ...asking, brokenOff: true })).toEqual(['length', 1]);
			// After the last word it is of no matter.
			expect(await ended(PARTS.slice(0, 5), isThere, { ...asking, brokenOff: true })).toEqual([
				'stop',
				0,
			]);
		});

		it('for none when its connection broke off before it had begun', async () => {
			const before = ended([], isThere, { ...asking, brokenOff: true });
			expect(await problemOf(before)).toBe('unreachable');
		});

		it.each([
			['unreachable', () => Promise.reject(new TypeError('Load failed'))],
			['busy', async () => json({}, 502)],
			['busy', async () => json({}, 503)],
		])('for none when the server is gone: %s', async (problem, models) => {
			for (const brokenOff of [false, true]) {
				expect(await problemOf(ended(UNSAID, models, { ...asking, brokenOff }))).toBe(problem);
			}
			// It had not written anything yet.
			expect(await problemOf(ended([], models))).toBe(problem);
		});

		it('but asks no server whose answer came in one piece', async () => {
			const asked = serve(() => json({ choices: [{ message: { content: 'text' } }] }));
			expect((await reader().read(picture, asking)).finish).toBe('stop');
			expect(asked.mock.calls.filter(([url]) => url.endsWith('/models'))).toEqual([]);
		});

		it('for one without a text when nothing came, and the server is there', async () => {
			await expect(ended([])).rejects.toMatchObject({ problem: 'answer', message: 'no text' });
		});

		it('for one that was stopped, with what was written, when that is while it asks', async () => {
			const stopped = new AbortController();
			const models = (init: RequestInit) => {
				queueMicrotask(() => stopped.abort());
				return silent(init);
			};
			expect(await ended(UNSAID, models, { ...asking, signal: stopped.signal })).toEqual([
				'stopped',
				1,
			]);
		});
	});

	it('knows a whole answer that was cut off from one that is none', async () => {
		const cutOff = () =>
			new ReadableStream({
				start(controller) {
					controller.enqueue(new TextEncoder().encode('{"choices": [{"message"'));
					controller.error(new TypeError('Load failed'));
				},
			});
		serve(() => new Response(cutOff()));
		expect(await problemOf(reader().read(picture, asking))).toBe('unreachable');
		serve(() => new Response('{"choices": [{"message"'));
		expect(await problemOf(reader().read(picture, asking))).toBe('answer');
	});

	describe('of a server that is there, but', () => {
		const onbusy = vi.fn();
		beforeEach(() => void onbusy.mockClear());

		/** Pages that were asked for, and what came of the last one. */
		const readFrom = async (status: number) => {
			vi.useFakeTimers();
			const asked = serve(() => json({}, status));
			const problem = problemOf(reader({ onbusy }).read(picture, asking));
			await vi.runAllTimersAsync();
			vi.useRealTimers();
			return [await problem, asked.mock.calls.length];
		};

		it.each([502, 504])(
			'whose proxy finds nobody behind it, says so at once: %s',
			async (status) => {
				// The question of where it looks, and the page.
				expect(await readFrom(status)).toEqual(['busy', 2]);
			},
		);

		it.each([429, 503])('is busy, says so after the last try: %s', async (status) => {
			expect(await readFrom(status)).toEqual(['busy', 6]);
			expect(onbusy.mock.calls).toEqual([[true], [false]]);
		});

		it('fails over this page, says that', async () => {
			expect(await readFrom(500)).toEqual(['answer', 2]);
			expect(onbusy).not.toHaveBeenCalled();
		});

		it('is too busy for a page after it had time for the question, says so as well', async () => {
			vi.useFakeTimers();
			const replies = [answer('x'), () => json({}, 503), answer('the text')];
			serve(() => replies.shift()!());
			const read = reader({ onbusy }).read(picture, asking);
			await vi.runAllTimersAsync();
			vi.useRealTimers();
			expect(textOf((await read).blocks)).toBe('the text');
			expect(onbusy.mock.calls).toEqual([[true], [false]]);
		});

		it('is busy when the reading is stopped, waits no more', async () => {
			const stopped = new AbortController();
			const text = () => {
				stopped.abort();
				return Promise.resolve('');
			};
			serve(() => Object.assign(json({}, 503), { text }));
			const read = reader({ onbusy }).read(picture, { ...asking, signal: stopped.signal });
			await expect(read).rejects.toMatchObject({ name: 'AbortError' });
			expect(onbusy.mock.calls).toEqual([[true], [false]]);
		});

		it('is busy until it takes the page, is not said to be while it writes', async () => {
			vi.useFakeTimers();
			const said: string[] = [];
			onbusy.mockImplementation((isBusy: boolean) => said.push(isBusy ? 'busy' : 'free'));
			const replies = [() => json({}, 429), answer('x'), answer('the text')];
			serve(() => replies.shift()!());
			const onWritten = () => said.push('writes');
			const read = reader({ onbusy }).read(picture, { ...asking, onWritten });
			await vi.runAllTimersAsync();
			vi.useRealTimers();
			await read;
			expect([...new Set(said)]).toEqual(['busy', 'free', 'writes']);
		});
	});

	describe('of a server that says nothing', () => {
		const minutes = (n: number) => vi.advanceTimersByTimeAsync(60_000 * n);
		const sleep = (seconds: number) =>
			new Promise<void>((resolve) => void setTimeout(resolve, 1000 * seconds));
		beforeEach(() => void vi.useFakeTimers());
		afterEach(() => void vi.useRealTimers());

		/** The page is answered with `page`, and the question whether it is there with `models`. */
		const serveSlowly = (
			page: (init: RequestInit) => Promise<Response>,
			models: (init: RequestInit) => Promise<Response>,
		) => {
			const asked = vi.fn((url: string, init: RequestInit) => {
				if (url.endsWith('/models')) return models(init);
				return isQuestion(init) ? Promise.resolve(answer('x')()) : page(init);
			});
			vi.stubGlobal('fetch', asked);
			return () => asked.mock.calls.filter(([url]) => url.endsWith('/models'));
		};

		it('waits while it is there, however long that takes', async () => {
			const late = Promise.withResolvers<Response>();
			const questions = serveSlowly(
				() => late.promise,
				async () => json({ data: [] }),
			);
			const read = reader({ key: 'secret' }).read(picture, asking);
			await minutes(60.5);
			expect(questions()).toHaveLength(60);
			expect(questions()[0]).toEqual([
				'http://localhost:8000/v1/models',
				expect.objectContaining({
					cache: 'no-store',
					headers: { Authorization: 'Bearer secret' },
				}),
			]);
			late.resolve(answer('at last')());
			expect(textOf((await read).blocks)).toBe('at last');
			await minutes(5);
			expect(questions()).toHaveLength(60);
		});

		it('asks nothing beside while the answer comes, however slowly', async () => {
			const questions = serveSlowly(async () => {
				await sleep(50);
				const body = new ReadableStream({
					async pull(controller) {
						await sleep(50);
						const part = parts.shift();
						if (part) controller.enqueue(new TextEncoder().encode(part));
						else controller.close();
					},
				});
				return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
			}, silent);
			const parts = [...PARTS];
			const read = reader().read(picture, asking);
			await minutes(PARTS.length + 2);
			expect((await read).blocks).toEqual([READ]);
			expect(questions()).toEqual([]);
		});

		it('gives it up when it does not say that it is there either', async () => {
			serveSlowly(silent, silent);
			const problem = problemOf(reader().read(picture, asking));
			await minutes(15.01);
			expect(await problem).toBe('unreachable');
		});

		it('gives it up in the middle of an answer as well', async () => {
			const begun = (init: RequestInit) => {
				const body = new ReadableStream({
					start(controller) {
						controller.enqueue(new TextEncoder().encode(PARTS[1]));
						// As a browser says it that does not pass the reason on.
						init.signal!.onabort = () => controller.error(new DOMException('', 'AbortError'));
					},
				});
				const headers = { 'Content-Type': 'text/event-stream' };
				return Promise.resolve(new Response(body, { headers }));
			};
			serveSlowly(begun, () => Promise.reject(new TypeError('Failed to fetch')));
			const problem = problemOf(reader().read(picture, asking));
			await minutes(1.01);
			expect(await problem).toBe('unreachable');
		});

		it('waits no more when it is stopped', async () => {
			const stopped = new AbortController();
			const questions = serveSlowly(silent, silent);
			const read = reader().read(picture, { ...asking, signal: stopped.signal });
			setTimeout(() => stopped.abort(), 90_000);
			const ended = expect(read).rejects.toMatchObject({ name: 'AbortError' });
			await minutes(2);
			await ended;
			expect(questions().map(([, { signal }]) => signal?.aborted)).toEqual([true]);
		});
	});

	it('says what the server says is wrong', async () => {
		serve(() => json({ object: 'error', message: 'The picture is too large.' }, 400));
		await expect(reader().read(picture, asking)).rejects.toMatchObject({
			message: 'The picture is too large. (400)',
			said: 'refused',
		});
		serve(() => json({}, 500));
		await expect(reader().read(picture, asking)).rejects.toMatchObject({ said: 'failed' });
	});

	it.each([
		['no choice', () => json({})],
		['a web page', () => new Response('<!doctype html><h1>Sign in</h1>')],
		[
			'a web page',
			() => new Response('<h1>Sign in</h1>', { headers: { 'Content-Type': 'text/html' } }),
		],
	] as const)('takes %s for no answer of a model', async (_, reply) => {
		serve(reply);
		await expect(reader().read(picture, asking)).rejects.toMatchObject({
			problem: 'answer',
			said: undefined,
		});
	});

	it.each([
		['found nothing to write', 'stop'],
		['had no room left to write, as after a long thought', 'length'],
	] as const)('takes the answer of a model that %s', async (_, finish) => {
		serve(answer(null, finish));
		expect(await reader().read(picture, asking)).toMatchObject({ blocks: [], finish });
		serve(stream([event({ choices: [{ delta: {}, finish_reason: finish }] })]));
		expect(await reader().read(picture, asking)).toMatchObject({ blocks: [], finish });
	});
});
