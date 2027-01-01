import { expect, it } from 'vitest';
import { lensZoom, lookAt, seenOf, underLens } from './lens.ts';

const stage = { width: 400, height: 300, page: { width: 1000, height: 2000 }, pad: 0 };

it('shows the scan nearer, and no pixel of it larger than there is something to see', () => {
	expect(lensZoom(0.4)).toBe(1);
	expect(lensZoom(3)).toBe(4);
	expect(lensZoom(20)).toBe(20);
});

it('has in its middle what the pointer is on', () => {
	const part = underLens(
		{ x: 210, y: 120 },
		{ width: 200, height: 100 },
		{ zoom: 0.4, panX: 10, panY: 20 },
	);
	expect(part).toEqual({ x: 400, y: 200, w: 200, h: 100 });
});

it('tells which part of the page is in view, and nothing while all of it is', () => {
	const seen = seenOf({ zoom: 1, panX: -100, panY: -500 }, stage)!;
	expect([seen.x, seen.y]).toEqual([0.1, 0.25]);
	expect(seen.w).toBeCloseTo(0.4);
	expect(seen.h).toBeCloseTo(0.15);
	expect(seenOf({ zoom: 0.15, panX: 125, panY: 0 }, stage)).toBeNull();
});

it('looks at a place of the page, and not past its edge', () => {
	const now = { zoom: 1, panX: 0, panY: 0 };
	expect(lookAt({ x: 0.5, y: 0.5 }, now, stage)).toEqual({ zoom: 1, panX: -300, panY: -850 });
	const corner = lookAt({ x: 0, y: 0 }, now, stage);
	expect(corner.panX).toBeGreaterThanOrEqual(0);
	expect(corner.panY).toBeGreaterThanOrEqual(0);
});
