/** What the search page keeps of a word that is being replaced: it stays while the person looks at a page, and comes back. */
import type { Volume } from '#lib/library/library.svelte.ts';
import { find } from './find.svelte.ts';

class Replace {
	isOpen = $state(false);
	/** What is to stand there instead. */
	typed = $state('');
	/** Only places with the capitals of the search. */
	isCaseKept = $state(false);
	/** The word is replaced in every text that is read from now on, too. */
	isAlways = $state(false);
	/** The page stands beside the places: only when the person wants to see more than the word. */
	isPageOpen = $state(false);
	/** The place that the person is at, by its key: that is shown on the page. */
	shown = $state<string | null>(null);
	/** What the person has picked, and among the places of what. */
	picks = $state.raw<{ of: string; keys: ReadonlySet<string> } | null>(null);

	/** In one volume at a time: one Undo takes all of it back. */
	open(volume: Volume): void {
		find.within = volume.id;
		this.isOpen = true;
	}

	close(): void {
		this.isOpen = this.isPageOpen = this.isCaseKept = this.isAlways = false;
		this.shown = this.picks = null;
		this.typed = '';
	}
}

export const replace = new Replace();
