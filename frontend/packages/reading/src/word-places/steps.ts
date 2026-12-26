/**
 * Work that is done in steps. Between two of them whoever has it done may do something else: a window can draw where
 * no worker is to be had.
 */
export type Steps<T> = Generator<void, T, void>;

/** What `make` gives for each of them, every one a step. */
export function* each<T, U>(all: readonly T[], make: (one: T, i: number) => U): Steps<U[]> {
	const made: U[] = [];
	for (const [i, one] of all.entries()) {
		yield;
		made.push(make(one, i));
	}
	return made;
}

/** Does it at once. */
export function allOf<T>(steps: Steps<T>): T {
	for (;;) {
		const { done, value } = steps.next();
		if (done) return value;
	}
}

/** After so long a window that is not drawn any more begins to be felt; and a pause takes time as well. */
const WHILE_MS = 30;

/** Does it with a pause whenever it has kept the window waiting for a while. */
export async function inTurn<T>(steps: Steps<T>, pause: () => Promise<unknown>): Promise<T> {
	for (let from = performance.now(); ;) {
		const { done, value } = steps.next();
		if (done) return value;
		if (performance.now() - from < WHILE_MS) continue;
		await pause();
		from = performance.now();
	}
}
