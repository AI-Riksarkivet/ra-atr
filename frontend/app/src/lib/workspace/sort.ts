/** Things put in order by a figure of theirs, and the way that a person asks for it. */

export interface Sort<By extends string> {
	readonly by: By;
	/** The highest first. */
	readonly down: boolean;
}

/** In the order of a figure, those that are alike as they were. What has none is last, whichever way it goes. */
export function sorted<T>(
	all: readonly T[],
	figureOf: (one: T) => number | null,
	down: boolean,
): T[] {
	const known = all.flatMap((one) => {
		const figure = figureOf(one);
		return figure === null ? [] : [{ one, figure }];
	});
	known.sort((a, b) => (down ? b.figure - a.figure : a.figure - b.figure));
	return [...known.map(({ one }) => one), ...all.filter((one) => figureOf(one) === null)];
}
