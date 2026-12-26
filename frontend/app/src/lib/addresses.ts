/** Where things are in the app. The address says what is open, so that Back, a bookmark and a shared link work. */
import type { ImageDocument } from '#lib/types.ts';

/** A volume's pages, side by side; for `resolve`. */
export const volumePath = (volumeId: string) =>
	`/viewer?volume=${encodeURIComponent(volumeId)}` as const;

/** One of them open; for `resolve`. */
export const pagePath = ({ volumeId, id }: Pick<ImageDocument, 'volumeId' | 'id'>) =>
	`${volumePath(volumeId)}&page=${id.slice(volumeId.length + 1)}` as const;
