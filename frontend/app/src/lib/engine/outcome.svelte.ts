/** What the reading of a page has come to, as a volume's views show it. */
import { scans } from '#lib/scans/scans.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { isChecked, resultOf, wantsReading, type PageResult } from './page-status.ts';

/**
 * `cover`: it is not read, nor will it be with its volume: it is a cover or a card. `checked`: it was read, and a person
 * has gone through it.
 */
export type Outcome = PageResult | 'cover' | 'checked';

/**
 * Worked out anew only when something on the page changes. Many ask, and each of all the pages of a volume, after every
 * page that was read; it takes a look at every line.
 */
class Known {
	readonly #page: ImageDocument;
	readonly result = $derived.by(() => (isChecked(this.#page) ? 'checked' : resultOf(this.#page)));
	readonly isWanted = $derived.by(() => wantsReading(this.#page));

	constructor(page: ImageDocument) {
		this.#page = page;
	}
}

const pages = new WeakMap<ImageDocument, Known>();

function knownOf(page: ImageDocument): Known {
	let known = pages.get(page);
	if (known) return known;
	// On its own: else it would stand still once the component is gone that was the first to ask.
	$effect.root(() => void (known = new Known(page)));
	pages.set(page, known!);
	return known!;
}

export function outcomeOf(page: ImageDocument): Outcome {
	const { result } = knownOf(page);
	return result === 'unread' && scans.leavesOut(page) ? 'cover' : result;
}

/** Whether reading its volume reads the page. One that was `picked` is read though it is a cover. */
export const isLeft = (page: ImageDocument, picked = false): boolean =>
	knownOf(page).isWanted && (picked || outcomeOf(page) !== 'cover');
