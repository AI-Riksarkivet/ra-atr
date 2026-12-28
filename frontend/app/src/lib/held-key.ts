/**
 * A key that is held down comes again about thirty times a second, however long the app takes for each. On a slow
 * computer these would wait in a row, and the pages go on turning for seconds after the key was let go of. So one that
 * comes again before what the last one did is drawn is left out, here for the whole app.
 */
import { takesKeys } from '#lib/keys.ts';

let isDrawn = true;

/** For the window's `keydown`, before anything else gets it. */
export function holdBack(e: KeyboardEvent): void {
	// In a field each letter counts.
	if (takesKeys(e.target)) return;
	if (e.repeat && !isDrawn) {
		e.preventDefault();
		e.stopImmediatePropagation();
		return;
	}
	isDrawn = false;
	requestAnimationFrame(() => setTimeout(() => (isDrawn = true)));
}
