/** Has names looked for on many pages of a volume, one after the other. It goes on while the person is elsewhere in the app. */
import { timeLeft } from '#lib/engine/time-left.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { suggestions } from './suggestions.svelte.ts';
import type { TaggerFailure } from '../../worker-tagger.ts';

export interface Run {
	readonly volume: Volume;
	readonly page: ImageDocument;
	/** Which page it is at, and of how many. */
	readonly at: number;
	readonly of: number;
	/** In milliseconds; null as long as nobody can know. */
	readonly left: number | null;
}

/** The pages with a text to look in, which is not being written just now. */
const withText = (pages: readonly ImageDocument[]): ImageDocument[] =>
	pages.filter((page) => page.lines.length > 0 && !reading.pages.includes(page));

class TagRun {
	#now = $state.raw<Run | null>(null);
	/** Why the last one ended before its last page, and in which volume. */
	#failed = $state.raw<{ volume: Volume; why: TaggerFailure } | null>(null);

	get now(): Run | null {
		return this.#now;
	}

	/** The model could not be had, or did not run. */
	failedIn = (volume: Volume): TaggerFailure | null =>
		this.#failed?.volume === volume ? this.#failed.why : null;

	/** Those of the pages where these kinds are still to be looked for. */
	pagesFor = (pages: readonly ImageDocument[], kinds: readonly string[]): ImageDocument[] =>
		withText(pages).filter((page) => !suggestions.hasLooked(page, kinds));

	/** Whether there is any text to look in. */
	hasText = (pages: readonly ImageDocument[]): boolean => withText(pages).length > 0;

	async start(
		volume: Volume,
		pages: readonly ImageDocument[],
		kinds: readonly string[],
	): Promise<void> {
		if (this.#now) return;
		this.#failed = null;
		const all = this.pagesFor(pages, kinds);
		const took: number[] = [];
		let mine: Run | null = null;
		for (const [i, page] of all.entries()) {
			// It was stopped, or the volume was closed.
			if (this.#now !== mine) return;
			if (library.volume(volume.id) !== volume) break;
			if (library.page(page.id) !== page || reading.pages.includes(page)) continue;
			mine = {
				volume,
				page,
				at: i + 1,
				of: all.length,
				left: timeLeft(took, all.length - i - 1, 0),
			};
			this.#now = mine;
			const began = performance.now();
			await suggestions.ask(page, kinds);
			took.push(performance.now() - began);
			const answer = suggestions.of(page);
			if (answer !== 'away' && answer !== 'broken') continue;
			if (this.#now === mine) this.#failed = { volume, why: answer };
			break;
		}
		if (this.#now === mine) this.#now = null;
	}

	/** What was found by then stays. */
	stop(): void {
		this.#now = null;
	}
}

export const tagRun = new TagRun();
