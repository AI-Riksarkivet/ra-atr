/**
 * The page size the reader can take on the CPU.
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
import { gridOf } from '@ra-atr/reading/preprocess';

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
