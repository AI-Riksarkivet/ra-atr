/**
 * How sure the model was of what it read, as a person is told of it: in percent.
 *
 * It is the model's own opinion. How far to trust it was measured on text that was known:
 *
 * - The page reader is right as often as it says: of 1,305 words that it gave 50 to 80 %, on average 66 %, 65 % were
 *   right (31 pages in three hands, 10,633 words).
 * - Swedish Lion 2024 is too sure of itself, at least on hands it was not trained on: of 914 words that it gave 60 to
 *   90 %, on average 77 %, 57 % were right (757 lines of Riksarkivet/eval_htr_out_of_domain_lines, 4,943 words).
 *
 * Both tell good words from bad ones equally well, so one limit serves for both.
 */
import { areSeen, isSeen, type Line } from './page.ts';

/** A word below this is more likely wrong than right, and six in ten of the wrong words are below it. */
export const UNSURE_WORD = 0.7;
/** The page reader has a fifth of its lines below this. In those 12 % of the characters are wrong, in the others 3 %. */
export const UNSURE_LINE = 0.8;

/** Of a line; null where the model does not say. What a person has seen is certain. */
export function certaintyOf(line: Line): number | null {
	if (!line.complete) return null;
	if (isSeen(line)) return 100;
	return line.confidence > 0 ? 100 * line.confidence : null;
}

/**
 * Of the words in some lines, a region's or a page's, that nobody but the model has seen; 100 where a person has seen to
 * all of them. Null where the model does not say so of each line.
 */
export function certaintyOver(lines: readonly Line[]): number | null {
	if (areSeen(lines)) return 100;
	let sure = 0;
	let words = 0;
	for (const line of lines) {
		if (!line.complete || line.text.trim() === '' || isSeen(line)) continue;
		const certainty = certaintyOf(line);
		if (certainty === null) return null;
		const own = line.text.trim().split(/\s+/).length;
		sure += certainty * own;
		words += own;
	}
	return words === 0 ? null : sure / words;
}
