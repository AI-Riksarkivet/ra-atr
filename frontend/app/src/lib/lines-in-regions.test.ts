import { expect, it } from 'vitest';
import { linesInRegions } from './lines-in-regions.ts';

const line = (x: number, y: number, w = 100, h = 10, confidence = 0.8) => ({
	x,
	y,
	w,
	h,
	confidence,
});
const region = (x: number, y: number, w: number, h: number) => {
	return { x, y, w, h, label: 'text_region', confidence: 0.9 };
};
/** Each region's place, and where its lines begin. */
const placed = (...given: Parameters<typeof linesInRegions>) =>
	linesInRegions(...given).map(({ x, y, w, h, lines }) => [
		[x, y, w, h],
		lines.map((one) => [one.x, one.y]),
	]);

it('puts each line into the region that most of it lies in, from the top down', () => {
	const regions = [region(0, 0, 100, 50), region(120, 0, 100, 50)];
	const lines = [line(0, 20), line(120, 0), line(0, 0), line(60, 35, 100)];
	expect(placed(lines, regions, 'text_region')).toEqual([
		[
			[0, 0, 100, 50],
			[
				[0, 0],
				[0, 20],
			],
		],
		[[120, 0, 100, 50], [[120, 0]]],
		[[60, 35, 100, 10], [[60, 35]]],
	]);
});

it('makes a region hold the lines that it cut short, and leaves out one without any', () => {
	const regions = [region(20, 0, 80, 30), region(300, 0, 80, 30)];
	expect(placed([line(0, 0), line(0, 22)], regions, 'text_region')).toEqual([
		[
			[0, 0, 100, 32],
			[
				[0, 0],
				[0, 22],
			],
		],
	]);
});

it('makes regions of what lies outside all of them: one of what stands together', () => {
	const column = [line(0, 0), line(0, 15), line(5, 30)];
	const beside = [line(150, 0, 60), line(150, 15, 60)];
	const below = [line(0, 100)];
	const found = linesInRegions([...column, ...beside, ...below], [], 'text_region');
	expect(found.map(({ x, y, w, h }) => [x, y, w, h])).toEqual([
		[0, 0, 105, 40],
		[150, 0, 60, 25],
		[0, 100, 100, 10],
	]);
	expect(found[0]).toMatchObject({ label: 'text_region', confidence: expect.closeTo(0.8) });
});

it('joins two groups when a line belongs to both', () => {
	const found = linesInRegions([line(0, 0), line(0, 40), line(0, 20)], [], 'text_region');
	expect(found).toHaveLength(1);
	expect(found[0].lines.map(({ y }) => y)).toEqual([0, 20, 40]);
});

it('finds nothing on an empty page', () => {
	expect(linesInRegions([], [region(0, 0, 10, 10)], 'text_region')).toEqual([]);
	expect(linesInRegions([line(0, 0, 0)], [], 'text_region')).toEqual([]);
});

it('reads the columns of a region one after the other, beneath a heading over both', () => {
	const heading = line(0, 0, 220);
	const columns = [line(0, 22), line(120, 20), line(0, 42), line(120, 40)];
	const [found] = linesInRegions([...columns, heading], [region(0, 0, 220, 60)], 'text_region');
	expect(found.lines.map(({ x, y }) => [x, y])).toEqual([
		[0, 0],
		[0, 22],
		[0, 42],
		[120, 20],
		[120, 40],
	]);
});
