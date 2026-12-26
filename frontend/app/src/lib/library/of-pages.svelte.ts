/** What is known of pages in this visit, and is gone with them: a volume that is opened again has new ones. */
import type { ImageDocument } from '#lib/types.ts';

export class OfPages<Known extends object> {
	#of = new WeakMap<ImageDocument, Known>();
	/** Nobody is told of what is new in a WeakMap: who asks it depends on this. */
	#changes = $state(0);

	get(page: ImageDocument): Known | undefined {
		void this.#changes;
		return this.#of.get(page);
	}

	set(page: ImageDocument, known: Known): void {
		this.#of.set(page, known);
		this.#changes++;
	}

	delete(page: ImageDocument): void {
		if (this.#of.delete(page)) this.#changes++;
	}
}
