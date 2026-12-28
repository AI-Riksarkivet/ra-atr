/** So many are seen to at a time: most of it is waiting for the browser, or for the computer. */
const LANES = 8;

/** Do the same for each of them, some at a time; done with the last one, and rejects with the first that fails. */
export async function inLanes<T>(
	all: readonly T[],
	work: (each: T, i: number) => Promise<void>,
): Promise<void> {
	const waiting = all.entries();
	const lane = async (): Promise<void> => {
		for (const [i, each] of waiting) await work(each, i);
	};
	await Promise.all(Array.from({ length: LANES }, lane));
}
