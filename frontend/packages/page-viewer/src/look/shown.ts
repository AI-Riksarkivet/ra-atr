/** What of a page's reading can be drawn over its picture, and what is drawn of it now. */
import type { Page } from '@ra-atr/document';
import type { Shown } from '#lib/viewer/marks.ts';

/** The blocks alone, or with them their lines, their words, or where the model looked while it wrote these. */
export type Marks = 'regions' | 'lines' | 'words' | 'attention';

/** From the plainest to the one that asks the most of a model. */
export const MARKS: readonly Marks[] = ['regions', 'lines', 'words', 'attention'];

/** What there is to draw on the page. */
export function marksOf({ groups, lines }: Pick<Page, 'groups' | 'lines'>): Set<Marks> {
	const has = new Set<Marks>(['regions']);
	// A line of the page reader's has no place of its own.
	if (groups.some(({ reader, lineIds }) => !reader && lineIds.length > 0)) has.add('lines');
	const words = lines.flatMap((line) => (line.placed && line.words) || []);
	if (words.length > 0) has.add('words');
	if (words.some(({ looked }) => looked)) has.add('attention');
	return has;
}

/** What is drawn when `wanted` is asked for: it, or the plainer one that comes next to it. */
export function nearest(wanted: Marks, has: ReadonlySet<Marks>): Marks {
	return MARKS.slice(0, MARKS.indexOf(wanted) + 1).findLast((marks) => has.has(marks)) ?? 'regions';
}

export const shownOn = (marks: Marks, bare: boolean): Shown => ({
	regions: !bare,
	lines: !bare && marks === 'lines',
	words: !bare && marks === 'words',
	attention: !bare && marks === 'attention',
});
