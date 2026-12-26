/**
 * Which rows of a long list have come near the view. The others keep their place and have nothing in them until they do:
 * a volume can have a thousand pages, and who comes back to page 900 should not wait for all the ones before it.
 */
import type { Attachment } from 'svelte/attachments';
import { SvelteSet } from 'svelte/reactivity';

export class Near {
	readonly #come = new SvelteSet<string>();
	readonly #here = new SvelteSet<string>();
	#watcher: IntersectionObserver | undefined;
	/** How many rows it watches. */
	#rows = 0;

	/** `list`: what the rows stand in. Its parent scrolls them. */
	constructor(readonly list = 'ul') {}

	/** Whether the row has been within a screen of the view, or is. */
	has(id: string): boolean {
		return this.#come.has(id);
	}

	/** Whether it is within a screen of the view now. */
	isHere(id: string): boolean {
		return this.#here.has(id);
	}

	/** Goes on every row. Its `data-scan` is its id. */
	readonly row: Attachment<HTMLElement> = (row) => {
		const id = row.dataset.scan!;
		this.#watcher ??= new IntersectionObserver(
			(seen) => {
				for (const { target, isIntersecting } of seen) {
					const id = (target as HTMLElement).dataset.scan!;
					if (isIntersecting) this.#come.add(id);
					this.#here[isIntersecting ? 'add' : 'delete'](id);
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
			this.#come.delete(id);
			this.#here.delete(id);
		};
	};
}
