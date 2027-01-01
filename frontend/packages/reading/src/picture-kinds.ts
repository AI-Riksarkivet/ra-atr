/**
 * What a picture on a page shows: a seal, a stamp, a photograph, a map, or something drawn or printed. One network says
 * it, from the picture twice over: squeezed into a square, and in its own shape on grey.
 */
import { resizeBilinear } from './preprocess.ts';
import type { Pixels } from './thumbnail.ts';

const REPO = 'Gabriel/picture-kinds-onnx';
const REVISION = '21d0ff358f94f631c3b337b1eede6f1a2db281da';
export const PICTURE_KINDS_FILES = {
	model: `https://huggingface.co/${REPO}/resolve/${REVISION}/picture-kinds.onnx`,
};
/** In megabytes. */
export const PICTURE_KINDS_SIZE = 95;

const SIDE = 224;
const GREY = 128;

/** What the network is given, as its graph names it. */
export interface PictureFeed {
	data: Float32Array;
	dims: readonly number[];
}

/** In the order of the network's answer, by the kinds of block that they are. The last: it is writing, and no picture. */
const KINDS = ['Seal', 'Stamp', 'Photograph', 'Map', 'Drawing', null] as const;

/**
 * A kind is suggested only when the network is this sure. On 1,885 pictures that it had not seen it then named 71 %, and
 * 99.6 % of those rightly; of collections that it knew nothing of it named about half.
 */
const SURE = 0.901;

/** In its own shape in the middle of a square. */
function onSquare({ data, width, height }: Pixels): Pixels {
	const side = Math.max(width, height);
	const square = new Uint8ClampedArray(side * side * 4).fill(GREY);
	const [left, top] = [Math.floor((side - width) / 2), Math.floor((side - height) / 2)];
	for (let row = 0; row < height; row++)
		square.set(
			data.subarray(row * width * 4, (row + 1) * width * 4),
			((top + row) * side + left) * 4,
		);
	return { data: square, width: side, height: side };
}

/** A picture as the network reads it. What was transparent on it has to be white. */
export function pictureFeed(picture: Pixels): PictureFeed {
	const pixels = SIDE * SIDE;
	const data = new Float32Array(2 * 3 * pixels);
	for (const [n, each] of [picture, onSquare(picture)].entries()) {
		const rgb = resizeBilinear(each.data, each.width, each.height, 4, SIDE, SIDE);
		for (let i = 0; i < pixels; i++)
			for (let colour = 0; colour < 3; colour++)
				data[(n * 3 + colour) * pixels + i] = rgb[i * 3 + colour]! / 127.5 - 1;
	}
	return { data, dims: [2, 3, SIDE, SIDE] };
}

/** The kind of block that a picture is, from how likely each is; null where the network is not sure, or sees writing. */
export function pictureKindIn(likely: ArrayLike<number>): string | null {
	const at = KINDS.findIndex((_, i) => likely[i]! >= SURE);
	return KINDS[at] ?? null;
}
