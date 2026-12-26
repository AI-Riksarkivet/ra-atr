/**
 * Tells a person who works in another window that a reading is done, or has to wait. A browser shows a page's
 * notifications only once the person has let it, asks them about it only when something was pressed, and lets no page do
 * it that is shown inside another site's.
 * https://developer.mozilla.org/docs/Web/API/Notification/requestPermission_static
 */
import { t } from '#lib/i18n.svelte.ts';
import { keep, recall } from '#lib/kept.ts';
import { askToNotify, mayNotify, notify, watchLeave, type Notice } from '#lib/notify.ts';

const KEY = 'ra-atr-bell';

/**
 * Why it cannot ring: the page that the app is shown in does not let it, the browser has no notifications for it, or the
 * person or their browser has said no.
 */
export type Mute = 'framed' | 'barred' | 'denied';

class Bell {
	#wanted = $state(recall(KEY) === 'yes');
	#leave = $state.raw(mayNotify());
	/** Takes away what it has shown last. */
	#hush = (): void => {};

	constructor() {
		void watchLeave(() => (this.#leave = mayNotify()));
	}

	/** Null as long as nothing is known to be in the way. */
	get mute(): Mute | null {
		if (this.#leave === null) return 'barred';
		if (this.#leave !== 'denied') return null;
		return globalThis.parent === globalThis.self ? 'denied' : 'framed';
	}

	/** The person wants to be told, and may be. */
	get isOn(): boolean {
		return this.#wanted && this.#leave === 'granted';
	}

	/** Turned on, it shows at once how it will tell them. It stays off where the browser does not let it. */
	async turn(on: boolean): Promise<void> {
		if (on && this.#leave === 'default') this.#leave = await askToNotify();
		const isOn = on && this.#leave === 'granted';
		// First: a browser that throws here, as Chrome on Android does, would throw each time.
		if (isOn) this.#show({ title: t('bell.sample') });
		this.#wanted = isOn;
		keep(KEY, isOn ? 'yes' : undefined);
	}

	/** Tell them, unless they are at this window, which says it as well. The returned function takes it back. */
	ring(notice: Notice): () => void {
		if (!this.isOn || document.hasFocus()) return () => {};
		const hush = this.#show(notice);
		addEventListener('focus', hush, { once: true });
		return hush;
	}

	/** In the place of the last one. */
	#show(notice: Notice): () => void {
		this.#hush();
		this.#hush = notify(notice);
		return this.#hush;
	}
}

export const bell = new Bell();
