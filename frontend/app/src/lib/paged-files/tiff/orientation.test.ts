import { expect, it } from 'vitest';
import { uprightFrom, uprightSize } from './orientation.ts';

type Edge = 'top' | 'bottom' | 'left' | 'right';

/** What TIFF 6.0 says of each number: where the first row of what is stored is seen, and where its first column is. */
const SEEN: Readonly<Record<number, [row: Edge, column: Edge]>> = {
	1: ['top', 'left'],
	2: ['top', 'right'],
	3: ['bottom', 'right'],
	4: ['bottom', 'left'],
	5: ['left', 'top'],
	6: ['right', 'top'],
	7: ['right', 'bottom'],
	8: ['left', 'bottom'],
};

it.each(Object.entries(SEEN))(
	'is seen as it was before it was stored: %s',
	(number, [row, column]) => {
		const stored = { width: 30, height: 20 };
		const orientation = Number(number);
		const [a, b, c, d, e, f] = uprightFrom(orientation, stored);
		const { width, height } = uprightSize({ ...stored, orientation });
		expect([width, height]).toEqual(orientation > 4 ? [20, 30] : [30, 20]);
		const at = { top: [1, 0], bottom: [1, height], left: [0, 0], right: [0, width] } as const;
		const seen = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f];
		for (const part of [0, 0.3, 1]) {
			const inRow = seen(part * stored.width, 0);
			const inColumn = seen(0, part * stored.height);
			expect(inRow[at[row][0]]).toBeCloseTo(at[row][1]);
			expect(inColumn[at[column][0]]).toBeCloseTo(at[column][1]);
		}
		// All of it, and nothing beside it.
		const corners = [seen(0, 0), seen(30, 20)];
		expect(corners.map(([x]) => x).toSorted((p, q) => p - q)).toEqual([0, width]);
		expect(corners.map(([, y]) => y).toSorted((p, q) => p - q)).toEqual([0, height]);
	},
);

it('is left as it is where the number says nothing', () => {
	const stored = { width: 30, height: 20 };
	for (const orientation of [0, 9]) {
		expect(uprightFrom(orientation, stored)).toEqual([1, 0, 0, 1, 0, 0]);
		expect(uprightSize({ ...stored, orientation })).toEqual(stored);
	}
});
