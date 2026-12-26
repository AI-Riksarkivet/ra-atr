/** What the address has open: a volume, and a page of it where one is shown alone. */
import { SvelteMap } from 'svelte/reactivity';
import { page as visited } from '$app/state';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';

/** The page that was open last, for each volume. */
const last = new SvelteMap<string, string>();

export const opened = {
	/** The id in the address, also of a volume that is not open yet. */
	get volumeId(): string | null {
		return visited.url.searchParams.get('volume');
	},
	get volume(): Volume | undefined {
		return this.volumeId === null ? undefined : library.volume(this.volumeId);
	},
	/** What the address calls the page, also of one that the volume does not have; null where it names none. */
	get pageName(): string | null {
		return visited.url.searchParams.get('page');
	},
	/** The page in the address; its scan's first one where that has been made into other pages since. */
	get page(): ImageDocument | undefined {
		const page = this.pageName;
		if (page === null || this.volumeId === null) return undefined;
		const [scan] = page.split('-');
		return library.page(`${this.volumeId}/${page}`) ?? library.page(`${this.volumeId}/${scan}`);
	},

	/** The page is open now: it is the one to come back to from the volume's gallery. */
	remember({ volumeId, id }: ImageDocument): void {
		last.set(volumeId, id);
	},
	/** The page of the volume that was open last; undefined where none was. */
	lastOf(volume: Volume): ImageDocument | undefined {
		return library.page(last.get(volume.id) ?? '');
	},
};
