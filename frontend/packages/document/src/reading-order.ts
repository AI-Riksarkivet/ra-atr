/**
 * The order in which a person reads regions that a layout model found, which gives them in no order of its own.
 *
 * The page is cut where white runs all the way through it: first from top to bottom (the gutter of an opening, the
 * space between columns: the left part is read before the right one), otherwise from side to side (a heading over
 * two columns). Rows that stand in the same columns stay one part. Each part is cut again. What no white divides is read from the top.
 */
import type { Rect } from './page.ts';

/** How much of its own size a region gives up at each edge, so that boxes that touch or overlap a little still part. */
const SLACK = 0.04;

type Axis = 'x' | 'y';

/** `indices` in the groups that white parts along `axis`, in order; one group when nothing parts them. */
function cut(rects: readonly Rect[], indices: readonly number[], axis: Axis): number[][] {
	const side = axis === 'x' ? 'w' : 'h';
	const spans = indices
		.flatMap((index) => {
			const rect = rects[index];
			if (!rect) return [];
			const slack = rect[side] * SLACK;
			return [{ index, from: rect[axis] + slack, to: rect[axis] + rect[side] - slack }];
		})
		.sort((a, b) => a.from - b.from);
	const parts: number[][] = [];
	let end = Number.NEGATIVE_INFINITY;
	for (const { index, from, to } of spans) {
		const part = from >= end ? undefined : parts.at(-1);
		if (part) part.push(index);
		else parts.push([index]);
		end = Math.max(end, to);
	}
	return parts;
}

const columnsOf = (rects: readonly Rect[], indices: readonly number[]): number[][] =>
	cut(rects, indices, 'x');

/** Rows from the top down, with those that go on in the columns of the one before them taken as one part. */
function rowsOf(rects: readonly Rect[], indices: readonly number[]): number[][] {
	const parts: number[][] = [];
	const hasColumns = (part: readonly number[]) => cut(rects, part, 'x').length > 1;
	for (const row of cut(rects, indices, 'y')) {
		const before = parts.at(-1);
		if (before && hasColumns(before) && hasColumns([...before, ...row])) before.push(...row);
		else parts.push(row);
	}
	return parts;
}

function order(rects: readonly Rect[], indices: readonly number[]): number[] {
	if (indices.length < 2) return [...indices];
	for (const partsOf of [columnsOf, rowsOf]) {
		const parts = partsOf(rects, indices);
		if (parts.length > 1) return parts.flatMap((part) => order(rects, part));
	}
	return [...indices].sort((a, b) => {
		const [p, q] = [rects[a], rects[b]];
		return p && q ? p.y - q.y || p.x - q.x : 0;
	});
}

/** The indices of `rects` in reading order. */
export function readingOrder(rects: readonly Rect[]): number[] {
	return order(
		rects,
		rects.map((_, index) => index),
	);
}
