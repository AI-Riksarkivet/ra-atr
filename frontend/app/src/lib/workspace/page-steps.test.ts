import { describe, expect, it } from 'vitest';
import { stepFrom } from './page-steps.ts';

/** Eight scans in rows of three. The second and the fifth are cut into their two pages. */
const SCANS = [['1'], ['2', '2r'], ['3'], ['4'], ['5', '5r'], ['6'], ['7'], ['8']];
const from = (page: string, key: string, rows?: number) => stepFrom(SCANS, page, key, 3, rows);

describe('from page to page with the keys', () => {
	it('goes along by the pages, both of an opening too', () => {
		const way = ['1'];
		for (let next = from('1', 'ArrowRight'); next; next = from(next, 'ArrowRight')) way.push(next);
		expect(way).toEqual(SCANS.flat());
		expect(from('3', 'ArrowLeft')).toBe('2r');
		expect(from('1', 'ArrowLeft')).toBeUndefined();
	});

	it('goes up and down by the rows, on the same side of an opening', () => {
		expect(from('2r', 'ArrowDown')).toBe('5r');
		expect(from('5', 'ArrowUp')).toBe('2');
		expect(from('5r', 'ArrowDown')).toBe('8');
		expect(from('8', 'ArrowUp')).toBe('5');
		expect(from('4', 'ArrowUp')).toBe('1');
	});

	it('goes to the last scan where the row below is too short, and nowhere from the first row up or the last down', () => {
		expect(from('6', 'ArrowDown')).toBe('8');
		for (const page of ['1', '2r', '3']) expect(from(page, 'ArrowUp'), page).toBeUndefined();
		for (const page of ['7', '8']) expect(from(page, 'ArrowDown'), page).toBeUndefined();
	});

	it('goes a screen of rows at once, at most to the first or the last row', () => {
		expect(from('1', 'PageDown', 2)).toBe('7');
		expect(from('2r', 'PageDown', 20)).toBe('8');
		expect(from('8', 'PageUp', 20)).toBe('2');
		expect(from('5r', 'PageUp', 1)).toBe('2r');
		expect(from('7', 'PageDown', 2)).toBeUndefined();
	});

	it('goes to the first and the last page', () => {
		expect(from('5', 'Home')).toBe('1');
		expect(from('5', 'End')).toBe('8');
	});

	it('goes nowhere with any other key, nor from a page that is not among them', () => {
		expect(from('5', 'a')).toBeUndefined();
		expect(from('9', 'ArrowRight')).toBeUndefined();
	});
});
