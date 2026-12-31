/**
 * The size of the picture that a page reader is shown: no larger than the CPU can take, and for a small part of a page
 * no smaller than the model needs.
 *
 * Without WebGPU the reader runs in WebAssembly, whose memory ends at 4 GB. The CPU pack's vision encoder
 * holds an attention matrix that grows with the square of the page's patches (the fourth power of its
 * side), so a full-size page does not fit: its read ends in the runtime's `std::bad_alloc`. Measured in
 * Chromium on the demo page (1511 x 2413 px): 5,760 patches (1536 px on the longer side) failed, 4,000
 * patches (1280 px) read to the end. The limit below keeps a margin under what was seen to work
 * (memory at 3,600 patches is about four fifths of that at 4,000).
 *
 * The WebGPU packs have no such limit of their own; the worker checks a page against the GPU's buffers
 * where a pack needs it (`PageTooLarge`).
 */
import {
	gridOf,
	PATCH,
	resizeTarget,
	TARGET_HEIGHT,
	TARGET_WIDTH,
} from '@ra-atr/reading/preprocess';
import type { Rect, Size } from './types';

export const CPU_MAX_PATCHES = 3600;

/**
 * The longer side, a multiple of 16 px, to scale a `width` x `height` image down to so that the model sees
 * at most `maxPatches` patches. 0: the image fits as it is. The rounding is the worker's (`scaleToSide`).
 */
export function sideWithin(width: number, height: number, maxPatches: number): number {
	const patches = (w: number, h: number) => {
		const { rows, cols } = gridOf(w, h);
		return rows * cols;
	};
	if (patches(width, height) <= maxPatches) return 0;
	const longer = Math.max(width, height);
	for (let side = Math.floor(Math.min(longer, 2048) / 16) * 16; side > 16; side -= 16) {
		const w = Math.max(1, Math.round((width * side) / longer));
		const h = Math.max(1, Math.round((height * side) / longer));
		if (patches(w, h) <= maxPatches) return side;
	}
	return 16;
}

/** How much of the page is shown round a part of it, as shares of the page's height: two or three lines, and a word. */
const [LINES, WORD] = [0.03, 0.015];

/**
 * A part of a page with a little of the page round it. A line that the frame cuts through is half letters to the model,
 * and it guesses at them; of a few lines alone it does not always see where they end, and writes on. What it reads beside
 * the part is left out afterwards (`inside`).
 */
export function withSome(part: Rect, page: Size): Rect {
	const [across, down] = [Math.round(WORD * page.height), Math.round(LINES * page.height)];
	const [x, y] = [Math.max(0, part.x - across), Math.max(0, part.y - down)];
	return {
		x,
		y,
		w: Math.min(page.width, part.x + part.w + across) - x,
		h: Math.min(page.height, part.y + part.h + down) - y,
	};
}

/** How many pixels of a picture are one that the model sees; `side`: the longer side it was scaled down to before that. */
export function shrinkOf({ w, h }: Rect, side = Math.max(w, h)): number {
	const before = Math.max(w, h) / side;
	const [width, height] = [Math.round(w / before), Math.round(h / before)];
	return (before * width) / resizeTarget(height, width)[1];
}

/** The patches of a row come in fours. */
const FOUR = 4 * PATCH;
/** How wide a sheet of so many patches is that has a page's shape, in fours: 896 pixels. */
const PAGE_WIDE = 14;

/**
 * The blank sheet that a part of a page is shown on, in the page's pixels; the part itself where that is large enough.
 *
 * The page readers know whole pages only, and place all that they see by its share of the picture. Shown a line alone,
 * they take it for a page that the line fills from top to bottom, and often write it twice. Measured with Swemotron-HTR
 * on the letter of 1882 among the examples: of its 17 lines, each shown alone, 47 % of the characters came out wrong, and
 * six lines twice. On such a sheet it was 8 %, and none twice. Halves of ten lines went from 80 to 15 %.
 *
 * The smaller the sheet, the less it helps, and the larger, the longer the model looks at it: so it is as large as a page
 * may be for the CPU. It has the shape of a page, unless the part is wider or higher than that.
 */
export function sheetRound(part: Rect): Rect {
	const { x, y, w, h } = part;
	/** The part as the model sees it, which is no larger than a page. */
	const scale = Math.min(1, TARGET_WIDTH / w, TARGET_HEIGHT / h);
	const [fours, rows] = [Math.ceil((w * scale) / FOUR), Math.ceil((h * scale) / PATCH)];
	const most = CPU_MAX_PATCHES / 4;
	if (fours * rows >= most) return part;
	const wide = Math.max(fours, Math.min(PAGE_WIDE, Math.floor(most / rows)));
	const high = Math.max(rows, Math.floor(most / wide));
	const width = Math.max(w, Math.floor((wide * FOUR) / scale));
	const height = Math.max(h, Math.floor((high * PATCH) / scale));
	return {
		x: x - Math.round((width - w) / 2),
		y: y - Math.round((height - h) / 2),
		w: width,
		h: height,
	};
}
