/**
 * What of an answer stands in the frame that a person drew. The page readers read a part of a page better with some of
 * the page round it: a line that the frame cuts through is a line then, and not half letters to guess at. What they
 * read of that is not what was asked for, and is told apart here, by where the words stand.
 */
import type { Rect, Size } from '@ra-atr/document';
import { boxToPixels, type Block } from './answer.ts';
import type { Answer } from './put-in.ts';
import { classOfOpen } from './text.ts';
import { median } from './word-places/strip.ts';
import { CELL_WIDTH, type ReaderWord } from './words.ts';

/** What stands in the frame of a line: its text from the first word there up to the last, and which words these are. */
export interface OwnPart {
	text: string;
	from: number;
	to: number;
}

/** A block as it stands to the frame. */
export interface Standing {
	/** Whether the block itself does, which tells for one that has no lines. */
	isIn: boolean;
	/** For each of its lines what stands in the frame; null for one that does not. */
	lines: readonly (OwnPart | null)[];
}

/**
 * How far beside the frame the middle of a word may be, in cells of the picture. A word is known to stand where the
 * model looked, and that is a whole cell: a short one at the edge of the frame may seem to stand just outside.
 */
const BESIDE = 0.6;

const isBetween = (at: number, from: number, length: number) => at >= from && at <= from + length;

/**
 * What stands in the `frame` of an answer to a picture of this size, both in its pixels. `shrunk`: how many of them are
 * one that the model sees.
 */
export function inside(
	{ blocks, words }: Answer,
	frame: Rect,
	{ size, shrunk }: { size: Size; shrunk: number },
): Standing[] {
	const beside = BESIDE * CELL_WIDTH * shrunk;
	const wider = { ...frame, x: frame.x - beside, w: frame.w + 2 * beside };
	const ofBlock = Map.groupBy(words, ({ block }) => block);
	return blocks.map((block, index) => {
		const ofLine = Map.groupBy(ofBlock.get(index) ?? [], ({ line }) => line);
		const isTable = (block.cls ?? classOfOpen(block.lines)) === 'Table';
		let isIn = touches(block, frame, size);
		const lines = block.lines.map((text, line) => {
			const inLine = ofLine.get(line) ?? [];
			// Of one without a place nothing is known but that it follows the one before.
			isIn = standsIn(inLine, frame) ?? isIn;
			if (!isIn) return null;
			return isTable ? { text, from: 0, to: inLine.length } : ownPart(text, inLine, wider);
		});
		return { isIn: isWithin(block, frame, size), lines };
	});
}

/** A block's own box by its corners; none where the model has not said it. */
const cornersOf = ({ box }: Block, { width, height }: Size) =>
	box && boxToPixels(box, width, height);

/** Whether anything of the box lies in the frame: all that is known where no word has a place. */
function touches(block: Block, { x, y, w, h }: Rect, size: Size): boolean {
	const corners = cornersOf(block, size);
	if (!corners) return true;
	const [x1, y1, x2, y2] = corners;
	return x1 < x + w && x2 > x && y1 < y + h && y2 > y;
}

/** Whether the middle of the box does. */
function isWithin(block: Block, { x, y, w, h }: Rect, size: Size): boolean {
	const corners = cornersOf(block, size);
	if (!corners) return true;
	const [x1, y1, x2, y2] = corners;
	return isBetween((x1 + x2) / 2, x, w) && isBetween((y1 + y2) / 2, y, h);
}

/** Whether a line stands at the height of the frame; undefined where none of its words has a place. */
function standsIn(words: readonly ReaderWord[], { y, h }: Rect): boolean | undefined {
	const middles = words.flatMap(({ box }) => (box ? [(box[1] + box[3]) / 2] : []));
	// One stray word cannot move the median.
	return middles.length > 0 ? isBetween(median(middles), y, h) : undefined;
}

/** A line from its first word in the frame to its last; null where it has none there. */
function ownPart(text: string, words: readonly ReaderWord[], { x, w }: Rect): OwnPart | null {
	const all = { text, from: 0, to: words.length };
	if (!words.some(({ box }) => box)) return all;
	const isIn = ({ box }: ReaderWord) => !!box && isBetween((box[0] + box[2]) / 2, x, w);
	const [first, last] = [words.findIndex(isIn), words.findLastIndex(isIn)];
	if (first < 0) return null;
	const starts: number[] = [];
	let end = 0;
	for (const word of words) {
		const at = text.indexOf(word.text, end);
		// It is not written as its words are: then none of it is left out.
		if (at < 0) return all;
		starts.push(at);
		end = at + word.text.length;
	}
	const begins = first > 0 ? starts[first] : 0;
	const ends = last < words.length - 1 ? starts[last]! + words[last]!.text.length : text.length;
	return { text: text.slice(begins, ends), from: first, to: last + 1 };
}
