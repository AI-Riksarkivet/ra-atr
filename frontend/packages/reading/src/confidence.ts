/**
 * How sure a model was of what it wrote, 0 to 1, from the probability it gave each token it chose.
 *
 * - Of a word: the probability of all its tokens together.
 * - Of a line: the mean of its words', the share of them that the model expects to be right.
 *
 * It is the model's own opinion: how far to trust it, and what is in doubt, is said in @ra-atr/document (certainty.ts).
 */

/** Of a line, from its words'; 0, unknown, for none. */
export const sureOfLine = (words: readonly number[]): number =>
	words.length === 0 ? 0 : words.reduce((sum, word) => sum + word, 0) / words.length;

/** Keeps what the words of a line are worth while a model writes it token by token. */
export class Certainty {
	#tokens: { logProb: number; from: number; to: number }[] = [];
	#text = '';

	/**
	 * A token was taken from `scores`, the `vocab` of them from `offset` on, and made the line `text`. The scores of
	 * tokens that could not be taken must be -Infinity, or the model seems to doubt what it was forced to.
	 */
	add(
		text: string,
		token: number,
		scores: ArrayLike<number>,
		vocab = scores.length,
		offset = 0,
	): void {
		const logProb = scores[offset + token]! - logSumExp(scores, offset, offset + vocab);
		// A token that only ends a character of several has no letter of its own: it is part of that one.
		const from = Math.min(this.#text.length, text.length - 1);
		this.#tokens.push({ logProb, from, to: text.length });
		this.#text = text;
	}

	/** The text ends after so many characters: what was written after them does not count. */
	cut(length: number): void {
		this.#text = this.#text.slice(0, length);
	}

	/** Of each word of the text, in their order. */
	get words(): number[] {
		return Array.from(this.#text.matchAll(/\S+/g), ({ 0: word, index }) =>
			Math.exp(
				this.#tokens
					.filter(({ from, to }) => from < index + word.length && index < to)
					.reduce((sum, { logProb }) => sum + logProb, 0),
			),
		);
	}
}

/** Scores so far below the highest are left out of a sum: all 70,000 of a vocabulary add less than 0.02 % to it. */
const NEGLIGIBLE = 20;

/** The logarithm of the sum of the exponentials of `scores[from]` up to `scores[to]`: what turns them into probabilities. */
export function logSumExp(scores: ArrayLike<number>, from = 0, to = scores.length): number {
	let highest = -Infinity;
	for (let i = from; i < to; i++) highest = Math.max(highest, scores[i]!);
	let sum = 0;
	for (let i = from; i < to; i++)
		if (scores[i]! > highest - NEGLIGIBLE) sum += Math.exp(scores[i]! - highest);
	return highest + Math.log(sum);
}
