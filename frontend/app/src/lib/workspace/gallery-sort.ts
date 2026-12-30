/** By what the gallery's scans are put in order. */
import { amountOf } from '#lib/amounts.ts';
import type { PageFacts } from './page-facts.svelte.ts';
import { sorted, type Sort } from './sort.ts';

export const PAGE_ORDERS = ['number', 'certainty', 'unsure', 'length', 'regions', 'notes'] as const;
export type PageOrder = (typeof PAGE_ORDERS)[number];

export const BY_NUMBER: Sort<PageOrder> = { by: 'number', down: false };

/** Of the first one that is asked for: where there is most to do, or most of it. */
export const beginWith = (by: PageOrder): Sort<PageOrder> => ({
	by,
	down: by !== 'number' && by !== 'certainty',
});

type Figures = Pick<PageFacts, 'pageNumber' | Exclude<PageOrder, 'number'>>;

/** Of a scan that is cut into two pages: the less sure one of them, and else what they have together. */
function figureOf(scan: readonly Figures[], by: PageOrder): number | null {
	if (by === 'number') return scan[0].pageNumber;
	const known = scan.flatMap((page) => page[by] ?? []);
	if (known.length === 0) return null;
	return by === 'certainty' ? Math.min(...known) : known.reduce((sum, n) => sum + n, 0);
}

/** The scans in that order; the pages of one stay together. */
export const inOrder = <Page extends Figures>(
	scans: readonly (readonly Page[])[],
	{ by, down }: Sort<PageOrder>,
): (readonly Page[])[] => sorted(scans, (scan) => figureOf(scan, by), down);

/** What a page's card says of it while it is sorted by that; null where the card says it anyway, or it is not known. */
export function figureInWords(page: Figures, by: PageOrder): { n: number; said: string } | null {
	if (by === 'number' || by === 'certainty') return null;
	const n = page[by];
	const what = { unsure: 'lines.unsure', length: 'characters', regions: 'regions', notes: 'notes' };
	return n === null ? null : { n, said: amountOf(what[by] as Parameters<typeof amountOf>[0], n) };
}
