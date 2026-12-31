/**
 * The lines of a page in its regions. Two models look at a page: one finds every line, the other the regions, which is
 * what tells a note in the margin from the text beside it. It passes regions over, and cuts others short: what it finds
 * is made to hold its lines, and lines outside all of them make regions of their own.
 */
import { boundsOf, readingOrder } from '@ra-atr/document';
import type { LayoutRegion } from './rtmdet.ts';
import type { BBox, Rect } from './types.ts';

export interface FilledRegion extends LayoutRegion {
	lines: BBox[];
}

/** Lines further apart than so many times their height are not of one region. */
const APART = 1.5;

const shared = (from: number, size: number, other: number, itsSize: number): number =>
	Math.min(from + size, other + itsSize) - Math.max(from, other);

/** How much of a line lies in a region, from 0 to 1. */
const within = (line: Rect, { x, y, w, h }: Rect): number =>
	(Math.max(0, shared(line.x, line.w, x, w)) * Math.max(0, shared(line.y, line.h, y, h))) /
	(line.w * line.h);

/** One stands under the other, with no more than an empty line in between. */
const follow = (a: Rect, b: Rect): boolean =>
	shared(a.x, a.w, b.x, b.w) > Math.min(a.w, b.w) / 2 &&
	-shared(a.y, a.h, b.y, b.h) < (APART * (a.h + b.h)) / 2;

/** Lines in groups of those that follow each other. */
function grouped(lines: readonly BBox[]): BBox[][] {
	let groups: BBox[][] = [];
	for (const line of lines) {
		const its = groups.filter((group) => group.some((other) => follow(line, other)));
		groups = [...groups.filter((group) => !its.includes(group)), [...its.flat(), line]];
	}
	return groups;
}

const mean = (all: readonly number[]): number =>
	all.reduce((sum, one) => sum + one, 0) / all.length;

/** Lines in the order in which a person reads them: one column after the other where a region holds several. */
export const inOrder = (lines: readonly BBox[]): BBox[] => readingOrder(lines).map((i) => lines[i]);

/** The regions with their lines in order. A region in which no line was found is left out. */
export function linesInRegions(
	lines: readonly BBox[],
	regions: readonly LayoutRegion[],
	label: string,
): FilledRegion[] {
	const inside = regions.map((): BBox[] => []);
	const outside: BBox[] = [];
	for (const line of lines) {
		if (line.w <= 0 || line.h <= 0) continue;
		const shares = regions.map((region) => within(line, region));
		const most = Math.max(0, ...shares);
		(most > 0.5 ? inside[shares.indexOf(most)] : outside).push(line);
	}
	return [
		...regions.map((region, i) => ({ ...region, lines: inside[i] })),
		...grouped(outside).map((its) => {
			const confidence = mean(its.map((line) => line.confidence));
			return { ...boundsOf(its)!, label, confidence, lines: its };
		}),
	]
		.filter((region) => region.lines.length > 0)
		.map((region) => ({
			...region,
			...boundsOf([region, ...region.lines]),
			lines: inOrder(region.lines),
		}));
}
