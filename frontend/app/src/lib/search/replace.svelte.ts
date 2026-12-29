/** What the search page keeps of a word that is being replaced: it stays while the person looks at a page, and comes back. */
import type { pagePath, volumePath } from '#lib/addresses.ts';
import type { Volume } from '#lib/library/library.svelte.ts';
import { ALL_TEXT, asksForLines, type TextFilter } from '#lib/workspace/text-filter.ts';
import { find } from './find.svelte.ts';

/** What the search page's own filter cannot say of the one that the person came with. */
interface Rest {
	volume: string;
	only: TextFilter;
	/** The pages that it left; null: all of them. */
	pages: ReadonlySet<string> | null;
}

/** Where the person came from. */
interface From {
	path: ReturnType<typeof pagePath | typeof volumePath>;
	/** The page that was open, by its id; null: the volume's pages. */
	page: string | null;
}

class Replace {
	isOpen = $state(false);
	/** What is to stand there instead. */
	typed = $state('');
	rest = $state.raw<Rest | null>(null);
	/** Whether that holds here, too. */
	isRestKept = $state(true);
	/** Only places with the capitals of the search. */
	isCaseKept = $state(false);
	from = $state.raw<From | null>(null);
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
		this.isOpen = this.isPageOpen = this.isCaseKept = false;
		this.rest = this.from = this.shown = this.picks = null;
		this.typed = '';
	}

	/** From a search in a volume or on a page, with the filter that it had. */
	begin(
		query: string,
		volume: Volume,
		from: From,
		{ kinds, states, ...ranges }: TextFilter,
		pages: ReadonlySet<string> | null = null,
	): void {
		this.close();
		find.query = query;
		find.only = { kinds, states: states.filter((state) => state !== 'unread'), tags: [] };
		const only = { ...ALL_TEXT, ...ranges };
		if (pages || asksForLines(only)) this.rest = { volume: volume.id, only, pages };
		this.isRestKept = true;
		this.from = from;
		this.open(volume);
	}
}

export const replace = new Replace();
