// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { pictureLayout } from './picture-layout.ts';

describe('pictureLayout', () => {
	it('takes as many columns as fit, until a person chooses', () => {
		expect(pictureLayout(85, null)).toEqual({ columns: 5, choices: [1, 2, 3, 4, 5], high: 11 });
	});

	it('has larger pictures in fewer columns', () => {
		const [two, three] = [pictureLayout(85, 2), pictureLayout(85, 3)];
		expect([two.columns, three.columns]).toEqual([2, 3]);
		expect(two.high).toBeGreaterThan(three.high);
		expect(three.high).toBeGreaterThan(11);
	});

	it('has no more than fit where the window has become narrower', () => {
		expect(pictureLayout(40, 5).columns).toBe(2);
		expect(pictureLayout(0, 3).columns).toBe(1);
	});
});
