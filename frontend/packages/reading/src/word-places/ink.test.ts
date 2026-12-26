import { describe, expect, it } from 'vitest';
import { groundsIn, inkOf, isLight, type Gray } from './ink.ts';

const [WIDTH, HEIGHT] = [300, 200];
const whole = { x: 0, y: 0, w: WIDTH, h: HEIGHT };

/** A ground of one lightness, and rectangles of others on it. */
function picture(
	ground: number,
	...spots: [x: number, y: number, w: number, h: number, v: number][]
) {
	const data = new Uint8Array(WIDTH * HEIGHT).fill(ground);
	for (const [x, y, w, h, v] of spots)
		for (let row = y; row < y + h; row++) data.fill(v, row * WIDTH + x, row * WIDTH + x + w);
	return { data, width: WIDTH, height: HEIGHT } satisfies Gray;
}

describe('isLight', () => {
	it('goes by what differs most from the ground, however little there is of it', () => {
		// A heading that covers 2 % of its band.
		expect(isLight(picture(70, [20, 90, 60, 20, 250]), whole)).toBe(true);
		expect(isLight(picture(210, [20, 90, 60, 20, 30]), whole)).toBe(false);
		// White on orange between black lines, and black on grey between white cells.
		expect(isLight(picture(170, [20, 20, 120, 35, 255], [0, 0, 300, 2, 0]), whole)).toBe(true);
		expect(isLight(picture(200, [0, 0, 300, 50, 255], [20, 90, 100, 40, 20]), whole)).toBe(false);
	});

	it('does not take the grain of paper for writing', () => {
		expect(isLight(picture(170, [0, 0, 100, 200, 200]), whole)).toBe(false);
	});
});

describe('groundsIn', () => {
	it('parts a block where its ground changes, and leaves out ruled lines', () => {
		const page = picture(230, [0, 0, 300, 40, 60], [0, 120, 300, 3, 0], [30, 60, 100, 20, 20]);
		expect(groundsIn(page, whole).map(({ y, h }) => [y, h])).toEqual([
			[0, 40],
			[40, 80],
			[123, 77],
		]);
	});
});

describe('inkOf', () => {
	it('has none of the ruled lines of a table, and all of its letters', () => {
		const page = picture(220, [0, 100, 300, 2, 40], [150, 0, 2, 200, 40], [40, 60, 4, 20, 40]);
		const inkAt = (ink: { mask: Uint8Array }, x: number, y: number) => ink.mask[y * WIDTH + x]!;
		const [ruled, bare] = [inkOf(page, 24), inkOf(page, 24, [], [{ rect: whole, pitch: 24 }])];
		for (const [x, y] of [
			[80, 101],
			[151, 30],
		] as const) {
			expect(inkAt(ruled, x, y)).toBeGreaterThan(0);
			expect(inkAt(bare, x, y)).toBe(0);
		}
		expect(inkAt(bare, 41, 70)).toBe(inkAt(ruled, 41, 70));
		expect(inkAt(bare, 41, 70)).toBeGreaterThan(0);
	});
});
