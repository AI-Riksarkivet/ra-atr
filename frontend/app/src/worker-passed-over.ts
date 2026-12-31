/**
 * Says what of a page its reading passed over: how much of its height, and which parts beside other text, each of them
 * as a picture to be read by itself. It takes a tenth of a second or two, and more for the picture.
 */
import type { Rect } from '@ra-atr/document';
import { grayOf, leftBeside, passedOver, type ReadLine } from '@ra-atr/reading';
import { watchPromises } from './lib/log/faults.ts';

export interface PassedOverAsk {
	picture: Blob;
	/** Where the words are that were read, in pixels of the picture. */
	words: Rect[];
	/** The lines that they make, in shares of it. */
	lines: ReadLine[];
}
export interface PassedOverAnswer {
	/** The share of its height; null where that cannot be told. */
	share: number | null;
	/** In shares of the page. */
	parts: { part: Rect; sheet: Blob }[];
}

watchPromises();

self.addEventListener('message', async ({ data }: MessageEvent<PassedOverAsk>) => {
	const { picture, words, lines } = data;
	const answer = await grayOf(picture)
		.then(async (page) => ({
			share: passedOver(page, words),
			parts: await sheetsOf(picture, leftBeside(page, lines)),
		}))
		.catch(() => null);
	postMessage(answer satisfies PassedOverAnswer | null);
});

/**
 * Each part at its place on a sheet of the page's size with nothing else on it, in the colour of its paper. As small
 * pictures the reader is less sure of them, and writes many of their lines twice.
 */
async function sheetsOf(picture: Blob, parts: Rect[]): Promise<PassedOverAnswer['parts']> {
	if (parts.length === 0) return [];
	const page = await createImageBitmap(picture);
	const { width, height } = page;
	const sheets: PassedOverAnswer['parts'] = [];
	for (const part of parts) {
		const [x, y] = [Math.round(part.x * width), Math.round(part.y * height)];
		const [w, h] = [Math.round(part.w * width), Math.round(part.h * height)];
		const canvas = new OffscreenCanvas(width, height);
		const context = canvas.getContext('2d', { willReadFrequently: true })!;
		context.drawImage(page, x, y, w, h, x, y, w, h);
		const { data } = context.getImageData(x, y, w, h);
		context.globalCompositeOperation = 'destination-over';
		context.fillStyle = `rgb(${[0, 1, 2].map((channel) => usual(data, channel)).join(' ')})`;
		context.fillRect(0, 0, width, height);
		sheets.push({ part, sheet: await canvas.convertToBlob({ type: 'image/png' }) });
	}
	page.close();
	return sheets;
}

/** The median of a colour: more than half of a part is paper. */
function usual(data: Uint8ClampedArray, channel: number): number {
	const counts = new Uint32Array(256);
	for (let i = channel; i < data.length; i += 4) counts[data[i]!]!++;
	const half = data.length / 8;
	let seen = 0;
	return counts.findIndex((count) => (seen += count) >= half);
}
