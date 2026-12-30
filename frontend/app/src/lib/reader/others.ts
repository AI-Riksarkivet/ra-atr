/**
 * What else a word may be that the reader is unsure of. ra-atr's own file.
 *
 * While a page is written the runners-up of each token are kept (`Chooser`). A runner-up is only the piece in which
 * another word begins to differ, so the reader writes on from there to the end of the word. It has read the page by
 * then, and its cache still holds it: the words are gone through from the last to the first, as each of these calls
 * writes over the cache from its place on.
 */
import { UNSURE_WORD } from '@ra-atr/document';
import { tokenSpans, type Others, type Pieces } from '@ra-atr/reading';

/** A token that could have been taken, with the logarithm of its probability. */
export interface Choice {
	readonly token: number;
	readonly logProb: number;
}

/** An answer, by its tokens. */
export interface Written {
	readonly ids: readonly number[];
	readonly logProbs: readonly number[];
	/** By place: the runners-up of the token there. */
	readonly runnersUp: ReadonlyMap<number, readonly Choice[]>;
}

/** The likeliest token after each of `ids`, which stand in the answer from `at` on. */
export type Follow = (at: number, ids: readonly number[]) => Promise<readonly Choice[]>;

/** So many other words a word has at most. */
const MOST = 3;
/** A word less likely than this is none that a person would want to see. */
export const LEAST = Math.log(0.03);
/** So many pieces are added to a word at most, and so often the reader is asked for one. */
const LONGEST = 12;
const CALLS = 4;

interface Beginning {
	/** The place of the token that it begins to differ with. */
	at: number;
	token: number;
	/** Of the word as far as that. */
	logProb: number;
}

export class OtherWords {
	readonly #written: Written;
	readonly #pieces: Pieces;

	constructor(written: Written, pieces: Pieces) {
		this.#written = written;
		this.#pieces = pieces;
	}

	/** `isOver`: asked before each word, for a person who does not want to wait for more. */
	async all(follow: Follow, isOver = () => false): Promise<Others[]> {
		const found: Others[] = [];
		for (const [from, to] of this.#words().toReversed()) {
			if (isOver()) break;
			const words = await this.#of(from, to, follow);
			if (words.length > 0) found.push({ from, to, words });
		}
		return found.reverse();
	}

	#textOf(ids: readonly number[]): string {
		return tokenSpans(ids, this.#pieces).text.trim();
	}

	/** Whether a word ends before the token: at a blank, a new line, or a sign of the answer's own. */
	#isApart(token: number): boolean {
		const piece = this.#pieces.token(token) ?? '';
		return this.#pieces.added.has(piece) || /^\s/.test(this.#textIn(token));
	}

	#textIn(token: number): string {
		return tokenSpans([token], this.#pieces).text;
	}

	#isSign(token: number): boolean {
		return this.#pieces.added.has(this.#pieces.token(token) ?? '') || this.#textIn(token).includes('\n');
	}

	/** The words that the reader is unsure of, by their tokens. */
	#words(): [from: number, to: number][] {
		const { ids, logProbs } = this.#written;
		const words: [number, number][] = [];
		let from = 0;
		while (from < ids.length) {
			if (this.#isSign(ids[from]!)) {
				from++;
				continue;
			}
			let to = from + 1;
			while (to < ids.length && !this.#isApart(ids[to]!)) to++;
			const sure = logProbs.slice(from, to).reduce((sum, logProb) => sum + logProb, 0);
			if (sure < Math.log(UNSURE_WORD) && isWord(this.#textOf(ids.slice(from, to)))) words.push([from, to]);
			from = to;
		}
		return words;
	}

	/** The likeliest beginnings of another word in the place of this one, the one that differs last first. */
	#beginnings(from: number, to: number): Beginning[] {
		const { logProbs, runnersUp } = this.#written;
		const all: Beginning[] = [];
		let before = 0;
		for (let at = from; at < to; at++) {
			for (const { token, logProb } of runnersUp.get(at) ?? [])
				if (before + logProb > LEAST && !(at === from && this.#isSign(token)))
					all.push({ at, token, logProb: before + logProb });
			before += logProbs[at]!;
		}
		return all
			.sort((a, b) => b.logProb - a.logProb)
			.slice(0, MOST)
			.sort((a, b) => b.at - a.at);
	}

	async #of(from: number, to: number, follow: Follow): Promise<string[]> {
		const { ids } = this.#written;
		const found = new Map<string, number>();
		const own = this.#textOf(ids.slice(from, to));
		for (const { at, token, logProb } of this.#beginnings(from, to)) {
			const begun = ids.slice(from, at);
			const word =
				at > from && this.#isApart(token)
					? { ids: begun, logProb }
					: await this.#writeOn([...begun, token], logProb, from, to, follow);
			const text = word && this.#textOf(word.ids);
			if (!text || text === own || !isWord(text) || word.logProb < LEAST) continue;
			found.set(text, Math.max(word.logProb, found.get(text) ?? -Infinity));
		}
		return [...found].sort(([, a], [, b]) => b - a).map(([text]) => text);
	}

	/**
	 * The word that begins so, to its end; undefined where it has none. What stood there after it is given along: where the
	 * reader writes the same again, which it often does, one call is enough.
	 */
	async #writeOn(
		begun: readonly number[],
		likely: number,
		from: number,
		to: number,
		follow: Follow,
	): Promise<{ ids: number[]; logProb: number } | undefined> {
		const made = [...begun];
		let logProb = likely;
		for (let call = 0; call < CALLS && made.length < begun.length + LONGEST; call++) {
			const given = [made.at(-1)!, ...this.#written.ids.slice(from + made.length, to)];
			const next = await follow(from + made.length - 1, given);
			for (const [i, choice] of next.entries()) {
				logProb += choice.logProb;
				if (this.#isApart(choice.token)) return { ids: made, logProb };
				made.push(choice.token);
				if (choice.token !== given[i + 1]) break;
			}
			if (logProb < LEAST) return undefined;
		}
		return undefined;
	}
}

/** It has a letter or a figure, and nothing that an answer writes tables and headings with. */
const isWord = (text: string): boolean => /[\p{L}\p{N}]/u.test(text) && !/[\\{}*&<>#|\uFFFD\s]/.test(text);
