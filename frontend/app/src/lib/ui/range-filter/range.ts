/** A range on an axis, and how the values that lie on the axis are spread. */

/** An axis in equal steps. */
export interface Scale {
	readonly from: number;
	readonly to: number;
	readonly step: number;
}

/** The values from `from` on and below `to`; null: no limit on that side. */
export interface Range {
	readonly from: number | null;
	readonly to: number | null;
}

export const OPEN: Range = { from: null, to: null };

/** A range that was kept as JSON; the open one where it is none. */
export function rangeFrom(kept: unknown): Range {
	const { from, to } = Object(kept);
	const limit = (value: unknown): number | null => (typeof value === 'number' ? value : null);
	return { from: limit(from), to: limit(to) };
}

export const isOpen = ({ from, to }: Range): boolean => from === null && to === null;

/** Whether the range holds a value. One that is not known (null) is in the open range alone. */
export const holds = (range: Range, value: number | null): boolean =>
	isOpen(range) ||
	(value !== null && value >= (range.from ?? -Infinity) && value < (range.to ?? Infinity));

/** How many of the values lie in each step of the axis; the last step holds the axis' end too. */
export function countsOf(values: readonly number[], { from, to, step }: Scale): number[] {
	const counts = Array.from({ length: Math.max(1, Math.round((to - from) / step)) }, () => 0);
	for (const value of values) {
		const at = Math.floor((value - from) / step);
		counts[Math.min(Math.max(at, 0), counts.length - 1)] += 1;
	}
	return counts;
}

/** The smallest of 1, 2, 5, 10, 20, 50, … that is `least` or more. */
function roundStep(least: number): number {
	const power = 10 ** Math.floor(Math.log10(Math.max(least, 1)));
	return [1, 2, 5].map((n) => n * power).find((step) => step >= least) ?? 10 * power;
}

/** An axis from 0, or from a round number at `first`, in at most `most` round steps: every value and the range's ends lie on it. */
export function scaleFor(
	values: readonly number[],
	range: Range,
	{ first = 0, most = 24 }: { first?: number; most?: number } = {},
): Scale {
	const furthest = values.reduce(
		(a, b) => Math.max(a, b),
		Math.max(range.from ?? 0, range.to ?? 0),
	);
	const least = Math.min(first, range.from ?? first);
	const step = roundStep((furthest - least + 1) / most);
	return {
		from: Math.floor(least / step) * step,
		to: Math.floor(furthest / step + 1) * step,
		step,
	};
}
