/** A word as it stands on its page, cut out of the picture with a little of its line. */
import type { Rect, Size } from '@ra-atr/document';
import { Halves } from '@ra-atr/page-viewer/halves';

/** How large it is shown, in CSS pixels. */
export const STRIP: Size = { width: 384, height: 48 };
/** Sharp on a screen with two pixels a point, and no larger: there may be many. */
const SHARP = 2;

export interface Crop {
	src: string;
	/** Where the word stands in it, in percent. */
	word: Rect;
}

/** What of a page is shown for a word: its height and a little more, in the shape of the strip, and never past the page. */
export function stripFor(word: Rect, page: Size, { width, height }: Size = STRIP): Rect {
	const wanted = Math.max(word.h * 1.7, (word.w * 1.2 * height) / width);
	const h = Math.min(wanted, page.height, (page.width * height) / width);
	const w = (h * width) / height;
	const within = (at: number, size: number, all: number) =>
		Math.max(0, Math.min(at - size / 2, all - size));
	return {
		x: within(word.x + word.w / 2, w, page.width),
		y: within(word.y + word.h / 2, h, page.height),
		w,
		h,
	};
}

/** Cuts these words out. The picture is opened once for all of them, and let go of. */
export async function cutWords(
	picture: Blob,
	page: Size | undefined,
	words: ReadonlyMap<string, Rect>,
): Promise<Map<string, Crop>> {
	const full = await createImageBitmap(picture);
	try {
		const size = page ?? { width: full.width, height: full.height };
		const by = full.width / size.width;
		const halves = new Halves(full, full);
		const crops = new Map<string, Crop>();
		for (const [key, word] of words) {
			const { x, y, w, h } = stripFor(word, size);
			const canvas = new OffscreenCanvas(STRIP.width * SHARP, STRIP.height * SHARP);
			const context = canvas.getContext('2d')!;
			context.imageSmoothingQuality = 'high';
			const from = halves.at(Math.min(1, canvas.width / (w * by))) as ImageBitmap | OffscreenCanvas;
			const to = (by * from.width) / full.width;
			context.drawImage(from, x * to, y * to, w * to, h * to, 0, 0, canvas.width, canvas.height);
			const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
			crops.set(key, {
				src: URL.createObjectURL(blob),
				word: {
					x: (100 * (word.x - x)) / w,
					y: (100 * (word.y - y)) / h,
					w: (100 * word.w) / w,
					h: (100 * word.h) / h,
				},
			});
		}
		return crops;
	} finally {
		full.close();
	}
}

let last: Promise<unknown> = Promise.resolve();

/** One page after the other: whole scans are large, and a person scrolls past many. */
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
	const mine = last.then(work, work);
	last = mine.catch(() => undefined);
	return mine;
}
