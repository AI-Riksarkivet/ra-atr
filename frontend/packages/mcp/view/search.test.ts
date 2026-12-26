import { describe, expect, it } from 'vitest';
import { opening } from '../src/reading.fixtures.ts';
import { pagesOf } from '../src/reading.ts';
import { Search } from './search.svelte.ts';

const pages = pagesOf(opening);
const where = (find: { page: number; line: number; range: readonly number[] } | null) =>
	find && [find.page, find.line, find.range[0]];
const inPage = ({ line, range }: { line: number; range: readonly number[] }) => [line, range[0]];

describe('a search', () => {
	it('goes through all pages of the scan, in reading order', () => {
		const search = new Search(pages, ' an ');
		expect(search.finds.map(where)).toEqual([
			[0, 0, 0],
			[0, 1, 21],
			[1, 2, 7],
		]);
		expect(search.at).toBe(-1);
		expect(new Search(pages).finds).toEqual([]);
		search.query = 'daler';
		expect([search.finds, search.step(1, 0)]).toEqual([[], null]);
	});

	it('goes from place to place, and round', () => {
		const search = new Search(pages, 'an');
		expect([1, 1, 1, 1].map(() => where(search.step(1, 0)))).toEqual([
			[0, 0, 0],
			[0, 1, 21],
			[1, 2, 7],
			[0, 0, 0],
		]);
		expect(where(search.step(-1, 0))).toEqual([1, 2, 7]);
		expect(search.at).toBe(2);
	});

	it('begins at the page that is open', () => {
		expect(where(new Search(pages, 'an').step(1, 1))).toEqual([1, 2, 7]);
		expect(where(new Search(pages, 'an').step(-1, 0))).toEqual([0, 1, 21]);
		// There is none on the open page, nor after it.
		expect(where(new Search(pages, 'anno').step(1, 1))).toEqual([0, 0, 0]);
		expect(where(new Search(pages, 'och').step(-1, 0))).toEqual([1, 2, 0]);
	});

	it('begins anew when something else is searched for', () => {
		const search = new Search(pages, 'an');
		search.step(1, 0);
		search.step(1, 0);
		search.query = 'ann';
		expect(search.at).toBe(-1);
		expect(where(search.step(1, 0))).toEqual([0, 0, 0]);
	});

	it('says what is marked in a line and on a page', () => {
		const search = new Search(pages, 'an');
		expect(search.inLine(0, 1)).toEqual({ ranges: [[21, 23]], current: -1 });
		expect(search.marked(0).map(inPage)).toEqual([
			[0, 0],
			[1, 21],
		]);
		search.step(1, 0);
		expect(search.inLine(0, 0)).toEqual({ ranges: [[0, 2]], current: 0 });
		expect(search.inLine(0, 1).current).toBe(-1);
		expect(search.marked(0).map(inPage)).toEqual([[1, 21]]);
		expect(search.marked(1).map(inPage)).toEqual([[2, 7]]);
	});

	it('marks a passage in each of its lines, and steps to it once', () => {
		const search = new Search(pages, 'anno | han ney');
		expect(search.finds).toHaveLength(2);
		expect(search.inLine(0, 1)).toEqual({ ranges: [[20, 23]], current: -1 });
		expect(search.inLine(0, 2)).toEqual({ ranges: [[0, 3]], current: -1 });
		expect(search.inLine(1, 2).ranges).toEqual([]);
		expect(search.marked(0).map(inPage)).toEqual([
			[0, 0],
			[1, 20],
			[2, 0],
		]);
		search.step(1, 0);
		search.step(1, 0);
		expect([search.inLine(0, 0).current, search.inLine(0, 2).current]).toEqual([-1, 0]);
		// Its first word is chosen on the page: that is not marked once more.
		expect(search.marked(0).map(inPage)).toEqual([
			[0, 0],
			[2, 0],
		]);
	});
});
