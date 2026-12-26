import { describe, expect, it } from 'vitest';
import { choicesFor, layoutOf, nextTo, type View } from './gallery-layout.ts';

const rem = 16;
/** A laptop's, beneath the app's bars. */
const VIEW: View = { width: 1440, height: 770, rem };
const PHONE: View = { width: 360, height: 560, rem };
/** What a volume of openings without names asks for. */
const PLAIN = { columns: null, shape: 1.25, named: false, finds: false };

describe('the columns to choose from', () => {
	it('are those that fit the view, and one always', () => {
		expect(choicesFor({ ...VIEW, width: 0 })).toEqual([1]);
		expect(choicesFor(PHONE)).toEqual([1, 2, 3]);
		expect(choicesFor(VIEW)).toEqual([1, 2, 3, 4, 5, 6, 8, 10, 12]);
	});

	it('begin to fit where each tile has the least that it needs', () => {
		const width = (2 * 6.5 + 3 * 0.75) * rem;
		expect(choicesFor({ ...VIEW, width })).toEqual([1, 2]);
		expect(choicesFor({ ...VIEW, width: width - 1 })).toEqual([1]);
	});

	it('are as many in a larger type only where there is more room', () => {
		expect(choicesFor({ ...VIEW, rem: 2 * rem })).toEqual(choicesFor({ ...VIEW, width: 720 }));
	});
});

describe('the next choice', () => {
	const choices = [1, 2, 3, 4, 5, 6, 8];

	it('has fewer columns for larger pictures, and more for smaller ones', () => {
		expect([nextTo(5, true, choices), nextTo(5, false, choices)]).toEqual([4, 6]);
		expect(nextTo(6, false, choices)).toBe(8);
	});

	it('goes on from a number that is no choice, as many as fitted by themselves', () => {
		expect([nextTo(7, true, choices), nextTo(7, false, choices)]).toEqual([6, 8]);
	});

	it('is the same at either end', () => {
		expect([nextTo(1, true, choices), nextTo(8, false, choices)]).toEqual([1, 8]);
	});
});

describe('the layout', () => {
	const columns = (view: View, shape: number) => layoutOf(view, { ...PLAIN, shape }).columns;

	it('has as many columns by itself as fit with pictures of a usual height', () => {
		expect([columns(VIEW, 1.25), columns(VIEW, 0.8)]).toEqual([5, 8]);
		expect([columns(PHONE, 1.25), columns(PHONE, 0.7)]).toEqual([1, 2]);
	});

	it('has one more as soon as there is room for it, with the gaps on both sides', () => {
		const width = (3 * 12.5 * 1.25 + 4 * 0.75) * rem;
		expect([
			columns({ ...VIEW, width }, 1.25),
			columns({ ...VIEW, width: width - 1 }, 1.25),
		]).toEqual([3, 2]);
	});

	it('does not make tiles so narrow that a name does not fit, nor so wide that there are few', () => {
		expect(columns(VIEW, 0.6)).toBe(columns(VIEW, 0.76));
		expect(columns(VIEW, 1.6)).toBe(columns(VIEW, 1.28));
	});

	it('has the columns that were chosen, as far as they fit', () => {
		expect(layoutOf(VIEW, { ...PLAIN, columns: 3 }).columns).toBe(3);
		expect(layoutOf(PHONE, { ...PLAIN, columns: 8 }).columns).toBe(3);
	});

	it('fills the width with tiles whose pictures have the shape of the scans', () => {
		const { width, picture } = layoutOf(VIEW, { ...PLAIN, columns: 4 });
		expect(width).toBeCloseTo(1440);
		// Four, with five gaps and the borders.
		expect(picture.width).toBeCloseTo((1440 - 5 * 12) / 4 - 2);
		expect(picture.height).toBe(Math.round(picture.width / 1.25));
	});

	it('shows a scan as a whole, however few columns there are', () => {
		const { width, picture, height } = layoutOf(VIEW, { ...PLAIN, columns: 1 });
		// With the gap above it and beneath it.
		expect(height + 2 * 12).toBeCloseTo(770);
		expect(picture.width).toBeCloseTo(picture.height * 1.25);
		expect(width).toBeCloseTo(picture.width + 2 + 2 * 12);
		// Pages that stand are too high with two beside each other as well.
		const upright = layoutOf(VIEW, { ...PLAIN, shape: 0.7, columns: 2 });
		expect(upright.height + 2 * 12).toBeCloseTo(770);
		expect(upright.picture.width).toBeCloseTo(upright.picture.height * 0.7);
	});

	it('leaves something of a picture where the view is very low', () => {
		const { picture, columns } = layoutOf({ ...VIEW, height: 60 }, { ...PLAIN, columns: 2 });
		expect(columns).toBe(2);
		expect(picture.height).toBe(Math.round(8 * rem - 36 - 24 - 2));
	});

	it('has room beneath the pictures for what stands there', () => {
		const rows = (more: object) => layoutOf(VIEW, { ...PLAIN, ...more }).rows.slice(1);
		expect(rows({})).toEqual([37, 0, 0]);
		expect(rows({ named: true })).toEqual([37, 24, 0]);
		expect(rows({ finds: true })).toEqual([37, 0, 60]);
		const { rows: all, height } = layoutOf(VIEW, { ...PLAIN, named: true, finds: true });
		expect(height).toBe(all.reduce((a, b) => a + b));
	});

	it('is one tile without a size before the view is known', () => {
		const { columns, picture } = layoutOf({ width: 0, height: 0, rem }, PLAIN);
		expect(columns).toBe(1);
		expect(picture).toEqual({ width: 0, height: 0 });
	});
});
