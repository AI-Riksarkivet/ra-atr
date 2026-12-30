/** Which pages are about what was asked, and how they stand among those that have its words. */
import type { Fit } from '@ra-atr/document';

/** A page by its place among those that were searched, and its passage that is most like the question. */
export interface Alike {
	readonly page: number;
	readonly lines: readonly number[];
	/** Up to 1. */
	readonly like: number;
}

/**
 * Every text is somewhat like every other. Hardly any passage that answered one of 42 questions was less like it than the
 * first; what is further than the second from the best one, or comes after so many, is as good as anything.
 */
const LEAST = 0.8;
const BEHIND = 0.03;
const MOST = 30;

/** Those that are about it, the best first. */
export function aboutIt(all: readonly Alike[]): Alike[] {
	const sorted = all.toSorted((a, b) => b.like - a.like || a.page - b.page);
	const least = Math.max(LEAST, (sorted[0]?.like ?? 0) - BEHIND);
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
