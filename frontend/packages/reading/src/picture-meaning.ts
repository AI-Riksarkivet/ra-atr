/**
 * What a picture is like, as a row of numbers: pictures that show like things have rows that point nearly the same way.
 * The rows are kept and compared as those of texts are (`meaning.ts`).
 */
import { resizeBilinear } from './preprocess.ts';
import type { Pixels } from './thumbnail.ts';

const REPO = 'onnx-community/embeddinggemma-2-ONNX';
const REVISION = 'daa72c51243991dfcaf9f9137d2c573d8f7790c0';
const at = (file: string): string => `https://huggingface.co/${REPO}/resolve/${REVISION}/${file}`;

/** A network looks at the picture, and another makes the row of what it saw. */
export const PICTURE_MEANING_FILES = {
	eye: at('onnx/vision_encoder_q4.onnx'),
	eyeWeights: at('onnx/vision_encoder_q4.onnx_data'),
	model: at('onnx/model_q4.onnx'),
	modelWeights: at('onnx/model_q4.onnx_data'),
};
/** What cuts words into the model's pieces: only who looks for words needs it. */
export const PICTURE_WORDS_FILE = at('tokenizer.json');
export const PICTURE_WORDS_SIZE = 32;

/** Words as the model was taught to be asked for what shows them. */
export const questionOf = (words: string): string => `task: search result | query: ${words.trim()}`;
/** In megabytes, of all of them. */
export const PICTURE_MEANING_SIZE = 284;

/** So many numbers has the row of a picture. */
export const PICTURE_MEANING_ROW = { gives: 768, numbers: 768 } as const;

/**
 * The most pieces that a picture is seen in. The model takes up to 1,120. On 1,885 pictures 70 found the like ones as
 * well as 280 did, in a quarter of the time.
 */
const MOST = 70;
/** The pixels along a patch, and the patches along a piece. */
const PATCH = 16;
const ALONG = 3;
const PIECE = PATCH * ALONG;

/** The signs round a picture, as the tokenizer numbers them. */
const [START, PICTURE, SEEN, PICTURE_END, END] = [2, 255_999, 258_880, 258_882, 1];

export interface PictureInput {
	patches: { data: Float32Array; dims: readonly number[] };
	/** Of each patch: how far to the right, and how far down. */
	places: { data: BigInt64Array; dims: readonly number[] };
	ids: number[];
}

/** So many pieces across and down: as many as there is room for in the picture's own shape. */
function piecesIn(width: number, height: number): [number, number] {
	const scale = Math.sqrt((MOST * PIECE ** 2) / (width * height)) / PIECE;
	const [across, down] = [Math.floor(scale * width), Math.floor(scale * height)];
	if (down === 0) return [Math.min(Math.floor(width / height), MOST), 1];
	if (across === 0) return [1, Math.min(Math.floor(height / width), MOST)];
	return [across, down];
}

/** A picture as the model reads it. What was transparent on it has to be white. */
export function pictureInput({ data, width, height }: Pixels): PictureInput {
	const [across, down] = piecesIn(width, height);
	const [columns, rows] = [across * ALONG, down * ALONG];
	const wide = columns * PATCH;
	const rgb = resizeBilinear(data, width, height, 4, wide, rows * PATCH);
	const size = PATCH * PATCH * 3;
	const patches = new Float32Array(columns * rows * size);
	const places = new BigInt64Array(columns * rows * 2);
	for (let row = 0, to = 0, n = 0; row < rows; row++)
		for (let column = 0; column < columns; column++, n++) {
			places.set([BigInt(column), BigInt(row)], n * 2);
			for (let y = 0; y < PATCH; y++) {
				const from = ((row * PATCH + y) * wide + column * PATCH) * 3;
				for (let i = 0; i < PATCH * 3; i++) patches[to++] = rgb[from + i]! / 255;
			}
		}
	return {
		patches: { data: patches, dims: [1, columns * rows, size] },
		places: { data: places, dims: [1, columns * rows, 2] },
		ids: [START, PICTURE, ...Array<number>(across * down).fill(SEEN), PICTURE_END, END],
	};
}
