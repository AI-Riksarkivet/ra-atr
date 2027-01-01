import { expect, it } from 'vitest';
import { pageBeside, rowIn, tableWidth } from './beside-table.ts';

it('a table is as wide as the longest text of each column, up to what a cell can be', () => {
	const short = tableWidth(['1\tJan', '2\tPer']);
	expect(tableWidth(['1\tJan', '2\tPer Persson i Norrby'])).toBeGreaterThan(short + 100);
	expect(tableWidth(['1', '2\tPer'])).toBe(short);
	expect(tableWidth(['a'.repeat(500)])).toBe(tableWidth(['a'.repeat(5000)]));
});

it('the page stands beside a table for as long as it can be read there', () => {
	expect(pageBeside(600, 1400)).toBe(800);
	expect(pageBeside(100, 1400)).toBe(1040);
	expect(pageBeside(1000, 1400)).toBeNull();
});

it('a row without a place is looked for at its share of the table', () => {
	const table = { x: 10, y: 100, w: 500, h: 400 };
	expect(rowIn(table, 0, 4)).toEqual({ x: 10, y: 125, w: 500, h: 50 });
	expect(rowIn(table, 3, 4)).toEqual({ x: 10, y: 425, w: 500, h: 50 });
});
