import { flushSync } from 'svelte';
import { expect, it, vi } from 'vitest';
import { beginAtTop } from './from-top.svelte.ts';

it('a list begins at its top for each page, and stays where it is while that changes', () => {
	const scrollTo = vi.fn();
	const page = $state({ id: 1, text: 'one' });
	const lists = $state<{ scrollTo: () => void }[]>([]);
	const stop = $effect.root(() =>
		beginAtTop(
			() => page.id,
			() => [undefined, ...lists],
		),
	);
	flushSync();
	// That it is there now moves it no more than what is written in it.
	lists.push({ scrollTo });
	page.text = 'one and more';
	flushSync();
	expect(scrollTo).not.toHaveBeenCalled();
	page.id = 2;
	flushSync();
	expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'instant' });
	stop();
});
