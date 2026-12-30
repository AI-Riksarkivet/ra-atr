/**
 * What a text is about, as a row of numbers: two texts of like meaning have rows that point nearly the same way, whatever
 * words they use. A small model makes the rows (multilingual-e5-small, MIT). Here is what it is asked, and how its rows
 * are kept and compared.
 */

const REPO = 'Xenova/multilingual-e5-small';
const REVISION = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
const at = (file: string): string => `https://huggingface.co/${REPO}/resolve/${REVISION}/${file}`;

/** Where the model and its tokenizer are published. They belong together. */
export const MEANING_FILES = {
	model: at('onnx/model_quantized.onnx'),
	tokenizer: at('tokenizer.json'),
} as const;
/** What they weigh together, in megabytes. */
export const MEANING_SIZE = 135;

/** How the model was taught to tell a question from what may answer it. */
export const AS_QUESTION = 'query: ';
export const AS_PASSAGE = 'passage: ';

/** So many numbers has a row. */
export const MEANING_NUMBERS = 384;
/** The most pieces of a text that the model takes. */
const LONGEST = 512;

/** The pieces that the model is given: of a text that is too long the end is left out, but not the sign that ends it. */
export const piecesOf = (ids: readonly number[]): readonly number[] =>
	ids.length > LONGEST ? [...ids.slice(0, LONGEST - 1), ids.at(-1)!] : ids;

/**
 * The row of a text, from what the model says of each of its pieces: their mean, a byte a number, the largest of them
 * 127. That finds as well as the numbers in full.
 */
export function rowOf(said: Float32Array): Int8Array<ArrayBuffer> {
	const sums = new Float64Array(MEANING_NUMBERS);
	for (const [i, x] of said.entries()) sums[i % MEANING_NUMBERS]! += x;
	const largest = sums.reduce((most, x) => Math.max(most, Math.abs(x)), 0) || 1;
	return Int8Array.from(sums, (x) => Math.round((x / largest) * 127));
}

const lengthOf = (row: Int8Array): number => Math.sqrt(row.reduce((sum, x) => sum + x * x, 0));

/** How alike two texts are, by their rows: 1 for the same, and hardly ever below 0.7. */
export function likeness(one: Int8Array, other: Int8Array): number {
	let sum = 0;
	for (let i = 0; i < MEANING_NUMBERS; i++) sum += one[i]! * other[i]!;
	return sum / (lengthOf(one) * lengthOf(other) || 1);
}
