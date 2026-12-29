import { describe, expect, it } from 'vitest';
import { inTurn, stripFor } from './crops.ts';

const page = { width: 2000, height: 3000 };

describe('what of a page is shown for a word', () => {
	it('has the word in its middle, in the shape of the strip', () => {
		const strip = stripFor({ x: 900, y: 1000, w: 100, h: 50 }, page);
		expect(strip.w / strip.h).toBeCloseTo(8);
		expect(strip.x + strip.w / 2).toBeCloseTo(950);
		expect(strip.y + strip.h / 2).toBeCloseTo(1025);
	});

	it('has all of a long word', () => {
		const strip = stripFor({ x: 400, y: 1000, w: 1200, h: 50 }, page);
		expect(strip.x).toBeLessThan(400);
		expect(strip.x + strip.w).toBeGreaterThan(1600);
	});

	it('stays on the page at its edges', () => {
		expect(stripFor({ x: 0, y: 0, w: 100, h: 50 }, page)).toMatchObject({ x: 0, y: 0 });
		const last = stripFor({ x: 1950, y: 2980, w: 50, h: 20 }, page);
		expect(last.x + last.w).toBeCloseTo(2000);
		expect(last.y + last.h).toBeCloseTo(3000);
	});

	it('is no larger than the page', () => {
		const strip = stripFor({ x: 0, y: 0, w: 100, h: 90 }, { width: 100, height: 90 });
		expect(strip).toEqual({ x: 0, y: 38.75, w: 100, h: 12.5 });
	});
});

describe('one page after the other', () => {
	it('goes on after one that failed', async () => {
		const done: string[] = [];
		const first = inTurn(async () => {
			await Promise.resolve();
			done.push('first');
			throw new Error('away');
		});
		const second = inTurn(async () => done.push('second'));
		await expect(first).rejects.toThrow('away');
		await second;
		expect(done).toEqual(['first', 'second']);
	});
});
