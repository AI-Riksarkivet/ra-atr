/**
 * ra-atr: what a page needs before the model sees it: the picture decoded, scaled down where it is too large for the
 * card, and cut into the model's patches. It takes about half a second of the processor and nothing of the graphics
 * card, so it can be done for the next page while this one is read (`ahead.ts`).
 *
 * `decodeImage` and `scaleToSide` are upstream's, from its `reader.worker.ts`.
 */
import { preprocess, resizeBilinear, type Page } from '@ra-atr/reading/preprocess';

export interface Prepared {
	page: Page;
	/** The picture's own size. */
	width: number;
	height: number;
	/** The size that the model is given: the picture's, unless it was scaled down. */
	readWidth: number;
	readHeight: number;
}

/** Make the picture ready for the model, its longer side at most `maxSide` pixels; 0: as it is. */
export async function prepare(image: Blob, maxSide = 0): Promise<Prepared> {
	const { width, height, data } = await decodeImage(image);
	const given = scaleToSide({ data, width, height }, maxSide);
	const page = preprocess(given.data, given.width, given.height, 4);
	return { page, width, height, readWidth: given.width, readHeight: given.height };
}

/** The image's pixels as stored: no colour management, no alpha premultiplication. */
async function decodeImage(image: Blob): Promise<ImageData> {
	const bitmap = await createImageBitmap(image, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
	try {
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		const context = canvas.getContext('2d', { willReadFrequently: true });
		if (!context) throw new Error('This browser gave no 2D canvas in the worker.');
		context.drawImage(bitmap, 0, 0);
		return context.getImageData(0, 0, bitmap.width, bitmap.height);
	} finally {
		bitmap.close();
	}
}

interface Decoded {
	data: Uint8ClampedArray | Uint8Array;
	width: number;
	height: number;
}

/** The image scaled down so that its longer side is at most `maxSide` pixels (Pillow's bilinear), or itself. */
function scaleToSide(pixels: Decoded, maxSide: number): Decoded {
	const longer = Math.max(pixels.width, pixels.height);
	if (!(maxSide > 0) || longer <= maxSide) return pixels;
	const width = Math.max(1, Math.round((pixels.width * maxSide) / longer));
	const height = Math.max(1, Math.round((pixels.height * maxSide) / longer));
	// Three channels come back; the fourth is filled in so that the rest sees the same layout.
	const rgb = resizeBilinear(pixels.data, pixels.width, pixels.height, 4, width, height);
	const data = new Uint8Array(width * height * 4);
	for (let i = 0, j = 0; j < rgb.length; i += 4, j += 3) {
		data[i] = rgb[j]!;
		data[i + 1] = rgb[j + 1]!;
		data[i + 2] = rgb[j + 2]!;
		data[i + 3] = 255;
	}
	return { data, width, height };
}
