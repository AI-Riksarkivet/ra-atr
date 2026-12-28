/** What of a page's reading can be drawn over its picture, and what is drawn of it now. */
import type { Page } from '@ra-atr/document';
import type { Shown } from '#lib/viewer/marks.ts';

/** The blocks, their lines, their words, and where the model looked while it wrote these: each can be drawn by itself. */
export type Marks = 'regions' | 'lines' | 'words' | 'attention';

/** From the plainest to the one that asks the most of a model. */
export const MARKS: readonly Marks[] = ['regions', 'lines', 'words', 'attention'];

/** What is drawn until a person says something else. */
export const AT_FIRST: readonly Marks[] = ['regions', 'lines'];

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

/** With this kind of marks too, or without it where it is among them. */
export const turned = (marks: readonly Marks[], one: Marks): readonly Marks[] =>
	marks.includes(one) ? marks.filter((other) => other !== one) : [...marks, one];

/** What is drawn of the marks that are asked for: those that the page has. */
export function shownOn(marks: readonly Marks[], has: ReadonlySet<Marks>): Shown {
	const isShown = (one: Marks): boolean => marks.includes(one) && has.has(one);
	return {
		regions: isShown('regions'),
		lines: isShown('lines'),
		words: isShown('words'),
		attention: isShown('attention'),
	};
}
