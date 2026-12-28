import { describe, expect, it } from 'vitest';
import { turnedOnce, type Arrangement } from '@ra-atr/document';
import { whatChanged } from './arranged.ts';

const whole: Arrangement = { as: 'whole', turn: 0 };
const pages: Arrangement = { as: 'pages', turn: 0, at: 0.5 };
const crop: Arrangement = { as: 'crop', turn: 0, to: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } };

describe('what was done with a scan', () => {
	it.each([
		['two pages of one', whole, pages, 'pages'],
		['one page of two', pages, whole, 'whole'],
		['a part of it', whole, crop, 'crop'],
		['two pages of a part', crop, pages, 'pages'],
	])('it was made into %s', (_, before, now, what) => {
		expect(whatChanged(before, now)).toBe(what);
	});

	it.each([
		['a whole scan', whole],
		['a scan of two pages', pages],
		['a part of a scan', crop],
	])('%s was only turned', (_, before) => {
		expect(whatChanged(before, turnedOnce(before, true))).toBe('turned');
	});

	it('one of its two pages was turned, whether or not one was turned before', () => {
		const further: Arrangement = { ...pages, further: [90, 0] };
		expect(whatChanged(pages, further)).toBe('turned');
		expect(whatChanged(further, { ...pages, further: [90, 180] })).toBe('turned');
		expect(whatChanged(further, { ...pages, further: [0, 0] })).toBe('turned');
	});

	it('only its cut was moved, or its frame', () => {
		expect(whatChanged(pages, { ...pages, at: 0.48 })).toBe('moved');
		expect(
			whatChanged({ ...pages, further: [90, 0] }, { ...pages, at: 0.4, further: [90, 0] }),
		).toBe('moved');
		expect(whatChanged(crop, { ...crop, to: { x: 0, y: 0, w: 0.5, h: 0.5 } })).toBe('crop');
	});

	it('it was turned and made into something else, of which the latter is told', () => {
		expect(whatChanged(whole, { ...pages, turn: 90 })).toBe('pages');
	});
});
