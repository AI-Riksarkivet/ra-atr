/**
 * Everything that the app keeps on this computer goes, once a person has said so. A running app holds its files open and
 * would write some of it anew, so the window is loaded again, and removes it before the app has started: it does not start
 * then, and `Cleared.svelte` is all there is to be seen. The other windows let go of what they have, and show the same.
 */
import { resolve } from '$app/paths';
import { keep, keepNothing, recall, thisVisit } from '#lib/kept.ts';
import { faultOf } from '#lib/log/note.ts';
import { library } from '#lib/library/library.svelte.ts';
import { signed } from '#lib/private-space.ts';
import { emptyVisit, removeAll } from '#lib/remove-all.ts';

/** What a window is to do once it is loaded again. In the window's own storage, so that no link can ask for it. */
const NEXT = 'ra-atr-clear-out';
const NAME = 'ra-atr-cleared';

/** `waits`: another window has something open still, as one of an earlier version of the app. */
type Phase = 'removing' | 'waits' | 'done' | 'failed';

class ClearOut {
	/** Null in a window that is as always. */
	phase = $state<Phase | null>(null);
	/** What came in the way. */
	why = $state('');
	#others: BroadcastChannel | null = null;

	/** To be called before anything of the app has started. Whether it is not to start. */
	begin(): boolean {
		const next = recall(NEXT, thisVisit);
		if (next === null) {
			if (!('BroadcastChannel' in globalThis)) return false;
			this.#others = new BroadcastChannel(NAME);
			// Only the window where it was asked for removes: this one may hear of it much later, when there are new things.
			this.#others.onmessage = () => leave('show');
			return false;
		}
		// At once: a window that is brought back another day is not to do it again.
		keep(NEXT, undefined, thisVisit);
		if (next === 'remove') void this.remove();
		else {
			emptyVisit();
			this.phase = 'done';
		}
		return true;
	}

	/** Once the person has said so. */
	start(): void {
		this.#others?.postMessage(null);
		leave('remove');
	}

	async remove(): Promise<void> {
		this.phase = 'removing';
		try {
			await removeAll(() => (this.phase = 'waits'));
			emptyVisit();
			this.phase = 'done';
		} catch (error) {
			this.why = faultOf(error).message;
			this.phase = 'failed';
		}
	}
}

/** Load the window anew, and keep nothing on the way. */
function leave(next: 'remove' | 'show'): void {
	keep(NEXT, next, thisVisit);
	library.letGo();
	keepNothing();
	// The person has been asked already.
	addEventListener('beforeunload', (event) => event.stopImmediatePropagation(), { capture: true });
	location.replace(signed(resolve('/')));
}

export const clearOut = new ClearOut();
