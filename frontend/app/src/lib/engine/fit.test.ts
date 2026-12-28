// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aboutComputer, fitOf, thisComputer, verdictOn, type Computer } from './fit.ts';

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

const card = { least: 3, most: 5 };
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

describe('what matters most of a model here', () => {
	it('is on what it runs, or else what may keep it from that', () => {
		expect(verdictOn({ card, processor }, computer({}))).toBe('card');
		expect(verdictOn({ processor }, computer({}))).toBe('processor');
		expect(verdictOn({ card, processor }, computer({ graphics: INTEL }))).toBe('builtIn');
		expect(verdictOn({ processor }, computer({ memory: 8 }))).toBe('memory');
		expect(verdictOn({ card }, computer({ isPhone: true }))).toBe('phone');
		expect(verdictOn({ card }, computer({ graphics: 'noCard', memory: 8 }))).toBe('noCard');
	});
});

describe('what is told of the computer, whatever the model', () => {
	it.each([
		['its graphics card', {}, ['card']],
		['that this is a part of the processor', { graphics: INTEL }, ['builtIn']],
		['why there is none', { graphics: 'noWebGpu' as const }, ['noWebGpu']],
		[
			'that its memory is small as well',
			{ graphics: 'noCard' as const, memory: 8 },
			['noCard', 'memory'],
		],
		[
			'that it is a phone, which says more than its memory',
			{ isPhone: true, memory: 4 },
			['card', 'phone'],
		],
	])('is %s', (_, its, told) => {
		expect(aboutComputer(computer(its))).toEqual(told);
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
