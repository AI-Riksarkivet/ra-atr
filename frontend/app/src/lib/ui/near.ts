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

	/** Whether the row has been within a screen of the view, or is. */
	has(id: string): boolean {
		return this.#come.has(id);
	}

	/** Whether it is within a screen of the view now. */
	isHere(id: string): boolean {
		return this.#here.has(id);
	}

	/** Goes on every row, an `li` whose `data-scan` is its id. What stands around their `ul` scrolls them. */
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
			{ root: row.closest('ul')!.parentElement, rootMargin: '100% 0px' },
		);
		this.#watcher.observe(row);
		return () => {
			this.#watcher?.unobserve(row);
			this.#come.delete(id);
			this.#here.delete(id);
		};
	};
}
