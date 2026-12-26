/** Something that a reading needs and that is away: since when, and that it is tried again by itself. */
import { pause, waitAfter } from './pause.ts';

export class Absence {
	/** In milliseconds, as `Date.now` tells them. */
	readonly since = Date.now();
	#tries = 0;
	/** What ends the wait before it is tried again; null while it is tried. */
	#wait = $state.raw<AbortController | null>(null);
	#isOver = false;

	/** It is being tried again now. */
	get isTried(): boolean {
		return this.#wait === null;
	}

	/** It was not there: leave it alone for a while, for longer each time. False where the absence has ended meanwhile. */
	async wait(): Promise<boolean> {
		if (this.#isOver) return false;
		this.#wait = new AbortController();
		await pause(waitAfter(++this.#tries), this.#wait.signal);
		this.#wait = null;
		return !this.#isOver;
	}

	/** Have it tried again at once. */
	tryNow(): void {
		this.#wait?.abort();
	}

	/** It is there again, or nobody waits for it any more. */
	end(): void {
		this.#isOver = true;
		this.tryNow();
	}
}
