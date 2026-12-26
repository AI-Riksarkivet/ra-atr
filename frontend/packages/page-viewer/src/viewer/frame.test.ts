import { describe, expect, it } from 'vitest';
import {
	frameBetween,
	holdsPoint,
	movedBy,
	onPixels,
	pixelsOf,
	SHARES,
	withEdges,
} from './frame.ts';

const FRAME = { x: 0.2, y: 0.3, w: 0.5, h: 0.4 };
const near = (rect: unknown, x: number, y: number, w: number, h: number) => {
	const close = (value: number) => expect.closeTo(value, 6) as number;
	expect(rect).toEqual({ x: close(x), y: close(y), w: close(w), h: close(h) });
};

describe('the frame that is kept of a scan', () => {
	it('moves the edges that are asked for and leaves the others', () => {
		near(withEdges(FRAME, { left: 0.1 }, SHARES), 0.1, 0.3, 0.6, 0.4);
		near(withEdges(FRAME, { right: 0.9, bottom: 1 }, SHARES), 0.2, 0.3, 0.7, 0.7);
	});

	it('stops at the edge of the scan and before the edge across', () => {
		near(withEdges(FRAME, { left: -1, bottom: 2 }, SHARES), 0, 0.3, 0.7, 0.7);
		near(withEdges(FRAME, { left: 0.9 }, SHARES), 0.68, 0.3, 0.02, 0.4);
		near(withEdges(FRAME, { top: 0.9 }, SHARES), 0.2, 0.68, 0.5, 0.02);
		near(withEdges(FRAME, { right: 0.1 }, SHARES), 0.2, 0.3, 0.02, 0.4);
		near(withEdges(FRAME, { bottom: 0.1 }, SHARES), 0.2, 0.3, 0.5, 0.02);
	});

	it('moves whole, as far as the scan goes', () => {
		near(movedBy(FRAME, { x: 0.1, y: -0.1 }, SHARES), 0.3, 0.2, 0.5, 0.4);
		near(movedBy(FRAME, { x: 0.9, y: 0.9 }, SHARES), 0.5, 0.6, 0.5, 0.4);
	});

	it('is drawn between two points in any order, inside of the scan', () => {
		near(frameBetween({ x: 0.8, y: 0.2 }, { x: 0.4, y: 1.4 }, SHARES), 0.4, 0.2, 0.4, 0.8);
	});

	it('is none for a press that hardly moved', () => {
		expect(frameBetween({ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.9 }, SHARES)).toBeNull();
	});

	it('knows the points in it', () => {
		expect(holdsPoint(FRAME, { x: 0.3, y: 0.5 })).toBe(true);
		expect(holdsPoint(FRAME, { x: 0.1, y: 0.5 })).toBe(false);
	});
});

describe('a box on a page', () => {
	const page = pixelsOf({ width: 2400, height: 3000 });
	const box = { x: 100, y: 200, w: 300, h: 40 };

	it('goes to the edges of the page and no further', () => {
		expect(withEdges(box, { left: -50, right: 9000 }, page)).toEqual({
			x: 0,
			y: 200,
			w: 2400,
			h: 40,
		});
		expect(movedBy(box, { x: 5000, y: -5000 }, page)).toEqual({ x: 2100, y: 0, w: 300, h: 40 });
	});

	it('that is smaller than a frame can be made keeps the edges that are not moved', () => {
		const thin = { x: 2, y: 200, w: 4, h: 5 };
		expect(withEdges(thin, { top: 190 }, page)).toEqual({ x: 2, y: 190, w: 4, h: 15 });
		expect(withEdges(thin, { left: 5 }, page)).toMatchObject({ x: 0 });
	});

	it('moves by whole pixels, by at least one', () => {
		expect([page.step, pixelsOf({ width: 300, height: 200 }).step]).toEqual([2, 1]);
		expect(onPixels({ x: 10.4, y: 10.6, w: 20.2, h: 20.2 })).toEqual({
			x: 10,
			y: 11,
			w: 21,
			h: 20,
		});
	});
});
