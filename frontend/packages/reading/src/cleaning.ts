/**
 * What is taken out of the model's answer before it is read as blocks: characters it did not finish, an empty first
 * element, marks within a block, and what it wrote twice. ra-atr's own file; the rules for the last two are others'.
 *
 * - An empty first element, and a block that repeats an earlier one exactly: the code NVIDIA ships with Nemotron Parse,
 *   as upstream's demo has it (`text_cleanup` there).
 * - A near repeat of a block, and the lines of a passage read again as another block: `serving/drop_repeated_blocks.py`
 *   of the model's repository (Gabriel/diffu-nemotron-parse-htr at a9ad658, OpenMDW-1.1), which its server runs on
 *   whole answers. It leaves streamed ones alone, and the model in the browser has no such server, so it is done here,
 *   as soon as a block is closed.
 */

/** A half-open range [start, end). */
export type Span = [number, number];
type Box = readonly [number, number, number, number];

export const NUMBER = String.raw`\d+(?:\.\d+)?`;
const START = `<x_${NUMBER}><y_${NUMBER}>`;
/** A block's class, a corner of it, or only one side of a corner. */
const MARK = new RegExp(`<class_[^<>]+>|(${START})|<[xy]_${NUMBER}>`, 'g');
/** What stands behind the corner that closes a block: its class, or nothing while that is still to come. */
const CLOSES = /<class_|\s*$/y;
/** text_cleanup.PREFIX. */
const EMPTY_PREFIX = new RegExp(
	String.raw`^[ \t]*${START}<class_[A-Za-z][A-Za-z_-]*>\s*(?=${START})`,
	'gm',
);
/** text_cleanup.BLOCK. */
const BLOCK = /<x_([\d.]+)><y_([\d.]+)>(.*?)<x_([\d.]+)><y_([\d.]+)><class_([^>]+)>/gs;

/** A block is a near repeat when so much of the two boxes together is in both, and so many of their words. */
const OVERLAP = 0.85;
const ALIKE = 0.8;
/** A line of so many letters is a copy when so few of them differ, and so much of the smaller block is in the other. */
const LINE_LETTERS = 25;
const LINE_COPY = 0.12;
const INSIDE = 0.5;

interface Written {
	cls: string;
	box: Box;
	text: string;
	/** Where its text begins. */
	at: number;
	/** The whole of it, with its marks. */
	span: Span;
}

const blocksOf = (answer: string): Written[] =>
	Array.from(
		answer.matchAll(BLOCK),
		({ 0: all, 1: x1, 2: y1, 3: text, 4: x2, 5: y2, 6: cls, index }) => ({
			cls: cls!,
			box: [parseFloat(x1!), parseFloat(y1!), parseFloat(x2!), parseFloat(y2!)],
			text: text!,
			at: index + `<x_${x1}><y_${y1}>`.length,
			span: [index, index + all.length],
		}),
	);

