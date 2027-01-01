/**
 * The window in which a person types where to go, or what the app is to do: Ctrl+K opens it. The start page does not wait
 * for it. It is fetched once the browser has nothing else to do: what is typed before it is there would reach the page,
 * where a letter is a key of its own.
 */
import { pressed } from '@ra-atr/page-viewer/light';
import { EVERYWHERE } from '#lib/keys.ts';
import type Window from './GoTo.svelte';

/** What has the window to itself, and is to be answered or left first. */
const LAYER = '[role=dialog], [role=alertdialog], [role=menu]';

class GoTo {
	open = $state(false);
	typed = $state('');
	/** Null until it has been fetched. */
	window = $state.raw<typeof Window | null>(null);

	/** Fetch it when there is time. Without a connection it is asked for again when it is to be shown. */
	prepare(): void {
		const whenIdle = globalThis.requestIdleCallback ?? setTimeout;
		whenIdle(() => void this.#fetch().catch(() => {}));
	}

	async #fetch(): Promise<void> {
		this.window ??= (await import('./GoTo.svelte')).default;
	}

	async show(): Promise<void> {
		await this.#fetch();
		this.typed = '';
		this.open = true;
	}

	/** For the window's `keydown`. It works in a field as well, where no letter is written with Ctrl. */
	readonly onkeydown = (e: KeyboardEvent): void => {
		if (e.defaultPrevented || !pressed(e, EVERYWHERE.goTo)) return;
		// Else the browser's own field for addresses gets the keyboard.
		e.preventDefault();
		if (this.open) this.open = false;
		else if (!document.querySelector(LAYER)) void this.show();
	};
}

export const goTo = new GoTo();
