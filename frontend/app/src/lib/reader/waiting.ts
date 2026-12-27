/**
 * ra-atr's own: how the reader waits for the graphics card.
 *
 * What is written to a buffer of the card lies in a memory between them until the card has taken it over. It is part of
 * the computer's own where the card has none, and small elsewhere: 256 MB with many cards under Linux, where Firefox
 * gives a card up when it is full. So whoever brings a model's weights waits now and then until they have arrived.
 *
 * A browser looks only now and then whether the card is done with something. Firefox does so every 100 ms (Firefox 162;
 * Chromium 151 tells within 2 ms), and whoever waits for the card waits as long: the encoder after each of its steps,
 * the decoder with every call. But it looks also whenever the card is given something to do. So as long as the reader
 * waits there, the card is given nothing, again and again.
 */

type Queue = Pick<GPUQueue, 'submit' | 'onSubmittedWorkDone'>;

/** Until the card has taken over what was written to its buffers, and has done what it was given. */
export function settled(queue: Queue): Promise<undefined> {
	// What was written goes on its way with the next work.
	queue.submit([]);
	return queue.onSubmittedWorkDone();
}

/** A browser that needs more milliseconds than this to tell of nothing tells late. */
const LATE = 30;
/** So many milliseconds lie between two askings: a timer that starts itself anew cannot go faster. */
const EVERY = 4;

export async function tellsLate(queue: Queue): Promise<boolean> {
	// The card may have to wake up for the first, or be at work for somebody else.
	for (let tries = 0; tries < 3; tries++) {
		const asked = performance.now();
		await settled(queue);
		if (performance.now() - asked < LATE) return false;
	}
	return true;
}

/** What `work` comes to; as long as it takes, the browser is made to look. */
export async function lookingOften<T>(queue: Queue, work: () => Promise<T>): Promise<T> {
	const timer = setInterval(() => queue.submit([]), EVERY);
	try {
		return await work();
	} finally {
		clearInterval(timer);
	}
}
