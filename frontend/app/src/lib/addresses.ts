/** Where things are in the app. The address says what is open, so that Back, a bookmark and a shared link work. */
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';

/** Where the manifest of a library's volume is: a link to it opens it in a browser that has never seen it, too. */
function from(volumeId: string): string {
	const address = library.volume(volumeId)?.origin?.address;
	return address ? `&manifest=${encodeURIComponent(address)}` : '';
}

/** A volume's pages, side by side; for `resolve`. */
export const volumePath = (volumeId: string) =>
	`/viewer?volume=${encodeURIComponent(volumeId)}${from(volumeId)}` as const;

/** One of them open; for `resolve`. */
export const pagePath = ({ volumeId, id }: Pick<ImageDocument, 'volumeId' | 'id'>) =>
	`/viewer?volume=${encodeURIComponent(volumeId)}&page=${id.slice(volumeId.length + 1)}${from(volumeId)}` as const;
