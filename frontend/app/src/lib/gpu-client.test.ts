import { beforeEach, describe, expect, it, vi } from 'vitest';
import { failureOf, type Failure } from './engine/failure.ts';
import { findGpuServer, gpuDetectLines, gpuTranscribe, useGpuServer } from './gpu-client.ts';

vi.mock('./library/pictures.ts', () => ({ upright: async (picture: Blob) => picture }));

/** What a server was asked: each picture that it was sent gets the next name, and it knows the last one only. */
let asked: string[];
let known: string;
/** It takes no pictures now. */
let isFull: boolean;
/** The lines that it finds in a region. */
let found: object[];

beforeEach(() => {
	asked = [];
	known = '';
	isFull = false;
	found = [];
	let sent = 0;
	const answer = async (url: string, { body }: { body: FormData }) => {
		const path = new URL(url).pathname;
		if (path === '/upload-image') {
			if (isFull) return new Response(null, { status: 507 });
			known = `picture-${++sent}`;
			asked.push(`${path} ${(body.get('image') as Blob).size}`);
			return Response.json({ image_id: known });
		}
		const name = body.get('image_id') as string;
		asked.push(`${path} ${name} ${body.get('y') as string}`);
		if (name !== known) return new Response(null, { status: 500 });
		return Response.json({ lines: found, text: 'text', confidence: 1 });
	};
	vi.stubGlobal('fetch', vi.fn(answer));
	useGpuServer('http://gpu.example/');
	return () => vi.unstubAllGlobals();
});

const line = (y: number) => ({ x: 0, y, w: 100, h: 10 });

it('sends a picture once, whatever is asked about it, and another one of the same page anew', async () => {
	const scan = new Blob(['the scan']);
	await gpuDetectLines(scan, line(0));
	await Promise.all([gpuTranscribe(scan, line(1)), gpuTranscribe(scan, line(2))]);
	expect(asked).toEqual([
		'/upload-image 8',
		'/detect-lines picture-1 0',
		'/transcribe picture-1 1',
		'/transcribe picture-1 2',
	]);
	asked = [];
	// The page was cut out of its scan meanwhile.
	await gpuTranscribe(new Blob(['half']), line(3));
	expect(asked).toEqual(['/upload-image 4', '/transcribe picture-2 3']);
});

it('gives the lines of a region from the top, in whatever order they come', async () => {
	found = [line(50), { ...line(5), x: 300 }, line(5)];
	const { lines } = await gpuDetectLines(new Blob(['the scan']), line(0));
	expect(lines.map(({ x, y }) => [x, y])).toEqual([
		[0, 5],
		[300, 5],
		[0, 50],
	]);
});

it('sends it again, once, to a server that has let go of it', async () => {
	const scan = new Blob(['the scan']);
	await gpuTranscribe(scan, line(0));
	[asked, known] = [[], ''];
	const read = await Promise.all([1, 2, 3].map((y) => gpuTranscribe(scan, line(y))));
	expect(read.map(({ text }) => text)).toEqual(['text', 'text', 'text']);
	expect(asked.filter((what) => what.startsWith('/upload'))).toHaveLength(1);
});

it('sends it again after it could not be sent, and to another server', async () => {
	const scan = new Blob(['the scan']);
	isFull = true;
	await expect(gpuTranscribe(scan, line(0))).rejects.toThrow('507');
	isFull = false;
	await gpuTranscribe(scan, line(0));
	useGpuServer('http://other.example');
	await gpuTranscribe(scan, line(0));
	expect(asked.filter((what) => what.startsWith('/upload'))).toHaveLength(2);
});

it.each([
	[502, 'busy'],
	[503, 'busy'],
	[504, 'busy'],
	[500, undefined],
])('says of a %s whether it is about the server: %s', async (status, trouble) => {
	vi.stubGlobal('fetch', async () => new Response(null, { status }));
	const why = await gpuTranscribe(new Blob(['the scan']), line(0)).catch(failureOf);
	expect(why).toMatchObject({ detail: expect.stringContaining(`${status}`) });
	expect((why as Failure).trouble).toBe(trouble);
});

describe('a server that says nothing', () => {
	const seconds = (n: number) => vi.advanceTimersByTimeAsync(1000 * n);
	/** What it was asked, and the answers that it still owes. */
	let asked: string[];
	let owed: ((answer: object) => void)[];
	beforeEach(() => {
		vi.useFakeTimers();
		[asked, owed] = [[], []];
		const silent = (url: string, { signal, cache }: RequestInit) =>
			new Promise<Response>((resolve, reject) => {
				asked.push([new URL(url).pathname, cache].filter(Boolean).join(' '));
				owed.push((answer) => resolve(Response.json(answer)));
				// As a browser says it that does not pass on why an ask was ended.
				signal!.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
			});
		vi.stubGlobal('fetch', silent);
		useGpuServer('http://silent.example');
		return () => void vi.useRealTimers();
	});

	it('is given up after a quarter of an hour, and asked nothing more', async () => {
		const lines = [1, 2].map((y) => gpuTranscribe(new Blob(['a scan']), line(y)).catch(failureOf));
		await seconds(15 * 60);
		expect(await Promise.all(lines)).toEqual([
			expect.objectContaining({ trouble: 'unreachable' }),
			expect.objectContaining({ trouble: 'unreachable' }),
		]);
		await seconds(5 * 60);
		expect(asked).toEqual(['/upload-image', '/upload-image', '/health no-store']);
	});

	it('is there as long as it answers something', async () => {
		const [one, other] = [1, 2].map(() => gpuTranscribe(new Blob(['a scan']), line(1)));
		await seconds(50);
		owed[0]!({ image_id: 'one' });
		await seconds(50);
		owed[2]!({ text: 'read' });
		await expect(one).resolves.toEqual({ text: 'read' });
		expect(asked).toEqual(['/upload-image', '/upload-image', '/transcribe']);
		await seconds(50);
		owed[1]!({ image_id: 'other' });
		await seconds(5);
		owed[3]!({ text: 'read too' });
		await expect(other).resolves.toEqual({ text: 'read too' });
		// All is answered.
		await seconds(5 * 60);
		expect(asked).toHaveLength(4);
	});
});

describe('findGpuServer', () => {
	const find = (health: unknown) => {
		vi.stubGlobal('fetch', async (url: string) =>
			url.endsWith('/health')
				? new Response(typeof health === 'string' ? health : JSON.stringify(health))
				: new Response(null, { status: 404 }),
		);
		return findGpuServer('http://localhost:8080');
	};

	it('knows this project’s server by the card that it names', async () => {
		expect(await find({ status: 'ok', gpu: { name: 'A card', runtime: 'cuda' } })).toBe('A card');
		expect(await find({ gpu: {} })).toBe('');
	});

	it.each([[{ status: 'ok' }], [{ gpu: true }], [{ gpu: null }], [null], ['']])(
		'takes no other server for one: %j',
		async (health) => {
			expect(await find(health)).toBeNull();
		},
	);
});
