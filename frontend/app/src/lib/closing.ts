/**
 * Whether the window is about to be gone. A browser breaks its connections off some moments before: to who reads from one
 * it looks as if the server had ended its answer, and there is time enough left to note that down.
 */

/** Longer than a window is still there after its connections. */
const MOMENTS = 1000;

let isClosing = false;
globalThis.addEventListener?.('beforeunload', () => (isClosing = true));

/**
 * Comes once it is known that the window stays: at once, but where it was about to close. Then what has ended meanwhile
 * says nothing, and if the window does close this never comes. `signal`: the person's own, who is not kept waiting.
 */
export async function windowStays(signal?: AbortSignal): Promise<void> {
	if (!isClosing || signal?.aborted) return;
	await new Promise((resolve) => setTimeout(resolve, MOMENTS));
	isClosing = false;
}
