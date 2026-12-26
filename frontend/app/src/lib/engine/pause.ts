/** Waiting before something is tried again that may be back at any moment: a server, or the network. */

/** In milliseconds: one that is only started anew is back soon, and one that stays away is not asked all the time. */
const SHORTEST = 5000;
const LONGEST = 5 * 60_000;

/** How long to wait after so many tries in a row that came to nothing. */
export const waitAfter = (tries: number): number => Math.min(SHORTEST * 2 ** (tries - 1), LONGEST);

/**
 * Over after so many milliseconds, or before that: when the computer is in the network again, when the person comes back
 * to this window, where they would see what was true minutes ago, and when `signal` says so.
 */
export function pause(ms: number, signal: AbortSignal): Promise<void> {
	const { promise, resolve } = Promise.withResolvers<void>();
	const timer = setTimeout(resolve, ms);
	const over = new AbortController();
	const until = { signal: over.signal };
	window.addEventListener('online', () => resolve(), until);
	document.addEventListener('visibilitychange', () => document.hidden || resolve(), until);
	signal.addEventListener('abort', () => resolve(), until);
	if (signal.aborted) resolve();
	return promise.finally(() => {
		clearTimeout(timer);
		over.abort();
	});
}
