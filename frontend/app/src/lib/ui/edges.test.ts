import { expect, it } from 'vitest';
import { litEdges } from './edges.ts';

const BOX = { left: 100, top: 100, right: 900, bottom: 700 };

it('lights the edge that the pointer is near, brightest where it is nearest', () => {
	const [top, ...others] = litEdges(BOX, 500, 120);
	expect(others).toEqual([]);
	expect(top).toMatchObject({ x: 310, y: 100, long: 380, isUpright: false });
	expect(top.bright).toBeCloseTo(1 - 20 / 190);
});

it('lights two edges at a corner, and neither goes round it', () => {
	const edges = litEdges(BOX, 110, 110);
	expect(edges.map(({ isUpright, x, y }) => [isUpright, x, y])).toEqual([
		[false, 108, 100],
		[true, 100, 108],
	]);
});

it('lights nothing where the pointer is far from every edge', () => {
	expect(litEdges(BOX, 500, 400)).toEqual([]);
	expect(litEdges(BOX, 500, 950)).toEqual([]);
});
