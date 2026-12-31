/** Which pages are about what was asked, and how they stand among those that have its words. */
import type { Fit } from '@ra-atr/document';
import type { MeaningModel } from '@ra-atr/reading';

/** A page by its place among those that were searched, and its passage that is most like the question. */
export interface Alike {
	readonly page: number;
	readonly lines: readonly number[];
	/** Up to 1. */
	readonly like: number;
}

/** What comes after so many is as good as anything. */
const MOST = 30;

/** Those that are about it, the best first, by the limits of the model that says how alike they are. */
export function aboutIt(
	all: readonly Alike[],
	limits: Pick<MeaningModel, 'least' | 'behind'>,
): Alike[] {
	const sorted = all.toSorted((a, b) => b.like - a.like || a.page - b.page);
	const least = Math.max(limits.least, (sorted[0]?.like ?? 0) - limits.behind);
	return sorted.slice(0, MOST).filter(({ like }) => like >= least);
}

/** How soon a place further down a list counts for less. */
const SOON = 60;

/** A page that was found, and the passage that stands for it. */
export interface Merged {
	readonly page: number;
	readonly lines: readonly number[];
	/** It is there for what it is about, and not for its words. */
	readonly isAbout: boolean;
}

/** Both lists as one, by the places that a page has in them: the first in either are first. */
export function merged(words: readonly Fit[], about: readonly Alike[]): Merged[] {
	const all = new Map<number, Merged & { score: number; best: number }>();
	const add =
		(isAbout: boolean) =>
		(one: Fit | Alike, at: number): void => {
			const { page, lines } = one;
			const had = all.get(page);
			const score = 1 / (SOON + at) + (had?.score ?? 0);
			// The passage of the list in which it stands higher.
			const shown = had && had.best <= at ? had : { lines, isAbout, best: at };
			all.set(page, { ...shown, page, score });
		};
	words.forEach(add(false));
	about.forEach(add(true));
	return [...all.values()].toSorted((a, b) => b.score - a.score || a.page - b.page);
}
