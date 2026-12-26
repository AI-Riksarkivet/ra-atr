/** What has become of a volume's scans so far. */
import type { ImageDocument } from '#lib/types.ts';
import { byScan } from './pages.ts';

type Page = Pick<ImageDocument, 'pageNumber' | 'part' | 'finding' | 'arrangedByHand'>;

export interface Tally {
	scans: number;
	/** Those that were looked at, or arranged by a person. */
	settled: number;
	/** Those that are two pages now. */
	cut: number;
	/** Those with a page that is turned. */
	turned: number;
}

export function tallyOf(pages: readonly Page[]): Tally {
	const scans = byScan(pages);
	const count = (is: (scan: Page[]) => boolean): number => scans.filter(is).length;
	return {
		scans: scans.length,
		settled: count(([{ finding, arrangedByHand }]) => !!finding || !!arrangedByHand),
		cut: count(({ length }) => length > 1),
		turned: count((scan) => scan.some(({ part }) => !!part?.turn)),
	};
}
