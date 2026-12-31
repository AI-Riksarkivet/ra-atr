/** Where in Riksarkivet's holdings a person is, for as long as the window is open: so they come back to where they were. */
import { ALL_HOLDINGS, holdingsIn, type Holding } from '@ra-atr/reading';
import { getLocale } from '#lib/i18n.svelte.ts';
import { note } from '#lib/log/note.ts';

export interface Step {
	id: string;
	/** Unset for the first one, which is all of them. */
	name?: string;
}

class LookedThrough {
	isOpen = $state(false);
	/** From all of the holdings to the list that is shown. */
	path = $state.raw<readonly Step[]>([{ id: ALL_HOLDINGS }]);
	readonly #lists = new Map<string, Promise<Holding[] | null>>();

	get here(): Step {
		return this.path.at(-1)!;
	}

	goInto({ id, name }: Step): void {
		this.path = [...this.path, { id, name }];
	}

	/** Back to that step. */
	goBackTo(step: number): void {
		this.path = this.path.slice(0, step + 1);
	}

	/** What is in the list; null where the archive does not answer. It is asked once, and again after that. */
	listOf({ id }: Step): Promise<Holding[] | null> {
		const known = this.#lists.get(id);
		if (known) return known;
		const list = holdingsIn(id, getLocale()).catch((error: unknown) => {
			this.#lists.delete(id);
			note('warning', 'archive.open', 'A list of the archive could not be had', { error });
			return null;
		});
		this.#lists.set(id, list);
		return list;
	}
}

export const lookedThrough = new LookedThrough();
