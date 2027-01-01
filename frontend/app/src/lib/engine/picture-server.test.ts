import { beforeEach, expect, it, vi } from 'vitest';

const fresh = async () => {
	vi.resetModules();
	return (await import('./picture-server.svelte.ts')).pictureServer;
};
const serve = (body: unknown, status = 200) =>
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(JSON.stringify(body), { status })),
	);

let always: Map<string, string>;
let thisVisit: Map<string, string>;
const storage = (kept: Map<string, string>) => ({
	getItem: (name: string) => kept.get(name) ?? null,
	setItem: (name: string, value: string) => kept.set(name, value),
	removeItem: (name: string) => kept.delete(name),
});
beforeEach(() => {
	[always, thisVisit] = [new Map(), new Map()];
	vi.stubGlobal('localStorage', storage(always));
	vi.stubGlobal('sessionStorage', storage(thisVisit));
	return () => vi.unstubAllGlobals();
});

it('is remembered on the next visit, and its key only until the window is closed', async () => {
	serve({ data: [{ id: 'embeddinggemma-2' }] });
	const first = await fresh();
	expect(first.server).toBeNull();
	expect(await first.connect('localhost:8001', 'secret')).toBeNull();
	const server = { address: 'localhost:8001', model: 'embeddinggemma-2' };
	expect((await fresh()).server).toEqual({ ...server, key: 'secret' });
	thisVisit.clear();
	expect((await fresh()).server).toEqual(server);
	expect([...always.values()].join()).not.toContain('secret');

	first.disconnect();
	expect((await fresh()).server).toBeNull();
});

it('is not connected where another model is, or a key is missing', async () => {
	const pictureServer = await fresh();
	serve({ data: [{ id: 'swemotron-htr' }] });
	expect(await pictureServer.connect('localhost:8000')).toBe('answer');
	serve({}, 401);
	expect(await pictureServer.connect('localhost:8001')).toBe('key');
	expect(pictureServer.server).toBeNull();
});
