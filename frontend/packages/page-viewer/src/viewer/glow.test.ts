import { describe, expect, it } from 'vitest';
import { Glow } from './glow.ts';

const PAGE = { width: 1024, height: 2048 };
const look = (...spots: [x: number, y: number, share: number][]) => ({
	spot: [64, 16] as [number, number],
	at: Float32Array.from(spots.flat()),
});

/** The glow at a point of the page, 0 to 255. */
const at = (glow: Glow, x: number, y: number): number =>
	glow.texels[Math.floor(y / 4) * glow.columns + Math.floor(x / 4)]!;

const glowOf = (...looks: ReturnType<typeof look>[]): Glow => {
	const glow = new Glow(PAGE);
	glow.show(looks);
	return glow;
};

describe('Glow', () => {
	it('has the proportions of the page', () => {
		const { columns, rows, texels } = new Glow(PAGE);
		expect([columns, rows, texels.length]).toEqual([256, 512, 256 * 512]);
	});

	it('is strongest where the model looked most, and weaker as it looked less', () => {
		const glow = glowOf(look([300, 400, 0.5], [800, 1600, 0.1]));
		expect(at(glow, 300, 400)).toBeGreaterThan(245);
		expect(at(glow, 800, 1600)).toBeGreaterThan(45);
		expect(at(glow, 800, 1600)).toBeLessThan(55);
		expect(at(glow, 600, 1000)).toBe(0);
	});

	it('fades out round a spot, sooner down the page than across it', () => {
		const glow = glowOf(look([300, 400, 0.5]));
		expect(at(glow, 332, 400)).toBeLessThan(at(glow, 300, 400));
		expect(at(glow, 332, 400)).toBeGreaterThan(at(glow, 300, 432));
		expect(at(glow, 300, 432)).toBe(0);
	});

	it('makes one stroke of spots side by side', () => {
		const glow = glowOf(look([300, 400, 0.5], [364, 400, 0.5], [428, 400, 0.5]));
		const along = Array.from({ length: 32 }, (_, i) => at(glow, 300 + 4 * i, 400));
		expect(Math.min(...along) / Math.max(...along)).toBeGreaterThan(0.75);
	});

	it('gives each word its full strength, whatever the others have', () => {
		const glow = glowOf(look([300, 400, 0.6]), look([300, 1600, 0.06]));
		expect(at(glow, 300, 1600)).toBe(at(glow, 300, 400));
	});

	it('takes the stronger where two words meet, and forgets the words before', () => {
		const glow = glowOf(look([300, 400, 0.5]), look([300, 400, 0.05], [800, 1600, 0.5]));
		expect(at(glow, 300, 400)).toBeGreaterThan(245);
		const { version } = glow;
		glow.show([look([800, 1600, 0.5])]);
		expect(at(glow, 300, 400)).toBe(0);
		expect(glow.version).toBeGreaterThan(version);
	});

	it('goes on from word to word, and fades', () => {
		const glow = glowOf(look([300, 400, 0.5]));
		glow.fade(0.5);
		glow.add(look([800, 1600, 0.5]));
		expect(at(glow, 300, 400)).toBeGreaterThan(120);
		expect(at(glow, 300, 400)).toBeLessThan(130);
		expect(at(glow, 800, 1600)).toBeGreaterThan(245);
	});

	it('is cut at the edge of the page', () => {
		const glow = glowOf(look([0, 0, 0.5], [1024, 2048, 0.5]));
		expect(at(glow, 0, 0)).toBeGreaterThan(200);
		expect(at(glow, 1023, 2047)).toBeGreaterThan(200);
	});

	it('shows nothing where nothing is known', () => {
		expect(glowOf(look()).texels.some((height) => height > 0)).toBe(false);
	});
});
