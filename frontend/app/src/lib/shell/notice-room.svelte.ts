/** What the passing notices make room for. */
import { createSubscriber } from 'svelte/reactivity';

/** How high the notice is that stays (`EngineNotice`), in pixels and with its distance: the passing ones come above it. */
export const noticeRoom = $state({ taken: 0 });

/** For a notice that stays until it is answered: it cannot be seen while something else lies over the page. */
export const BEHIND = 'in-[body:has([role=menu],[role=dialog],[role=alertdialog])]:invisible';

const WINDOW = 'body > :is([data-dialog-content], [data-alert-dialog-content])';
const AT_THE_SIDE = '[data-slot="sheet-content"]';

/** Windows are put right into the body, and taken out of it once they are closed. */
const windows = createSubscriber((update) => {
	const seen = new MutationObserver(update);
	seen.observe(document.body, { childList: true });
	return () => seen.disconnect();
});

/** Whether a window lies over the page. In a small one, the buttons at its foot are where the notices are otherwise. */
export function windowOver(): 'in the middle' | 'at the side' | null {
	windows();
	if (document.querySelector(`${WINDOW}:not(${AT_THE_SIDE})`)) return 'in the middle';
	return document.querySelector(AT_THE_SIDE) ? 'at the side' : null;
}

/**
 * How far the notices are from the right and from the bottom: in the corner, above the foot of a window at the side, or
 * above one in the middle. The variables are the toaster's own. Its `position` would do the last as well, but by taking
 * the notices away and putting others there, whose time begins anew and which a screen reader says once more.
 */
export function noticePlace(over: ReturnType<typeof windowOver>): {
	right: string;
	bottom: string;
} {
	if (over === 'in the middle')
		return {
			right: 'calc(50% - var(--width) / 2)',
			bottom: 'calc(100% - var(--front-toast-height) - 0.75rem)',
		};
	return { right: '1.5rem', bottom: over ? '4.75rem' : `calc(2.75rem + ${noticeRoom.taken}px)` };
}
