/** What the address has open: a volume, and a page of it where one is shown alone. */
import { page as visited } from '$app/state';
import { linkedManifest } from '#lib/library/library-id.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { Visits } from '#lib/visits.ts';

// Until all of them are there, nobody knows which one is gone.
const visits = new Visits((id) => !library.restored || library.volume(id) !== undefined);

/** The page of a volume that an address calls so; of a volume with one page that page. */
export function pageCalled(volume: Volume, name: string | null): ImageDocument | undefined {
	if (volume.pages.length === 1) return volume.pages[0];
	if (name === null) return undefined;
	const [scan] = name.split('-');
	return library.page(`${volume.id}/${name}`) ?? library.page(`${volume.id}/${scan}`);
}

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
	/** Where the volume in the address can be had, of another library's: a link has that in it. */
	get manifest(): string | null {
		const address = visited.url.searchParams.get('manifest');
		return this.volumeId && address ? linkedManifest(this.volumeId, address) : null;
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
		return this.volume && pageCalled(this.volume, this.pageName);
	},

	/** The volume is open now, or this page of it: that is where to come back to. */
	remember(volume: Volume, page?: ImageDocument): void {
		visits.note(volume.id, page?.id);
	},
	/** The page of the volume that was open last; undefined where none was. */
	lastOf(volume: Volume): ImageDocument | undefined {
		return library.page(visits.of(volume.id)?.page ?? '');
	},
	/** Whether the volume has ever been open: it was not where several were opened at once. */
	wasIn: ({ id }: Volume): boolean => visits.of(id) !== undefined,
	/** The volumes, that one first that was opened last. */
	latestFirst(volumes: readonly Volume[]): Volume[] {
		const at = ({ id, addedAt }: Volume): number => Math.max(addedAt, visits.of(id)?.at ?? 0);
		return volumes.toSorted((a, b) => at(b) - at(a));
	},
};
