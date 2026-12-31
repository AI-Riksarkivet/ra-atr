import { describe, expect, it } from 'vitest';
import { SMALL } from '@ra-atr/reading';
import { aboutIt, merged, type Alike } from './by-meaning.ts';

const like = (page: number, like: number): Alike => ({ page, lines: [page], like });

describe('the pages that are about something', () => {
	it('are the most alike, the best first, and none that is far behind it', () => {
		const all = [like(0, 0.82), like(1, 0.87), like(2, 0.85), like(3, 0.83)];
		expect(aboutIt(all, SMALL).map(({ page }) => page)).toEqual([1, 2]);
	});

	it('are none where nothing is much like it, and never more than thirty', () => {
		expect(aboutIt([like(0, 0.79), like(1, 0.78)], SMALL)).toEqual([]);
		expect(aboutIt([], SMALL)).toEqual([]);
		expect(
			aboutIt(
				Array.from({ length: 50 }, (_, i) => like(i, 0.85)),
				SMALL,
			),
		).toHaveLength(30);
	});
});

describe('both lists as one', () => {
	const fit = (page: number) => ({ page, lines: [100 + page], score: 1 });

	it('have the page first that stands in both, and then the first of either', () => {
		const all = merged([fit(5), fit(6), fit(7)], [like(8, 0.9), like(7, 0.88)]);
		expect(all.map(({ page }) => page)).toEqual([7, 5, 8, 6]);
	});

	it('show a page by the passage that stands higher, and by its words where both are alike', () => {
		const all = merged([fit(1), fit(2)], [like(2, 0.9), like(1, 0.89), like(3, 0.88)]);
		const shown = new Map(all.map(({ page, ...one }) => [page, [one.lines[0], one.isAbout]]));
		expect(shown.get(1)).toEqual([101, false]);
		expect(shown.get(2)).toEqual([2, true]);
		expect(shown.get(3)).toEqual([3, true]);
		expect(merged([fit(1)], [like(1, 0.9)])[0]).toMatchObject({ lines: [101], isAbout: false });
	});

	it('are the words alone where nothing is known of the meaning', () => {
		expect(merged([fit(3), fit(1)], []).map(({ page }) => page)).toEqual([3, 1]);
	});
});
