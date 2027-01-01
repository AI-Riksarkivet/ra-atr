import { afterEach, expect, it, vi } from 'vitest';
import { meaningModelAt, rowFrom, rowOfWords } from './served-meaning.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
function serve(...answers: Response[]) {
	const asked = vi.fn(async (_url: string, _init?: RequestInit) => answers.shift()!);
	vi.stubGlobal('fetch', asked);
	return asked;
}
const row = (...first: number[]) => [...first, ...Array<number>(768 - first.length).fill(0)];
const server = { url: 'localhost:8001', key: 'secret', model: 'embeddinggemma-2' };
const signal = new AbortController().signal;

afterEach(() => vi.unstubAllGlobals());

it.each([
	['the name', [{ id: 'reader' }, { id: 'google/embeddinggemma-2' }], 'google/embeddinggemma-2'],
	['where it is from', [{ id: 'search', root: 'google/embeddinggemma-2' }], 'search'],
])('knows the model by %s', async (_, data, name) => {
	const asked = serve(json({ data }));
	expect(await meaningModelAt('localhost:8001', 'secret')).toBe(name);
	expect(asked.mock.calls[0]![0]).toBe('http://localhost:8001/v1/models');
});

it('does not take another model for it: their rows say nothing of each other', async () => {
	serve(json({ data: [{ id: 'google/embeddinggemma-300m' }, { id: 'reader' }] }));
	await expect(meaningModelAt('localhost:8001')).rejects.toMatchObject({ problem: 'answer' });
});

it('asks for the row of a picture, and keeps it as those made in the browser are kept', async () => {
	const asked = serve(json({ data: [{ embedding: row(0.5, -0.25) }] }));
	const said = await rowFrom(server, new Blob(['x'], { type: 'image/png' }), signal);
	expect(said).toHaveLength(768);
	expect(said.slice(0, 3)).toEqual(Int8Array.of(127, -63, 0));
	const [url, init] = asked.mock.calls[0]!;
	expect(url).toBe('http://localhost:8001/v1/embeddings');
	expect(init?.headers).toMatchObject({ Authorization: 'Bearer secret' });
	expect(JSON.parse(init?.body as string)).toEqual({
		model: 'embeddinggemma-2',
		messages: [
			{
				role: 'user',
				content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,eA==' } }],
			},
		],
		add_special_tokens: true,
	});
});

it('asks for the row of words as the model was taught to be asked', async () => {
	const asked = serve(json({ data: [{ embedding: row(1) }] }));
	expect((await rowOfWords(server, ' ett skepp ', signal))[0]).toBe(127);
	expect(JSON.parse(asked.mock.calls[0]![1]?.body as string)).toEqual({
		model: 'embeddinggemma-2',
		input: ['task: search result | query: ett skepp'],
	});
});

it.each([
	['too few numbers', { data: [{ embedding: [1, 2] }] }],
	['numbers that are none', { data: [{ embedding: row(NaN) }] }],
	['something else', { choices: [] }],
])('takes no answer with %s', async (_, body) => {
	serve(json(body));
	await expect(rowFrom(server, new Blob(['x']), signal)).rejects.toMatchObject({
		problem: 'answer',
	});
});
