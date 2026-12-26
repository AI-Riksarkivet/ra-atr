/** A picture in grey, as a browser has it: with a canvas. */
import type { Gray } from './ink.ts';

/** Rows taken from the picture at a time: a scan's colours at once would be hundreds of megabytes. */
const BAND = 512;

export async function grayOf(picture: Blob): Promise<Gray> {
	const bitmap = await createImageBitmap(picture);
	const { width, height } = bitmap;
	const data = new Uint8Array(width * height);
	const context = new OffscreenCanvas(width, BAND).getContext('2d', { willReadFrequently: true })!;
	context.fillStyle = 'white';
	for (let top = 0; top < height; top += BAND) {
		context.fillRect(0, 0, width, BAND);
		context.drawImage(bitmap, 0, -top);
		const rows = Math.min(BAND, height - top);
		const { data: rgba } = context.getImageData(0, 0, width, rows);
		for (let i = 0, at = 0, to = top * width; i < width * rows; i++, at += 4)
			data[to + i] = (rgba[at]! * 77 + rgba[at + 1]! * 150 + rgba[at + 2]! * 29) >> 8;
	}
	bitmap.close();
	return { data, width, height };
}
