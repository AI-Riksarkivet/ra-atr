import type { PictureAnswer, PictureJob } from './picture-decode.ts';

/** Decode a still's bytes, wherever this runs. */
export async function answerTo(id: number, { bytes, options }: PictureJob): Promise<PictureAnswer> {
	try {
		return { id, bitmap: await createImageBitmap(bytes, options), error: null };
	} catch (error) {
		return { id, bitmap: null, error: String(error) };
	}
}
