/**
 * What a text is about, as a row of numbers: two texts of like meaning have rows that point nearly the same way, whatever
 * words they use. A model makes the rows. Here is which models there are, what they are asked, and how their rows are kept
 * and compared. Rows of two models say nothing of each other.
 */

const at = (repo: string, revision: string, file: string): string =>
	`https://huggingface.co/${repo}/resolve/${revision}/${file}`;

export interface MeaningModel {
	readonly id: 'saga' | 'small';
	/** Where the model and its tokenizer are published. They belong together. */
	readonly files: { readonly model: string; readonly tokenizer: string };
	/** What they weigh together, in megabytes. */
	readonly size: number;
	/** How the model was taught to tell a question from what may answer it. */
	readonly asQuestion: string;
	readonly asPassage: string;
	/** So many numbers it gives for a text, or for each piece of one, and so many of them has a row: no two models as many. */
	readonly gives: number;
	readonly numbers: number;
	/** So many texts it takes at once, and what the shorter ones are filled up with. */
	readonly atOnce: number;
	readonly filler: number;
	/** The fewest words of a passage that it can say something of: a scrap of two is like any question to one of them. */
	readonly fewest: number;
	/**
	 * Every text is somewhat like every other. What is less like a question than `least`, or further than `behind` from the
	 * best one, is as good as anything.
	 */
	readonly least: number;
	readonly behind: number;
}

const OF_SAGA = [
	'Gabriel/sv-embed-saga-v2-onnx',
	'077169763ae4ca1c2d1307d0c0de210a40e5e7f6',
] as const;
/** Made for Swedish, by NAISS. It finds more, and needs a graphics card: the processor takes a second a passage. */
export const SAGA: MeaningModel = {
	id: 'saga',
	files: { model: at(...OF_SAGA, 'model_q4.onnx'), tokenizer: at(...OF_SAGA, 'tokenizer.json') },
	size: 264,
	asQuestion: '',
	asPassage: '',
	gives: 1024,
	// Its first numbers say the most. With half of them it finds as well as with all.
	numbers: 512,
	atOnce: 16,
	filler: 5,
	fewest: 4,
	least: 0.35,
	behind: 0.05,
};

const OF_SMALL = [
	'Xenova/multilingual-e5-small',
	'761b726dd34fb83930e26aab4e9ac3899aa1fa78',
] as const;
/** For the processor. */
export const SMALL: MeaningModel = {
	id: 'small',
	files: {
		model: at(...OF_SMALL, 'onnx/model_quantized.onnx'),
		tokenizer: at(...OF_SMALL, 'tokenizer.json'),
	},
	size: 135,
	asQuestion: 'query: ',
	asPassage: 'passage: ',
	gives: 384,
	numbers: 384,
	atOnce: 1,
	filler: 1,
	fewest: 1,
	least: 0.8,
	behind: 0.03,
};

/** The most pieces of a text that either model is given. */
const LONGEST = 512;

/** The pieces that a model is given: of a text that is too long the end is left out, but not the sign that ends it. */
export const piecesOf = (ids: readonly number[]): readonly number[] =>
	ids.length > LONGEST ? [...ids.slice(0, LONGEST - 1), ids.at(-1)!] : ids;

/**
 * The row of a text, from what the model says of it, or of each of its pieces: their mean, a byte a number, the largest
 * of them 127. That finds as well as the numbers in full.
 */
export function rowOf(
	said: Float32Array,
	{ gives, numbers }: Pick<MeaningModel, 'gives' | 'numbers'>,
): Int8Array<ArrayBuffer> {
	const sums = new Float64Array(numbers);
	for (const [i, x] of said.entries()) if (i % gives < numbers) sums[i % gives]! += x;
	const largest = sums.reduce((most, x) => Math.max(most, Math.abs(x)), 0) || 1;
	return Int8Array.from(sums, (x) => Math.round((x / largest) * 127));
}

const lengthOf = (row: Int8Array): number => Math.sqrt(row.reduce((sum, x) => sum + x * x, 0));

/** How alike two texts are, by their rows of the same model: 1 for the same. */
export function likeness(one: Int8Array, other: Int8Array): number {
	let sum = 0;
	for (let i = 0; i < one.length; i++) sum += one[i]! * other[i]!;
	return sum / (lengthOf(one) * lengthOf(other) || 1);
}
