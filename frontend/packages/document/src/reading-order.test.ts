import { expect, it } from 'vitest';
import type { Rect } from './page.ts';
import { readingOrder } from './reading-order.ts';

/** The names of `regions` in the order they are read. */
const read = (regions: Record<string, [x: number, y: number, w: number, h: number]>) => {
	const names = Object.keys(regions);
	const rects = Object.values(regions).map(([x, y, w, h]): Rect => ({ x, y, w, h }));
	return readingOrder(rects).map((i) => names[i]);
};

it('reads the left page of an opening before the right one', () => {
	const regions = {
		rightTop: [1100, 90, 800, 300],
		leftTop: [100, 100, 850, 300],
		rightBottom: [1100, 500, 800, 900],
		leftBottom: [100, 520, 850, 800],
	} as const;
	expect(read({ ...regions } as never)).toEqual([
		'leftTop',
		'leftBottom',
		'rightTop',
		'rightBottom',
	]);
});

it('reads a heading over two columns first', () => {
	expect(
		read({
			right: [520, 210, 380, 700],
			left: [100, 200, 400, 700],
			heading: [100, 50, 800, 100],
		}),
	).toEqual(['heading', 'left', 'right']);
});

it('reads the columns beneath a heading one after the other, also where their rows stand level', () => {
	const rows = {
		rightTop: [520, 200, 380, 100],
		leftTop: [100, 200, 400, 100],
		rightNext: [520, 320, 380, 100],
		leftNext: [100, 320, 400, 100],
		leftLast: [100, 440, 400, 100],
	} as const;
	const columns = ['leftTop', 'leftNext', 'leftLast', 'rightTop', 'rightNext'];
	const [heading, foot] = [
		[100, 50, 800, 100],
		[100, 600, 800, 100],
	];
	expect(read({ foot, ...rows, heading } as never)).toEqual(['heading', ...columns, 'foot']);
});

it('parts regions whose boxes overlap a little', () => {
	expect(read({ b: [495, 100, 400, 800], a: [100, 110, 400, 800] })).toEqual(['a', 'b']);
});

it('reads from the top what no white divides', () => {
	expect(read({ low: [100, 300, 800, 300], high: [300, 100, 800, 250] })).toEqual(['high', 'low']);
	expect(read({})).toEqual([]);
});
