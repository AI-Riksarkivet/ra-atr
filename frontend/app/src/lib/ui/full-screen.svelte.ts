/** The whole screen for the app, without the browser round it. */
import { createSubscriber } from 'svelte/reactivity';
import { on } from 'svelte/events';

class FullScreen {
	#changes = createSubscriber((update) => on(document, 'fullscreenchange', update));

	/** Not every browser gives it to a page. */
	get isThere(): boolean {
		return document.fullscreenEnabled;
	}

	get isOn(): boolean {
		this.#changes();
		return document.fullscreenElement !== null;
	}

	/** It is the document that fills the screen: menus and tips are in it. */
	turn(): void {
		if (document.fullscreenElement) void document.exitFullscreen();
		else void document.documentElement.requestFullscreen();
	}
}

export const fullScreen = new FullScreen();
