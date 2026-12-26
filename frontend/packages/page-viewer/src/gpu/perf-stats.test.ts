import { describe, expect, it } from 'vitest';
import {
	distribution,
	frameRate,
	refreshes,
	Ring,
	smallestStep,
	tally,
	WINDOW,
} from './perf-stats.ts';

describe('distribution', () => {
	it('is null for an empty window, so an idle canvas shows no numbers', () => {
		expect(distribution([])).toBeNull();
	});

	it('gives nearest-rank percentiles: each is a sample that was really taken', () => {
		const samples = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100 ms
		expect(distribution(samples)).toEqual({
			count: 100,
			median: 50,
			p95: 95,
			p99: 99,
			max: 100,
			over16: 84, // 17..100
			over33: 67, // 34..100
		});
	});

	it('reads one sample as every percentile', () => {
		expect(distribution([7])).toMatchObject({ count: 1, median: 7, p95: 7, p99: 7, max: 7 });
	});

	it('orders the samples itself and leaves out what is not a duration', () => {
		const d = distribution([40, 2, Number.NaN, 10, -1, Number.POSITIVE_INFINITY]);
		expect(d).toMatchObject({ count: 3, median: 10, max: 40, over16: 1, over33: 1 });
	});
});

describe('Ring', () => {
	it('keeps only the last WINDOW values, oldest first', () => {
		const ring = new Ring();
		for (let i = 0; i < WINDOW + 10; i += 1) ring.push(i);
		const held = ring.toArray();
		expect(ring.size).toBe(WINDOW);
		expect(held[0]).toBe(10);
		expect(held.at(-1)).toBe(WINDOW + 9);
	});

	it('holds what was pushed before it fills, and nothing after a clear', () => {
		const ring = new Ring(4);
		ring.push(1);
		ring.push(2);
		expect(ring.toArray()).toEqual([1, 2]);
		ring.clear();
		expect(ring.toArray()).toEqual([]);
	});
});

describe('frameRate', () => {
	it('is the rate frames began at while they were being produced', () => {
		const starts = Array.from({ length: 31 }, (_, i) => 1000 + i * 20); // 50 a second for 600 ms
		expect(frameRate(starts, 1610)).toBeCloseTo(50);
	});

	it('is null once the canvas is idle, not zero', () => {
		expect(frameRate([0, 16, 32], 2000)).toBeNull();
	});

	it('is null for a single frame, which gives no interval', () => {
		expect(frameRate([], 0)).toBeNull();
		expect(frameRate([100], 100)).toBeNull();
	});

	it('counts only the frames of the latest burst', () => {
		// A burst long ago, then three frames 10 ms apart.
		expect(frameRate([0, 10, 20, 5000, 5010, 5020], 5030)).toBeCloseTo(100);
	});
});

describe('tally', () => {
	it('sums and spreads the counts of a window, and is null with none', () => {
		expect(tally([])).toBeNull();
		expect(tally([0, 2, 2, 8])).toEqual({ count: 4, total: 12, median: 2, p95: 8, max: 8 });
	});
});

describe('smallestStep', () => {
	it('is the smallest gap between two different readings, and null with fewer than two', () => {
		expect(smallestStep([0.2, 0.2])).toBeNull();
		expect(smallestStep([0.5, 0.2, 0.2, 0.26])).toBeCloseTo(0.06);
	});
});

describe('refreshes', () => {
	it('reads the usual interval as the refresh, and counts the intervals that skipped one', () => {
		expect(refreshes([])).toBeNull();
		expect(refreshes([16.7, 16.6, 16.7, 33.4, 16.7, 50])).toEqual({ refreshMs: 16.7, missed: 2 });
	});
});
