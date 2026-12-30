import { describe, expect, it } from 'vitest';
import { eachYear, isFrom, yearsOf } from './years.ts';

describe('the years of a volume', () => {
	it.each([
		['1874', [1874, 1874]],
		['1718--1730', [1718, 1730]],
		['1730 – 1718', [1718, 1730]],
		['[ca 1650]', [1650, 1650]],
		['1800-tal', [1800, 1899]],
		['1870-talet', [1870, 1879]],
		['1874-03-02 -- 1875-01-01', [1874, 1875]],
		['Odaterad', null],
		['Vol. 18745', null],
		[undefined, null],
	])('reads %s', (date, years) => expect(yearsOf({ date })).toEqual(years));

	it('has a volume in each range that it reaches into, the end not counted', () => {
		const volume = { date: '1718--1730' };
		expect(isFrom(volume, { from: 1730, to: null })).toBe(true);
		expect(isFrom(volume, { from: 1731, to: null })).toBe(false);
		expect(isFrom(volume, { from: null, to: 1718 })).toBe(false);
		expect(isFrom(volume, { from: null, to: 1719 })).toBe(true);
		expect(isFrom(volume, { from: 1720, to: 1725 })).toBe(true);
	});

	it('leaves out what has no year as soon as years are asked for', () => {
		expect(isFrom({}, { from: null, to: null })).toBe(true);
		expect(isFrom({}, { from: 1700, to: null })).toBe(false);
	});

	it('counts a volume in each of its years', () => {
		expect(eachYear([{ date: '1718--1720' }, { date: '1720' }, {}])).toEqual([
			1718, 1719, 1720, 1720,
		]);
	});
});
