import { describe, expect, it } from 'vitest';
import { fitted, pulledTo, type Pane } from './panes.ts';

const pages: Pane = { size: 200, least: 96, shut: false };
const text: Pane = { size: 480, least: 340, shut: false };

describe('fitted', () => {
	it('gives the panes what they were given, and a larger window’s room to the main one', () => {
		expect(fitted(1400, 360, [pages, text])).toEqual([200, 480]);
		expect(fitted(2600, 360, [pages, text])).toEqual([200, 480]);
	});

	it('takes from the text first, then from the pages, down to the least of each', () => {
		// The main one's 360, the two gaps of 6 and the pages' 200 leave 428.
		expect(fitted(1000, 360, [pages, text])).toEqual([200, 428]);
		expect(fitted(850, 360, [pages, text])).toEqual([138, 340]);
		expect(fitted(700, 360, [pages, text])).toEqual([96, 340]);
	});

	it('gives a pane that is shut, or not there, nothing', () => {
		expect(fitted(1000, 360, [{ ...pages, shut: true }, text])).toEqual([0, 480]);
		expect(fitted(1000, 360, [null, text])).toEqual([0, 480]);
		expect(fitted(700, 360, [pages, { ...text, shut: true }])).toEqual([200, 0]);
	});

	it('gives a pane its least size where less is remembered', () => {
		expect(fitted(1400, 360, [{ ...pages, size: 10 }, null])).toEqual([96, 0]);
	});
});

describe('pulledTo', () => {
	it('follows between the least and the most', () => {
		expect(pulledTo(pages, 150.4, 700)).toMatchObject({ size: 150, shut: false });
		expect(pulledTo(pages, 60, 700)).toMatchObject({ size: 96, shut: false });
		expect(pulledTo(pages, 900, 700)).toMatchObject({ size: 700, shut: false });
	});

	it('shuts far below the least, and opens to the size it had', () => {
		const shut = pulledTo(pages, 40, 700);
		expect(shut).toEqual({ ...pages, shut: true });
		expect(pulledTo(shut, 47, 700).shut).toBe(true);
		expect(pulledTo(shut, 130, 700)).toMatchObject({ size: 130, shut: false });
	});
});
