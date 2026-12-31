/**
 * ra-atr's own: how much of the graphics card's memory a page reader may take for the sake of speed.
 *
 * Between two steps the runtime keeps the buffers that it has worked in, so that the next step finds some of the right
 * size. The pages of a volume all differ in size, so more and more of them gather. Without them the same text is read
 * in a third less memory, but on a fast card a page takes about a third longer.
 */

/** As the runtime calls it: used buffers sorted by size and kept, or let go of after the next run. */
export type BuffersKept = 'bucket' | 'lazyRelease';

/** So many bytes a page reader takes at the most, with all weights on the card and the used buffers kept. */
export const AMPLE = 6e9;

export async function buffersToKeep(hasRoomFor: (bytes: number) => Promise<boolean>): Promise<BuffersKept> {
	return (await hasRoomFor(AMPLE)) ? 'bucket' : 'lazyRelease';
}
