/**
 * What the decoder itself says of a row of its scores (`row_choice`, tools/reader-decoder/add_outputs.py). A row has a
 * score for each of 72,512 tokens, to be fetched from the graphics card and looked through; these few settle nearly
 * every choice. ra-atr's own file.
 */
import { logSumExp } from '@ra-atr/reading';

/** All scores of a row; or its highest, if the decoder gives them, with a way to all where these do not do. */
export type Row = Float32Array | { highest: Highest | undefined; all: () => Promise<Float32Array> };

export class Highest {
	/** The logarithm of the sum of the exponentials of all scores of the row. */
	readonly sum: number;
	/** The highest scores, and the tokens that have them. */
	readonly scores: Float32Array;
	readonly tokens: Float32Array;

	/** `given`: the sum, the scores, the tokens. */
	constructor(given: Float32Array) {
		const count = (given.length - 1) / 2;
		this.sum = given[0]!;
		this.scores = given.subarray(1, 1 + count);
		this.tokens = given.subarray(1 + count);
	}

	/** No token that is not here has a score above this. */
	get least(): number {
		return Math.min(...this.scores);
	}

	/** The likeliest token, as the model itself has it, with the logarithm of its probability. */
	get first(): { token: number; logProb: number } {
		const score = Math.max(...this.scores);
		return { token: this.tokens[this.scores.indexOf(score)]!, logProb: score - this.sum };
	}

	/** A token's score; undefined when it is not one of the highest. */
	scoreOf(token: number): number | undefined {
		return this.scores[this.tokens.indexOf(token)];
	}

	/** Whether this is what all the scores of the row say. */
	isOf(row: Float32Array): boolean {
		const { scores, tokens, least } = this;
		const above = (some: Float32Array) => some.reduce((count, score) => (score > least ? count + 1 : count), 0);
		return (
			Math.abs(this.sum - logSumExp(row)) < 0.001 &&
			new Set(tokens).size === tokens.length &&
			tokens.every((token, i) => row[token] === scores[i]) &&
			above(row) === above(scores)
		);
	}
}
