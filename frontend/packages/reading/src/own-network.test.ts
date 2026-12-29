import { afterEach, describe, expect, it, vi } from 'vitest';
import { askLeave, asksFirst, barTo, besides } from './own-network.ts';

afterEach(() => vi.unstubAllGlobals());

/** A page from this address, in a browser that has this to say of the leave to reach the person's own network. */
function open(page: string, says: Record<string, PermissionState> = {}, framed = false): void {
	const top = {};
	vi.stubGlobal('location', new URL(page));
	vi.stubGlobal('isSecureContext', page.startsWith('https:'));
	vi.stubGlobal('self', framed ? {} : top);
	vi.stubGlobal('parent', top);
	vi.stubGlobal('navigator', {
		permissions: {
			query: async ({ name }: { name: string }) => {
				if (!(name in says)) throw new TypeError(`${name} is not a permission`);
				return { state: says[name] };
			},
		},
	});
}

const ASKED: Record<string, PermissionState> = {
	'local-network': 'prompt',
	'loopback-network': 'prompt',
};
const DENIED: Record<string, PermissionState> = {
	'local-network': 'denied',
	'loopback-network': 'denied',
};

const OWN = [
	'http://localhost:8000',
	'http://127.0.0.1:8000',
	'http://[::1]:8000',
	'http://192.168.1.20:8000',
	'http://172.20.0.4:8000',
	'http://gpu.local:8000',
	'https://10.0.0.7',
];

describe('barTo', () => {
	it.each(['http://localhost:8000', 'https://10.0.0.7'])(
		'says that the page around the app keeps it from %s',
		async (server) => {
			open('https://app.example/', DENIED, true);
			expect(await barTo(server)).toBe('framed');
		},
	);

	it('says that the browser was told no', async () => {
		open('https://app.example/', DENIED);
		expect(await barTo('http://localhost:8000')).toBe('barred');
	});

	it('blames nothing on the browser that would ask, or was told yes', async () => {
		open(
			'https://app.example/',
			{ 'local-network': 'granted', 'loopback-network': 'prompt' },
			true,
		);
		expect(await barTo('http://192.168.1.20:8000')).toBeNull();
		expect(await barTo('http://localhost:8000')).toBeNull();
	});

	it('does not take a server on the internet for one that needs a leave', async () => {
		open('https://app.example/', DENIED, true);
		expect(await barTo('https://gpu.example')).toBeNull();
		expect(await barTo('https://172.40.0.4')).toBeNull();
	});

	it('knows the leave by its older name too', async () => {
		open('https://app.example/', { 'local-network-access': 'denied' });
		expect(await barTo('http://localhost:8000')).toBe('barred');
	});

	it('knows that a browser without such a leave keeps a secure page from open servers but its own computer', async () => {
		open('https://app.example/');
		expect(await barTo('http://gpu.example:8000')).toBe('insecure');
		expect(await barTo('http://192.168.1.20:8000')).toBe('insecure');
		expect(await barTo('http://localhost:8000')).toBeNull();
		open('http://app.example/');
		expect(await barTo('http://gpu.example:8000')).toBeNull();
	});

	it('says nothing of a page that came over http, which may reach its own network without a leave', async () => {
		open('http://10.0.0.5:5173/', DENIED);
		expect(await barTo('http://10.0.0.7:8000')).toBeNull();
	});
});

describe('asksFirst', () => {
	it('is so for the first request to a server of one’s own', async () => {
		open('https://app.example/', ASKED);
		for (const server of OWN) expect(await asksFirst(server)).toBe(true);
		expect(await asksFirst('http://gpu:8000')).toBe(true);
		expect(await asksFirst('https://gpu.example')).toBe(false);
	});

	it('is not so once there is an answer, or on the computer that runs the app', async () => {
		open('https://app.example/', DENIED);
		expect(await asksFirst('http://localhost:8000')).toBe(false);
		open('http://localhost:5173/', ASKED);
		expect(await asksFirst('http://localhost:8000')).toBe(false);
		open('https://app.example/');
		expect(await asksFirst('http://localhost:8000')).toBe(false);
	});
});

describe('askLeave', () => {
	const address = 'http://localhost:8000';

	it('puts the question with a request that a server may leave unanswered', async () => {
		open('https://app.example/', ASKED);
		const asked = vi.fn(async (_: string, _init: RequestInit) => new Response());
		vi.stubGlobal('fetch', asked);
		expect(await askLeave(address)).toBeNull();
		expect(asked).toHaveBeenCalledOnce();
		expect(asked.mock.calls[0]).toMatchObject([address, { mode: 'no-cors' }]);
	});

	it.each([
		// The server has hung up while the person was thinking.
		['granted', null],
		['denied', 'barred'],
		// The question was put away, or none was needed and no server is there.
		['prompt', 'unreachable'],
	] as const)('goes by what the person said: %s', async (state, problem) => {
		open('https://app.example/', { 'loopback-network': state });
		vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')));
		expect(await askLeave(address)).toBe(problem);
	});
});

describe('besides', () => {
	const known = () =>
		vi.stubGlobal(
			'Request',
			class {
				get targetAddressSpace() {
					return '';
				}
			},
		);

	it('tells the browser that a name is one of the person’s own network', () => {
		open('https://app.example/');
		expect(besides('http://gpu:8000')).toEqual({});
		known();
		expect(besides('http://gpu:8000')).toEqual({ targetAddressSpace: 'local' });
		expect(besides('/gpu/health')).toEqual({});
		// It sees these for itself, and the last needs nothing.
		for (const server of [...OWN, 'https://gpu.example']) expect(besides(server)).toEqual({});
		open('http://localhost:5173/');
		expect(besides('http://gpu:8000')).toEqual({});
	});
});
