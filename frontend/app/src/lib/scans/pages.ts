/** Pages as people speak of them. */
import { partSize } from '@ra-atr/document';
import { isOpening } from '@ra-atr/reading';
import { t } from '#lib/i18n.svelte.ts';
import type { KeptVolume } from '#lib/library/shelf.ts';
import type { ImageDocument } from '#lib/types.ts';

type Named = Pick<ImageDocument, 'pageNumber' | 'part'>;
type Scan = Pick<ImageDocument, 'part' | 'finding'>;
type Pictured = Pick<ImageDocument, 'part' | 'imageSize'>;

const SIDES = ['left', 'right'] as const;

/** What a page is called after its scan: `7`, and `7 left` for the left page of an opening. */
export const numberOf = ({ pageNumber: n, part }: Named): string =>
	part?.side ? t(`page.${part.side}`, { n }) : String(n);

/**
 * The page that somebody means who types `7`, `7 right` or just `7r`: of an opening's two pages the first one, where no
 * side is named, and the whole of an opening that is one page still, or of a scan that nobody has looked at.
 */
export function pageCalled<P extends Named & Scan>(
	typed: string,
	pages: readonly P[],
): P | undefined {
	const [, n, side] = /^0*(\d+)(.*)$/.exec(plain(typed)) ?? [];
	const isMeant = (name: string) => plain(name).startsWith(n + side);
	const there = pages.filter(({ pageNumber }) => String(pageNumber) === n);
	return (
		there.find((page) => isMeant(numberOf(page))) ??
		there.find(
			({ part, finding }) =>
				!part &&
				(!finding || isOpening(finding)) &&
				SIDES.some((of) => isMeant(t(`page.${of}`, { n }))),
		)
	);
}

const plain = (text: string): string => text.replace(/\s/g, '').toLowerCase();

/** The pages a volume is known by: its first ones with text, or its covers and cards where it has nothing else. */
export function faceOf<P extends Pick<Scan, 'finding'>>(pages: readonly P[], count: number): P[] {
	const text = pages.filter(({ finding }) => finding?.kind !== 'card');
	return (text.length > 0 ? text : pages).slice(0, count);
}

/** The pages one scan after the other. */
export function byScan<P extends Pick<ImageDocument, 'pageNumber'>>(pages: readonly P[]): P[][] {
	const scans: P[][] = [];
	for (const page of pages) {
		const before = scans.at(-1);
		if (before?.[0].pageNumber === page.pageNumber) before.push(page);
		else scans.push([page]);
	}
	return scans;
}

/** The file of several pages that this scan is one of, as a PDF. */
export const documentOf = ({ documents }: Pick<KeptVolume, 'documents'>, n: number) =>
	documents?.find(({ first, pages }) => n >= first && n < first + pages);

/** How wide a page is for its height; null where nobody has seen its picture yet. */
export function shapeOf({ part, imageSize }: Pictured): number | null {
	const size = part ? partSize(part) : imageSize;
	return size ? size.width / size.height : null;
}

/** How wide a volume's scans are for their height, their pages side by side: as the one in the middle is of them all. */
export function usualShape(scans: readonly (readonly Pictured[])[]): number {
	const shapes = scans
		.map((pages) => pages.reduce((sum, page) => sum + (shapeOf(page) ?? NaN), 0))
		.filter((shape) => shape > 0)
		.toSorted((a, b) => a - b);
	// A plan or a slip would leave no room for the others.
	return Math.min(Math.max(shapes[shapes.length >> 1] ?? 1, 0.6), 1.6);
}

/** So many tell how all of them are. */
const ENOUGH = 24;

/** Whether so many of a volume's pages have been seen that its usual shape is known. */
export const tellShape = (pages: readonly Pictured[]): boolean =>
	pages.filter((page) => shapeOf(page) !== null).length >= Math.min(ENOUGH, pages.length);

/** What each of the pages that stand side by side may have of the width there is for one, so that all are as high. */
export function sharesOf(pages: readonly Pictured[]): number[] {
	const shapes = pages.map((page) => shapeOf(page) ?? 1);
	return shapes.map((shape) => shape / Math.max(...shapes));
}
