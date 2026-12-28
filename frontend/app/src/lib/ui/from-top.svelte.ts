import { untrack } from 'svelte';

/**
 * Called as a component is made: what it scrolls begins at its top again whenever that is about something else. This is
 * done before the new content stands there, so that what is chosen in it can be brought into view after that.
 */
export function beginAtTop(
	about: () => unknown,
	scrolled: () => readonly (Pick<Element, 'scrollTo'> | undefined)[],
): void {
	$effect.pre(() => {
		void about();
		untrack(() => {
			for (const each of scrolled()) each?.scrollTo({ top: 0, behavior: 'instant' });
		});
	});
}
