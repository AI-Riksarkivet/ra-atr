import type { Size } from '@ra-atr/document';

/** Dots for a point of a PDF, of which an inch has 72: as fine as text is scanned. */
const FINE = 300 / 72;
/** The longer side has at least so many: a film's frame or a picture without a size says that it is tiny. */
const LEAST = 3000;
/** A page has at most so many in all: what a phone's canvas holds. */
const MOST = 16_000_000;
/** And neither side has more: Safari draws nothing on a canvas that is longer. */
const LONGEST = 16_384;

/** How large a page of that size, in points, is drawn: dots for each of them. */
export function scaleOf({ width, height }: Size): number {
	const longer = Math.max(width, height);
	const wanted = Math.max(FINE, LEAST / longer);
	return Math.min(wanted, Math.sqrt(MOST / (width * height)), LONGEST / longer);
}
