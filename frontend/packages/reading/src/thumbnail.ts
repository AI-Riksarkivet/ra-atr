/** A picture as the networks read it: in shades of grey, squeezed into their size by Pillow, which they learned with. */
import type { Size } from '@ra-atr/document';
import { resizeBilinear } from './preprocess.ts';

/** A picture's pixels, four numbers each: red, green, blue, and how opaque it is, which is not looked at. */
export interface Pixels extends Size {
	data: Uint8Array | Uint8ClampedArray;
}

/** Pillow's `convert("L")`, on each of the colours. */
export function makeGray({ data }: Pixels): void {
	for (let at = 0; at < data.length; at += 4) {
		const [red, green, blue] = [data[at]!, data[at + 1]!, data[at + 2]!];
		const gray = (red * 19595 + green * 38470 + blue * 7471 + 0x8000) >> 16;
		data[at] = data[at + 1] = data[at + 2] = gray;
	}
}

/** Pillow's `resize(to, BILINEAR)` of a gray picture. */
export function thumbnail({ data, width, height }: Pixels, to: Size): Uint8Array {
	const rgb = resizeBilinear(data, width, height, 4, to.width, to.height);
	return Uint8Array.from({ length: to.width * to.height }, (_, i) => rgb[i * 3]!);
}
