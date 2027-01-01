import { expect, it } from 'vitest';
import { placeIn } from './movements.ts';

const box = (x: number, y: number, width: number, height: number, more = {}) =>
	({
		getBoundingClientRect: () => ({ x, y, width, height }),
		offsetWidth: width,
		offsetHeight: height,
		clientLeft: 0,
		clientTop: 0,
		scrollLeft: 0,
		scrollTop: 0,
		...more,
	}) as unknown as HTMLElement;

it('says where a thing stands in a list that is scrolled and has a border', () => {
	const list = box(100, 50, 200, 300, { scrollTop: 400, clientLeft: 1, clientTop: 1 });
	expect(placeIn(box(101, 91, 198, 30), list)).toEqual({ x: 0, y: 440, width: 198, height: 30 });
});

it('reckons with a menu that is still growing', () => {
	const menu = box(0, 0, 100, 100, { offsetWidth: 200, offsetHeight: 400 });
	expect(placeIn(box(10, 20, 80, 15), menu)).toEqual({ x: 20, y: 80, width: 160, height: 60 });
});
