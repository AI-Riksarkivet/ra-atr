import { untrack } from 'svelte';

interface Scrolled extends Pick<Element, 'scrollTop' | 'addEventListener' | 'removeEventListener'> {
	scrollTo: (to: ScrollToOptions) => void;
}

/**
 * Called as a component is made: what it scrolls begins at its top again whenever that is about something else. This is
 * done before the new content stands there, so that what is chosen in it can be brought into view after that.
 *
 * Only what has left its top is scrolled. To be scrolled, or asked where it stands, makes the browser lay out the page
 * at once, and it has to do that again for the new content.
 */
export function beginAtTop(
	about: () => unknown,
	/** What `bind:this` gives: undefined before the element is there, and null once it has gone. */
	scrolled: () => readonly (Scrolled | null | undefined)[],
): void {
	const away = new Set<Scrolled>();
	$effect(() => {
		const lists = scrolled().filter((list) => !!list);
		const follow = lists.map((list) => () => {
			if (list.scrollTop > 0) away.add(list);
			else away.delete(list);
		});
		lists.forEach((list, i) => list.addEventListener('scroll', follow[i], { passive: true }));
		return () =>
			lists.forEach((list, i) => {
				list.removeEventListener('scroll', follow[i]);
				away.delete(list);
			});
	});
	$effect.pre(() => {
		void about();
		untrack(() => {
			for (const list of away) list.scrollTo({ top: 0, behavior: 'instant' });
			away.clear();
		});
	});
}
