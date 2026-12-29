/** Pages of a volume as a person writes them: `12–40, 55`. */

const RANGE = /^(\d+)(?:\s*[-–—]\s*(\d+)?)?$/;

/**
 * The pages among `all` that `text` names: a number, `12–40`, or `40–` for all from there on. `unknown` is the first
 * thing in it that names none, as it stands there; `isPast`: a range in it goes on after the last page.
 */
export function numbersIn(
	text: string,
	all: readonly number[],
): { numbers: Set<number>; unknown?: string; isPast: boolean } {
	const numbers = new Set<number>();
	let unknown: string | undefined;
	let isPast = false;
	// A space parts them as well, but not within `12 – 40`.
	const parts = text.replace(/\s*([-–—])\s*/g, '$1').split(/[\s,;]+/);
	for (const part of parts.filter(Boolean)) {
		const [, first, last] = RANGE.exec(part) ?? [];
		const from = Number(first);
		const to = last ? Number(last) : /\D$/.test(part) ? Infinity : from;
		const named = all.filter((number) => number >= from && number <= to);
		if (named.length === 0) unknown ??= part;
		else if (Number.isFinite(to) && to > Math.max(...all)) isPast = true;
		for (const number of named) numbers.add(number);
	}
	return { numbers, unknown, isPast };
}

/** The other way round. What follows in the volume belongs together, also where the archive has left out a number. */
export function asRanges(numbers: ReadonlySet<number>, all: readonly number[]): string {
	const ranges: [first: number, last: number][] = [];
	let isGoingOn = false;
	for (const number of all) {
		const isIn = numbers.has(number);
		if (isIn && isGoingOn) ranges.at(-1)![1] = number;
		else if (isIn) ranges.push([number, number]);
		isGoingOn = isIn;
	}
	return ranges.map(([first, last]) => (first === last ? first : `${first}–${last}`)).join(', ');
}
