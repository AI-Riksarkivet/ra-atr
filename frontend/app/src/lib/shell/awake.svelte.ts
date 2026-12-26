/**
 * Keeps the computer from falling asleep, and a tab that nobody looks at from being put to sleep. A browser does the first
 * only for a window that can be seen, in Safari only once something in it was pressed, and never inside a page that does
 * not pass the right on, as those of huggingface.co. https://developer.mozilla.org/docs/Web/API/Screen_Wake_Lock_API
 */
import { keep, recall } from '#lib/kept.ts';

const KEY = 'ra-atr-awake';

/** Why the computer cannot be kept awake: the page that the app is shown in does not let it, or the browser does not. */
export type Bar = 'framed' | 'barred';

class Awake {
	#wanted = $state(recall(KEY) !== 'no');
	#lock = $state.raw<WakeLockSentinel | null>(null);
	#bar = $state.raw<Bar | null>(null);

	constructor() {
		void barTo().then((bar) => (this.#bar = bar));
	}

	/** The person wants it to stay awake while the app works. */
	get wanted(): boolean {
		return this.#wanted;
	}
	set wanted(wanted: boolean) {
		this.#wanted = wanted;
		keep(KEY, wanted ? undefined : 'no');
	}

	/** Null as long as nothing is known to be in the way. */
	get bar(): Bar | null {
		return this.#bar;
	}

	/** It is kept awake now. */
	get isOn(): boolean {
		return this.#lock !== null;
	}

	/** Keep it awake until the returned function is called. */
	hold(): () => void {
		const over = new AbortController();
		const { signal } = over;
		let isAsking = false;
		const ask = async (): Promise<void> => {
			if (isAsking || this.#lock || this.#bar || document.hidden) return;
			isAsking = true;
			const lock = await navigator.wakeLock?.request('screen').catch(() => null);
			isAsking = false;
			if (signal.aborted) return void lock?.release();
			this.#lock = lock ?? null;
			lock?.addEventListener('release', () => {
				if (this.#lock === lock) this.#lock = null;
			});
		};
		void ask();
		// It is gone once the window was out of sight, and may have been refused because nothing was pressed.
		for (const event of ['visibilitychange', 'click', 'keydown'])
			document.addEventListener(event, ask, { signal });
		return () => {
			over.abort();
			void this.#lock?.release();
			this.#lock = null;
		};
	}
}

async function barTo(): Promise<Bar | null> {
	if (!navigator.wakeLock) return 'barred';
	const name = 'screen-wake-lock' as PermissionName;
	// A browser that does not know the name has nothing against it.
	const leave = await navigator.permissions?.query({ name }).catch(() => null);
	if (leave?.state !== 'denied') return null;
	return globalThis.parent === globalThis.self ? 'barred' : 'framed';
}

/**
 * Have a tab work on while nobody looks at it, until the returned function is called. To save energy Chrome freezes those
 * that have been out of sight for some minutes, but none that holds a lock.
 * https://developer.chrome.com/blog/freezing-on-energy-saver
 */
export function workOn(): () => void {
	const { promise: isOver, resolve: end } = Promise.withResolvers<void>();
	void navigator.locks?.request('ra-atr-works', { mode: 'shared' }, () => isOver);
	return end;
}

export const awake = new Awake();
