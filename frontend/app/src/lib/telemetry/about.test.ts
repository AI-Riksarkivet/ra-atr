import { afterEach, describe, expect, it, vi } from 'vitest';

const version = vi.hoisted(() => ({ VERSION: '1.2.3', COMMIT: 'c09a978' }));
vi.mock('#lib/version.ts', () => version);
const { aboutHere, givenIn } = await import('./about.ts');

const settled = async (about: Record<string, unknown>) =>
	Object.fromEntries(
		await Promise.all(Object.entries(about).map(async ([name, value]) => [name, await value])),
	);

afterEach(() => vi.unstubAllGlobals());

describe('where the app runs', () => {
	const gpu = (info: object | null) => ({
		requestAdapter: async () => info && { info },
	});

	it('is its version, the browser and the kind of graphics card, and nothing that tells who it is', async () => {
		vi.stubGlobal('navigator', {
			userAgent: 'Firefox/153.0',
			language: 'sv-SE',
			gpu: gpu({ vendor: 'nvidia', architecture: 'blackwell', description: 'NVIDIA of Anna' }),
		});
		expect(await settled(aboutHere(''))).toEqual({
			'service.name': 'ra-atr',
			'service.version': '1.2.3',
			'vcs.ref.head.revision': 'c09a978',
			'user_agent.original': 'Firefox/153.0',
			'ra_atr.runs_in': 'browser',
			'ra_atr.gpu.vendor': 'nvidia',
			'ra_atr.gpu.architecture': 'blackwell',
		});
	});

	it.each([
		['a browser without WebGPU', undefined],
		['a computer without a card for it', gpu(null)],
		['a browser that does not name it', gpu({ vendor: '', architecture: '' })],
	])('says so of %s', async (_, card) => {
		vi.stubGlobal('navigator', { userAgent: 'x', gpu: card });
		expect(await settled(aboutHere(''))).toMatchObject({
			'ra_atr.gpu.vendor': 'none',
			'ra_atr.gpu.architecture': undefined,
		});
	});

	it('says when it is the desktop app', () => {
		vi.stubGlobal('navigator', { userAgent: 'x' });
		vi.stubGlobal('isTauri', true);
		expect(aboutHere('')['ra_atr.runs_in']).toBe('desktop app');
	});

	it('leaves out a commit that nobody knows', () => {
		vi.stubGlobal('navigator', { userAgent: 'x' });
		version.COMMIT = '';
		expect(aboutHere('')).not.toHaveProperty(['vcs.ref.head.revision']);
	});

	it('is also what whoever runs it has to say, whose word counts more', async () => {
		vi.stubGlobal('navigator', { userAgent: 'x' });
		expect(
			await settled(aboutHere('deployment.environment.name=production,service.name=htr')),
		).toMatchObject({
			'deployment.environment.name': 'production',
			'service.name': 'htr',
			'ra_atr.runs_in': 'browser',
		});
	});
});

describe('what is given as OpenTelemetry has it', () => {
	it.each([
		['', {}],
		['a=1', { a: '1' }],
		[' a = 1 , b=x=y', { a: '1', b: 'x=y' }],
		['team=reading%20room%2C%20north', { team: 'reading room, north' }],
		// What is not written as it should be is left out, and the rest is kept.
		['a,b=2,=3,c=%E0%A4%A', { b: '2' }],
	])('%j', (text, known) => {
		expect(givenIn(text)).toEqual(known);
	});
});
