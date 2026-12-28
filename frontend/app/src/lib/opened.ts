/** What the address has open: a volume, and a page of it where one is shown alone. */
import { SvelteMap } from 'svelte/reactivity';
import { page as visited } from '$app/state';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';

/** The page that was open last, for each volume. */
const last = new SvelteMap<string, string>();

export const opened = {
	/** What a person looks at, whatever they search for in it: another one once they have gone elsewhere. */
	get place(): string {
		return [visited.url.pathname, this.volumeId, this.pageName].join(' ');
	},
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
	/**
	 * The page that is shown alone: the volume's only one, or the one in the address; its scan's first one where that has
	 * been made into other pages since.
	 */
	get page(): ImageDocument | undefined {
		const { volume, pageName } = this;
		if (volume?.pages.length === 1) return volume.pages[0];
		if (!volume || pageName === null) return undefined;
		const [scan] = pageName.split('-');
		return library.page(`${volume.id}/${pageName}`) ?? library.page(`${volume.id}/${scan}`);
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
