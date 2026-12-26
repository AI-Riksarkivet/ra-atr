/** What is known of the words of a text, as far as the words of what was written before it tell. */
import type { LineWord, Rect } from '@ra-atr/document';

/** The box of a word whose place is not known. */
export const NO_PLACE: Rect = { x: 0, y: 0, w: 0, h: 0 };

/** The words of a line: what white space divides. */
export const wordsIn = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/** The words of a line as a model read them, with how sure it was of each. */
export const readWords = (text: string, certainties: readonly number[]): LineWord[] =>
	wordsIn(text).map((word, i) => ({
		text: word,
		bbox: { ...NO_PLACE },
		certainty: certainties[i],
	}));

/**
 * The words of `text`, each with what is known of the same word among `known`. Those that were written for others,
 * between two that stayed, have the places of these: both halves of a word that was cut in two have its place.
 */
export function carry(text: string, known: readonly LineWord[]): LineWord[] {
	const words = wordsIn(text);
	const [n, m] = [words.length, known.length];
	// The longest row of words that both have, counted from the end.
	const longest = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
	for (let i = n - 1; i >= 0; i--)
		for (let k = m - 1; k >= 0; k--)
			longest[i]![k] =
				words[i] === known[k]!.text
					? longest[i + 1]![k + 1]! + 1
					: Math.max(longest[i + 1]![k]!, longest[i]![k + 1]!);

	const out: LineWord[] = [];
	let [i, k] = [0, 0];
	while (i < n) {
		const [from, before] = [i, k];
		while (i < n && k < m && words[i] !== known[k]!.text)
			if (longest[i + 1]![k]! >= longest[i]![k + 1]!) i++;
			else k++;
		// Nothing more is the same: what is left of both is one last stretch.
		if (i === n || k === m) [i, k] = [n, m];
		for (let at = from; at < i; at++) {
			const instead = before + Math.floor(((at - from) * (k - before)) / (i - from));
			out.push({
				text: words[at]!,
				bbox: { ...(k > before ? known[instead]!.bbox : NO_PLACE) },
			});
		}
		if (i < n) {
			const { bbox, ...same } = known[k++]!;
			out.push({ ...same, bbox: { ...bbox } });
			i++;
		}
	}
	return out;
}
