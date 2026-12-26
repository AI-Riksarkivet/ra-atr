// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BROWSER_ENGINES, type BrowserEngine } from './engines.ts';
import { byFit, fitOf, thisComputer, type Computer } from './fit.ts';

const { graphics } = vi.hoisted(() => ({
	graphics: vi.fn(async (): Promise<unknown> => 'noCard'),
}));
vi.mock('#lib/webgpu.ts', () => ({ graphics }));

afterEach(() => vi.unstubAllGlobals());

const NVIDIA = { maker: 'NVIDIA', isBuiltIn: false };
const INTEL = { maker: 'Intel', isBuiltIn: true };
const computer = (its: Partial<Computer>): Computer => ({
	graphics: NVIDIA,
	memory: 32,
	isPhone: false,
	...its,
});

const card = { loaded: 3, most: 6 };
const processor = { memory: 5, minutes: 2 };

describe('a model runs', () => {
	it('on the graphics card, if it can use one', () => {
		expect(fitOf({ card }, computer({}))).toEqual({ on: 'card' });
		expect(fitOf({ card, processor }, computer({}))).toEqual({ on: 'card' });
		expect(fitOf({ processor }, computer({}))).toEqual({ on: 'processor' });
		expect(fitOf({ card, processor }, computer({ graphics: INTEL }))).toEqual({ on: 'builtIn' });
	});

	it('on the processor where there is no card, if it can', () => {
		const without = computer({ graphics: 'noWebGpu' });
		expect(fitOf({ card, processor }, without)).toEqual({ on: 'processor' });
		expect(fitOf({ processor }, without)).toEqual({ on: 'processor' });
		expect(fitOf({ card }, without)).toEqual({ on: null, why: 'noWebGpu' });
	});

	it('perhaps not, where there is little memory for it', () => {
		const fitWith = (memory: number | null) => fitOf({ card }, computer({ memory }));
		expect(fitWith(4)).toEqual({ on: 'card', why: 'memory' });
		expect(fitWith(8)).toEqual({ on: 'card', why: 'memory' });
		expect(fitWith(16)).toEqual({ on: 'card' });
		// Not every browser says how much there is.
		expect(fitWith(null)).toEqual({ on: 'card' });
		expect(fitOf({ processor }, computer({ isPhone: true, memory: null }))).toEqual({
			on: 'processor',
			why: 'phone',
		});
	});

	it('nowhere, whatever else there is to say of the computer', () => {
		const phone = computer({ graphics: 'insecure', isPhone: true, memory: 4 });
		expect(fitOf({ card }, phone)).toEqual({ on: null, why: 'insecure' });
	});
});

describe('the models are told apart', () => {
	const names = (its: Partial<Computer>) =>
		byFit(BROWSER_ENGINES, computer(its)).map(({ verdict, models }) => [
			verdict,
			models.map(({ id }) => id),
		]);
	const those = (that: (engine: BrowserEngine) => boolean) =>
		BROWSER_ENGINES.filter(that).map(({ id }) => id);
	const onCard = those(({ card }) => !!card);
	const onProcessor = those(({ processor }) => !!processor);
	const onlyOnCard = those(({ processor }) => !processor);
	const onlyOnProcessor = those(({ card }) => !card);

	it('those that run best first', () => {
		expect(names({})).toEqual([
			['card', onCard],
			['processor', onlyOnProcessor],
		]);
		expect(names({ graphics: INTEL })).toEqual([
			['builtIn', onCard],
			['processor', onlyOnProcessor],
		]);
	});

	it('and those that do not run last', () => {
		expect(names({ graphics: 'noCard' })).toEqual([
			['processor', onProcessor],
			['noCard', onlyOnCard],
		]);
		expect(names({ graphics: 'noWebGpu', memory: 8 })).toEqual([
			['memory', onProcessor],
			['noWebGpu', onlyOnCard],
		]);
	});

	it('but not where the same holds for all', () => {
		expect(names({ isPhone: true })).toEqual([['phone', BROWSER_ENGINES.map(({ id }) => id)]]);
	});
});

describe('this computer', () => {
	const as = (its: object) => {
		vi.stubGlobal('navigator', { userAgent: 'X11; Linux', maxTouchPoints: 0, ...its });
		return thisComputer();
	};

	it('is as the browser tells', async () => {
		graphics.mockResolvedValueOnce(NVIDIA);
		expect(await as({ deviceMemory: 16 })).toEqual({
			graphics: NVIDIA,
			memory: 16,
			isPhone: false,
		});
		expect(await as({})).toEqual({ graphics: 'noCard', memory: null, isPhone: false });
	});

	it('is a phone that is sparing with its memory, or a tablet that says it is a Mac', async () => {
		const isPhone = async (its: object) => (await as(its)).isPhone;
		expect(await isPhone({ userAgent: 'iPhone; CPU iPhone OS 26_1' })).toBe(true);
		expect(await isPhone({ userAgent: 'iPad; CPU OS 16_0' })).toBe(true);
		expect(await isPhone({ userAgent: 'Macintosh; Intel Mac OS X', maxTouchPoints: 5 })).toBe(true);
		expect(await isPhone({ userAgent: 'Macintosh; Intel Mac OS X' })).toBe(false);
		expect(await isPhone({ userAgent: 'Windows NT 10.0', maxTouchPoints: 10 })).toBe(false);
	});
});
