import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadAndCacheModel, type DownloadProgress } from './model-cache';

/** A body that arrives in pieces of the given sizes, holding the bytes 0, 1, 2, ... (mod 251). */
function pieces(sizes: number[]): ReadableStream<Uint8Array> {
	let next = 0;
	const chunks = sizes.map((size) => Uint8Array.from({ length: size }, () => next++ % 251));
	return new ReadableStream({
		pull(controller) {
			const chunk = chunks.shift();
			if (chunk) controller.enqueue(chunk);
			else controller.close();
		},
	});
}

function expected(length: number): Uint8Array {
	return Uint8Array.from({ length }, (_, i) => i % 251);
}

describe('downloadAndCacheModel', () => {
	let stored: Map<string, Uint8Array>;
	/** What each put was given to store, as it was before the cache read it. */
	let bodies: unknown[];
	let failPut: boolean;

	beforeEach(() => {
		stored = new Map();
		bodies = [];
		failPut = false;
		vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
		vi.stubGlobal('caches', {
			open: async () => ({
				match: async (url: string) => {
					const bytes = stored.get(url);
					return bytes ? new Response(bytes as BufferSource) : undefined;
				},
				put: async (url: string, response: Response) => {
					if (failPut) throw new Error('quota');
					bodies.push(response.body);
					stored.set(url, new Uint8Array(await response.arrayBuffer()));
				},
			}),
		});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	function serve(sizes: number[], headers: Record<string, string>) {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(pieces(sizes), { headers })),
		);
	}

	it('returns the bytes in order, reports progress and stores them', async () => {
		serve([3, 700, 1, 296], { 'Content-Length': '1000' });
		const progress: DownloadProgress[] = [];
		const got = await downloadAndCacheModel('https://models/a', 'a', (p) => progress.push(p));
		expect(new Uint8Array(got)).toEqual(expected(1000));
		expect(got.byteLength).toBe(1000);
		expect(progress.map((p) => p.loaded)).toEqual([3, 703, 704, 1000]);
		expect(progress.at(-1)).toEqual({ model: 'a', loaded: 1000, total: 1000, percent: 100 });
		expect(stored.get('https://models/a')).toEqual(expected(1000));
	});

	it('reads a body whose length was not given', async () => {
		serve([10, 5000, 7], {});
		const got = await downloadAndCacheModel('https://models/b', 'b', () => {});
		expect(new Uint8Array(got)).toEqual(expected(5017));
		expect(got.byteLength).toBe(5017);
	});

	it('reads a body longer than the length given (a compressed transfer)', async () => {
		serve([400, 400, 400], { 'Content-Length': '300' });
		const progress: DownloadProgress[] = [];
		const got = await downloadAndCacheModel('https://models/c', 'c', (p) => progress.push(p));
		expect(new Uint8Array(got)).toEqual(expected(1200));
	});

	it('gives the bytes although they could not be stored', async () => {
		failPut = true;
		serve([64], { 'Content-Length': '64' });
		const got = await downloadAndCacheModel('https://models/d', 'd', () => {});
		expect(new Uint8Array(got)).toEqual(expected(64));
		expect(stored.size).toBe(0);
	});

	it('stores each of several files downloaded together', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(pieces([50, 50]), { headers: { 'Content-Length': '100' } })),
		);
		const got = await Promise.all(
			['e', 'f', 'g'].map((name) =>
				downloadAndCacheModel(`https://models/${name}`, name, () => {}),
			),
		);
		for (const buffer of got) expect(new Uint8Array(buffer)).toEqual(expected(100));
		expect([...stored.keys()].sort()).toEqual(['e', 'f', 'g'].map((n) => `https://models/${n}`));
		for (const bytes of stored.values()) expect(bytes).toEqual(expected(100));
	});

	it('hands the cache the download as a stream, not as finished bytes', async () => {
		serve([300, 300], { 'Content-Length': '600' });
		await downloadAndCacheModel('https://models/s', 's', () => {});
		expect(bodies).toHaveLength(1);
		expect(bodies[0]).toBeInstanceOf(ReadableStream);
		expect(stored.get('https://models/s')).toEqual(expected(600));
	});

	it('does not store a response without a body as the file', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(null, { status: 200 })),
		);
		await expect(downloadAndCacheModel('https://models/n', 'n', () => {})).rejects.toThrow(
			'empty response',
		);
		expect(stored.size).toBe(0);
	});

	it('takes a stored file from the cache without downloading', async () => {
		stored.set('https://models/h', expected(20));
		const fetched = vi.fn();
		vi.stubGlobal('fetch', fetched);
		const progress: DownloadProgress[] = [];
		const got = await downloadAndCacheModel('https://models/h', 'h', (p) => progress.push(p));
		expect(new Uint8Array(got)).toEqual(expected(20));
		expect(fetched).not.toHaveBeenCalled();
		expect(progress).toEqual([{ model: 'h', loaded: 20, total: 20, percent: 100 }]);
	});
});
