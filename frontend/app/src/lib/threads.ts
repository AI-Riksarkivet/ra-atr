/**
 * More than one thread needs a memory that they share, which a browser gives only to a site that is isolated from others
 * by its headers. Not `crossOriginIsolated`: the desktop app's window on Linux says no to that, and shares memory all the
 * same.
 */
const canShare = (): boolean => typeof SharedArrayBuffer !== 'undefined';

/** As the computer counts them: one that computes two things at once counts as two. */
const coresHere = (): number => navigator.hardwareConcurrency || 4;

/** With how many threads a worker computes on the processor: this part of the cores, and at most so many. */
export function threadsFor(ofCores: number, most: number): number {
	if (!canShare()) return 1;
	return Math.min(most, Math.max(1, Math.floor(coresHere() * ofCores)));
}

/**
 * With how many a page reader does, for minutes on end: all but one or two cores, which are the person's meanwhile. On
 * two cores that count as four, a program that wants to draw 60 times a second missed every fifth picture beside four
 * threads, and one in 200 beside three. The page took 146 seconds instead of 137. On eight it took no longer with six.
 */
export function threadsForPages(): number {
	if (!canShare()) return 1;
	const cores = coresHere();
	return Math.min(8, Math.max(1, cores - (cores > 4 ? 2 : 1)));
}
