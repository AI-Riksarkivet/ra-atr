import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A fresh copy of the module: whether the backend is there is remembered in it. */
async function probeWith(answer: () => Promise<Response>): Promise<boolean> {
	vi.resetModules();
	vi.stubGlobal('fetch', vi.fn(answer));
	const { probeBackend } = await import('./api');
	return probeBackend();
}

describe('probeBackend', () => {
	beforeEach(() => vi.stubEnv('VITE_DISABLE_BACKEND', ''));
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	});

	it('finds the backend by its own answer', async () => {
		expect(await probeWith(async () => Response.json({ status: 'ok' }))).toBe(true);
	});

	it('does not take the page, served for every path, for the backend', async () => {
		const page = () =>
			new Response('<!doctype html><html><body>ra-atr</body></html>', {
				status: 200,
				headers: { 'Content-Type': 'text/html' },
			});
		expect(await probeWith(async () => page())).toBe(false);
	});

	it('does not take another JSON answer for the backend', async () => {
		expect(await probeWith(async () => Response.json({ hello: 'world' }))).toBe(false);
		expect(await probeWith(async () => Response.json(null))).toBe(false);
	});

	it('finds no backend when the request fails or is refused', async () => {
		expect(await probeWith(async () => Promise.reject(new TypeError('Failed to fetch')))).toBe(
			false,
		);
		expect(await probeWith(async () => new Response('nope', { status: 404 }))).toBe(false);
	});

	it('does not ask when the build has the backend switched off', async () => {
		vi.stubEnv('VITE_DISABLE_BACKEND', 'true');
		const asked = vi.fn(async () => Response.json({ status: 'ok' }));
		vi.resetModules();
		vi.stubGlobal('fetch', asked);
		const { probeBackend } = await import('./api');
		expect(await probeBackend()).toBe(false);
		expect(asked).not.toHaveBeenCalled();
	});
});

describe('searchCatalog', () => {
	const searchWith = async (answer: Response) => {
		vi.stubGlobal('sessionStorage', { getItem: () => null });
		vi.stubGlobal('fetch', async () => answer);
		const { searchCatalog } = await import('./api');
		return searchCatalog({ q: 'kvarn' });
	};
	afterEach(() => vi.unstubAllGlobals());

	it('does not say that there is nothing when the catalogue has a fault', async () => {
		await expect(searchWith(new Response('', { status: 503 }))).rejects.toThrow('searched');
	});

	it('gives what the catalogue found', async () => {
		const nothing = { results: [], total: 0 };
		await expect(searchWith(Response.json(nothing))).resolves.toEqual(nothing);
	});
});
