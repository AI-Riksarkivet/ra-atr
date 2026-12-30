/** Work on the window's own thread, in pieces so small that nobody feels them. */

/** The window stands still for no longer than this at a time, in milliseconds. */
const HOLD = 12;

/** Lets the window do what waits. */
const rest = (): Promise<void> =>
	'scheduler' in globalThis && 'yield' in scheduler
		? scheduler.yield()
		: new Promise((done) => setTimeout(done));

/** To be awaited after each piece of work: the window has its turn where the work has held it for long enough. */
export function inTurns(): () => Promise<void> {
	let since = performance.now();
	return async () => {
		if (performance.now() - since <= HOLD) return;
		await rest();
		since = performance.now();
	};
}
