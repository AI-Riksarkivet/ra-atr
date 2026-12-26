import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '#lib/i18n.svelte.ts';
import { amountOf, listOf, megabytes, partOf, percentOf } from './amounts.ts';

afterEach(() => setLocale('en'));

describe('amountOf', () => {
	it('says it in one way of a single thing and in another of many, or of none', () => {
		setLocale('sv');
		expect([0, 1, 2].map((n) => amountOf('lines', n))).toEqual(['0 rader', '1 rad', '2 rader']);
		expect([1, 2].map((n) => amountOf('volumes.read', n))).toEqual(['1 läst', '2 lästa']);
	});

	it('writes a large number as the language does', () => {
		setLocale('en');
		expect(amountOf('pages', 12345)).toBe('12,345 pages');
		setLocale('sv');
		expect(amountOf('pages', 12345).replace(/\s/g, ' ')).toBe('12 345 sidor');
	});

	it('says what else there is to say', () => {
		setLocale('en');
		expect(amountOf('add.skipped', 1, { name: 'a.tif' })).toMatch(/^a\.tif was left out/);
		expect(amountOf('add.skipped', 3, { name: 'a.tif' })).toMatch(/^3 files .* a\.tif among them/);
	});
});

describe('listOf', () => {
	const names = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1));

	it('names a few, and says how many more there are', () => {
		setLocale('en');
		expect([1, 2, 5].map((n) => listOf(names(n)))).toEqual(['1', '1 and 2', '1, 2, 3, 4, and 5']);
		expect(listOf(names(1012))).toBe('1, 2, 3, 4, 5, and 1,007 more');
		setLocale('sv');
		expect(listOf(names(7))).toBe('1, 2, 3, 4, 5 och 2 till');
	});
});

describe('partOf', () => {
	it('says how many of them, and only how many where it is all', () => {
		setLocale('en');
		expect(partOf('lines', 3, 5)).toBe('3 of 5 lines');
		expect(partOf('lines', 5, 5)).toBe('5 lines');
	});
});

describe('percentOf', () => {
	it('has one decimal, and says of very little that there is some', () => {
		setLocale('en');
		expect([0.0544, 1, 1.25, 0].map(percentOf)).toEqual(['5.4 %', '100.0 %', '125.0 %', '0 %']);
		expect([0.0004, 0.0005].map(percentOf)).toEqual(['< 0.1 %', '0.1 %']);
		setLocale('sv');
		expect([0.0544, 0.0004].map(percentOf)).toEqual(['5,4 %', '< 0,1 %']);
	});
});

describe('megabytes', () => {
	it('goes over to gigabytes', () => {
		expect(megabytes(330, 'sv')).toBe('330 MB');
		expect(megabytes(1440, 'sv')).toBe('1,4 GB');
		expect(megabytes(1440, 'en')).toBe('1.4 GB');
	});
});
