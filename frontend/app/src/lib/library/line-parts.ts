/**
 * A line made into several, and two made into one. What is known of the words goes along with them: where they stand on
 * the page, and how sure the model was of each. Where a line ends is no matter of its letters: one that is only divided,
 * or joined with another, is no more corrected than it was.
 */
import { boundsOf, carryTags, compareTexts, cutTags, joinTags } from '@ra-atr/document';
import { carry, sureOfLine, wordsIn } from '@ra-atr/reading';
import type { BBox, Line, LineWord } from '#lib/types.ts';
import { readFor, readIn, readInBoth, WRITTEN } from './changed-lines.ts';
import { isLeft, seenTo } from './table-rows.ts';

/** What stands in a text, whatever it is divided by. */
const lettersIn = (text: string): string => text.replace(/\s+/g, '');

/** What was read in each of these texts, which a person has instead of it. */
function readInEach(read: string, texts: readonly string[]): string[] {
	const reads = texts.map((): string[] => []);
	let at = 0;
	for (const { line, other } of compareTexts(texts, read.split('\n')).lines) {
		// What was read, and is in none of them any more, stood after the one before it.
		at = line ?? at;
		if (other.text) reads[at]!.push(other.text);
	}
	return reads.map((parts) => parts.join(' '));
}

/** How sure the model was of a line with these words; `otherwise`, where it does not say it word by word. */
const sureOf = (words: readonly LineWord[], otherwise: number): number =>
	words.some(isLeft) ? sureOfLine(words.map(({ certainty = 1 }) => certainty)) : otherwise;

/** The box of a line cut into those of its parts: between their words, or else by how long each of them is. */
function cutBox(
	{ polygon: _, baseline: __, ...box }: BBox,
	parts: readonly { text: string; words: readonly LineWord[] }[],
): BBox[] {
	const spans = parts.map(({ words }) =>
		boundsOf(words.flatMap(({ bbox }) => (bbox.w > 0 ? [bbox] : []))),
	);
	const all = parts.reduce((sum, { text }) => sum + text.length, 0);
	let before = 0;
	const cuts = parts.slice(1).map((_, i) => {
		before += parts[i]!.text.length;
		const [left, right] = [spans[i], spans[i + 1]];
		return left && right ? (left.x + left.w + right.x) / 2 : box.x + (box.w * before) / all;
	});
	const ends = [box.x, ...cuts.map(Math.round), box.x + box.w];
	return parts.map((_, i) => ({ ...box, x: ends[i]!, w: Math.max(1, ends[i + 1]! - ends[i]!) }));
}

/**
 * The line with each of these texts in one of its own. They may also say something else than it did: a person has written
 * them. `hasPlace`: the line's box is its own, and not that of its block.
 */
export function divided(
	line: Line,
	texts: readonly string[],
	hasPlace: boolean,
): Omit<Line, 'id'>[] {
	const { id: _, words: known, ...rest } = line;
	const whole = texts.join(' ');
	const isCorrected = lettersIn(whole) !== lettersIn(line.text);
	const isAlike = wordsIn(whole).join(' ') === wordsIn(line.text).join(' ');
	const read = readIn(line);
	const reads =
		read === undefined ? null : isCorrected || line.edited ? readInEach(read, texts) : texts;

	const carried = known && carry(whole, known);
	const words = carried && isCorrected ? seenTo(carried) : (carried ?? []);
	const tags = carryTags(line.tags, line.text, whole);
	let at = 0;
	const parts = texts.map((text) => {
		const from = at;
		at += wordsIn(text).length;
		return { text, words: words.slice(from, at), tags: cutTags(tags, [from, at]) };
	});
	const boxes = hasPlace && cutBox(line.bbox, parts);
	return parts.map(({ text, words, tags }, i) => {
		const was = readFor(reads?.[i], text);
		const isWhole = isCorrected || i < parts.length - 1;
		return {
			...rest,
			...was,
			text,
			...(known && { words }),
			tags,
			...(boxes && { bbox: boxes[i]! }),
			confidence: sureOf(words, line.confidence),
			// Whoever has corrected a line has left the rest of it as it is right.
			checked: line.checked || ((isCorrected || !!line.edited) && !was.edited) || undefined,
			partly: (!isCorrected && line.partly) || undefined,
			takenFrom: was.edited ? line.takenFrom : undefined,
			...(isWhole && { complete: true, failed: undefined }),
			stale: line.stale || !isAlike || undefined,
		};
	});
}

/** Both lines as one, which is the upper one. `written`: what a person has in the lower one by now. */
export function joined(above: Line, below: Line, written: string): Line {
	const isCorrected = lettersIn(written) !== lettersIn(below.text);
	const isAsRead = !isCorrected && !above.edited && !below.edited;
	const hasWords = !!above.words || !!below.words;
	const wordsOf = ({ words = [], checked }: Line, text: string, isSeen = !!checked): LineWord[] => {
		const carried = carry(text, words);
		return isSeen ? seenTo(carried) : carried;
	};
	const words = [...wordsOf(above, above.text), ...wordsOf(below, written, isCorrected)];
	const { polygon: _, baseline: __, ...box } = above.bbox;
	const known = [above, below].filter(({ confidence }) => confidence > 0);
	const length = known.reduce((sum, { text }) => sum + text.length, 0);
	const sure = known.reduce((sum, { text, confidence }) => sum + confidence * text.length, 0);
	return {
		...above,
		text: [above.text, written].filter((text) => text.trim() !== '').join(' '),
		...(isAsRead
			? { read: undefined, edited: undefined }
			: { read: readInBoth(above, below), edited: true }),
		...(hasWords && { words }),
		tags: joinTags([above, { text: written, tags: carryTags(below.tags, below.text, written) }]),
		bbox: {
			...box,
			...boundsOf([above.bbox, below.bbox]),
			confidence: Math.min(above.bbox.confidence, below.bbox.confidence),
		},
		confidence: sureOf(words, length > 0 ? sure / length : 0),
		checked: (above.checked && below.checked) || undefined,
		partly: above.partly || (!isCorrected && below.partly) || undefined,
		takenFrom: above.takenFrom === below.takenFrom ? above.takenFrom : undefined,
		...(isCorrected
			? WRITTEN
			: {
					complete: above.complete && below.complete,
					failed: below.failed ?? above.failed,
				}),
		placed: (above.placed && below.placed) || undefined,
		stale: above.stale || below.stale || isCorrected || undefined,
		reshaped: above.reshaped || below.reshaped,
	};
}
