/**
 * Which rows of a long list have come near the view. The others keep their place and have nothing in them until they do:
 * a volume can have a thousand pages, and who comes back to page 900 should not wait for all the ones before it.
 */
import type { Attachment } from 'svelte/attachments';

/** By the rows' ids. In an object each hears of itself alone; in a set, all that are not in it hear of each new one. */
type Rows = Record<string, boolean | undefined>;

export class Near {
	readonly #come = $state<Rows>({});
	readonly #here = $state<Rows>({});
	#watcher: IntersectionObserver | undefined;
	/** How many rows it watches. */
	#rows = 0;

	/** `list`: what the rows stand in. Its parent scrolls them. */
	constructor(readonly list = 'ul') {}

	/** Whether the row has been within a screen of the view, or is. */
	has(id: string): boolean {
		return this.#come[id] ?? false;
	}

	/** Whether it is within a screen of the view now. */
	isHere(id: string): boolean {
		return this.#here[id] ?? false;
	}

	/** Treats the row as if it had come near: the keyboard goes to it at once. */
	bring(id: string): void {
		this.#come[id] = true;
	}

	/** Goes on every row. Its `data-scan` is its id. */
	readonly row: Attachment<HTMLElement> = (row) => {
		const id = row.dataset.scan!;
		this.#watcher ??= new IntersectionObserver(
			(seen) => {
				for (const { target, isIntersecting } of seen) {
					const id = (target as HTMLElement).dataset.scan!;
					if (isIntersecting) this.#come[id] = true;
					this.#here[id] = isIntersecting;
				}
			},
			{ root: row.closest(this.list)!.parentElement, rootMargin: '100% 0px' },
		);
		this.#watcher.observe(row);
		this.#rows++;
		return () => {
			this.#watcher?.unobserve(row);
			// It watches in what scrolled them. When they are all gone, that may be gone, too.
			if (--this.#rows === 0) this.#watcher = undefined;
			this.#come[id] = this.#here[id] = false;
		};
	};
}