const areaOf = ([x1, y1, x2, y2]: Box): number => Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
const shared = (a: Box, b: Box): number =>
	areaOf([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);
const share = (part: number, whole: number): number => (whole > 0 ? part / whole : 0);

const withoutTags = (text: string): string => text.replace(/<[^>]+>/g, ' ');
const wordsOf = (text: string): Set<string> =>
	new Set(withoutTags(text).toLowerCase().match(/\S+/g));

/** The words that both have, among those that either has. */
function alike(a: string, b: string): number {
	const [one, other] = [wordsOf(a), wordsOf(b)];
	const all = one.union(other).size;
	return all === 0 ? 1 : one.intersection(other).size / all;
}

/** Characters that the model began and did not finish: a decoder writes a mark for their bytes. */
const unfinished = (answer: string): Span[] =>
	Array.from(answer.matchAll(/\ufffd+/g), ({ 0: marks, index }) => [index, index + marks.length]);

/**
 * Corners and classes within a block: in a long table the model begins it once more and goes on with its rows, or
 * names its class without having closed it.
 */
function strayMarks(answer: string): Span[] {
	let isOpen = false;
	return Array.from(answer.matchAll(MARK)).flatMap(({ 0: mark, 1: corner, index }): Span[] => {
		const end = index + mark.length;
		CLOSES.lastIndex = end;
		const closes = !mark.startsWith('<class_') && CLOSES.test(answer);
		if (isOpen && !closes) return [[index, end]];
		isOpen = !closes && corner !== undefined;
		return [];
	});
}

/** The first element of an answer when it holds nothing: its class follows its corner at once. */
const emptyFirst = (answer: string): Span[] =>
	answer.includes('```') || /<class_(?:Code|Formula)>/.test(answer)
		? []
		: Array.from(answer.matchAll(EMPTY_PREFIX), ({ 0: all, index }) => [index, index + all.length]);

/** Blocks like an earlier one of their class: the same, or in its place with its words. */
function repeatedBlocks(answer: string): Span[] {
	const kept: Written[] = [];
	return blocksOf(answer).flatMap((block) => {
		const again = kept.some(({ cls, box, text }) => {
			if (cls !== block.cls) return false;
			if (text === block.text && box.every((side, i) => side === block.box[i])) return true;
			const both = shared(box, block.box);
			return (
				share(both, areaOf(box) + areaOf(block.box) - both) >= OVERLAP &&
				alike(text, block.text) >= ALIKE
			);
		});
		if (!again) kept.push(block);
		return again ? [block.span] : [];
	});
}

/** A line's letters, one an item: a register's lines differ in their figures and are no copies for the rest. */
const lettersOf = (line: string): string[] => [
	...withoutTags(line)
		.replace(/[\p{Nd}.\-–—_„\s]+/gu, ' ')
		.trim(),
];

/** The Levenshtein distance of two lines. */
function edits(a: readonly string[], b: readonly string[]): number {
	let before = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (const [i, letter] of a.entries()) {
		const now = [i + 1];
		for (const [j, other] of b.entries())
			now.push(Math.min(before[j + 1]! + 1, now[j]! + 1, before[j]! + (letter === other ? 0 : 1)));
		before = now;
	}
	return before.at(-1)!;
}

function isCopy(a: readonly string[], b: readonly string[]): boolean {
	const most = LINE_COPY * Math.max(a.length, b.length);
	return Math.abs(a.length - b.length) < most && edits(a, b) < most;
}

/**
 * Lines that copy one of an earlier block they lie over: a passage read again, a few letters different, as a block that
 * covers part of the first. Measured upstream: on the 39 of 53,435 pages with such passages 21.2 % of the characters
 * are wrong without the copies, 32.6 % with them.
 */
function copiedLines(answer: string): Span[] {
	const earlier: { cls: string; box: Box; lines: string[][] }[] = [];
	return blocksOf(answer).flatMap(({ cls, box, text, at, span }) => {
		const under = earlier
			.filter(
				(e) =>
					e.cls === cls &&
					share(shared(e.box, box), Math.min(areaOf(e.box), areaOf(box))) >= INSIDE,
			)
			.flatMap(({ lines }) => lines);
		const lines: string[][] = [];
		const cuts: Span[] = [];
		let kept = 0;
		let hasText = false;
		for (const line of text.split('\n')) {
			const end = at + line.length;
			const letters = lettersOf(line);
			const long = letters.length >= LINE_LETTERS;
			if (long && under.some((other) => isCopy(letters, other))) {
				// With one of the line breaks beside it.
				cuts.push(kept ? [at - 1, end] : [at, end + 1]);
			} else {
				kept++;
				hasText ||= line.trim() !== '';
				if (long) lines.push(letters);
			}
			at = end + 1;
		}
		earlier.push({ cls, box, lines });
		return cuts.length && !hasText ? [span] : cuts;
	});
}

export interface Cleaned {
	text: string;
	/** Where in the answer a character of `text` stands. */
	placeOf: (at: number) => number;
}

/** The answer as it is read. While it is written, the block that is not closed yet stays as it is. */
export function cleaned(answer: string): Cleaned {
	let text = answer;
	const taken: Span[][] = [];
	for (const find of [unfinished, emptyFirst, strayMarks, repeatedBlocks, copiedLines]) {
		const cuts = find(text);
		if (cuts.length === 0) continue;
		taken.unshift(cuts);
		let from = 0;
		let left = '';
		for (const [start, end] of cuts) {
			left += text.slice(from, start);
			from = end;
		}
		text = left + text.slice(from);
	}
	const placeOf = (at: number): number =>
		taken.reduce((place, cuts) => {
			for (const [start, end] of cuts) {
				if (place < start) break;
				place += end - start;
			}
			return place;
		}, at);
	return { text, placeOf };
}
