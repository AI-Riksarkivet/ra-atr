/** Which rows of a list a person can see now. */
import type { Attachment } from 'svelte/attachments';
import { SvelteSet } from 'svelte/reactivity';

export class InView {
	readonly #here = new SvelteSet<string>();
	readonly #ids = new WeakMap<Element, string>();
	#watcher: IntersectionObserver | undefined;

	has(id: string): boolean {
		return this.#here.has(id);
	}

	/** Goes on the row of that id. */
	row =
		(id: string): Attachment =>
		(row) => {
			this.#watcher ??= new IntersectionObserver((seen) => {
				for (const { target, isIntersecting } of seen)
					this.#here[isIntersecting ? 'add' : 'delete'](this.#ids.get(target)!);
			});
			this.#ids.set(row, id);
			this.#watcher.observe(row);
			return () => {
				this.#watcher?.unobserve(row);
				this.#here.delete(id);
			};
		};
}
