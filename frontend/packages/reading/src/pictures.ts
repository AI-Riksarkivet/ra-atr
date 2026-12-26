/**
 * What is done with a picture before a server is asked about it. A browser does it on a canvas, and a program outside of
 * one in its own way: whoever asks brings it along.
 */
import type { Size } from '@ra-atr/document';

export interface Pictures {
	/** Its size in pixels, the right way up; null for a file that is no picture here. */
	sizeOf(picture: Blob): Promise<Size | null>;
	/**
	 * The picture upright, as a JPEG whose longer side is at most `limit`; its size, and that of the `full` picture. The
	 * quality is 0 to 1.
	 */
	smaller(
		picture: Blob,
		limit: number,
		how: { quality: number },
	): Promise<{ picture: Blob; size: Size; full: Size }>;
	/** The picture with its pixels as it is seen: a camera may only say in a note how it is to be turned. */
	upright(picture: Blob): Promise<Blob>;
}
