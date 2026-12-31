/**
 * The lines of a part of a page that was read by itself (`beside.ts`), put into the page's answer.
 *
 * The part has the ends of the lines round it too, and what stands there may be in the text already, read a little
 * differently. So a line is put in only where no word of the page stands, and only if the text has nothing like it. It
 * comes after the line that it stands under, or before the one that it stands over. Where a region should be by the
 * model's own frame is not asked: that is often off, and the words are not. The rule is that with which the archive's
 * pages were read.
 */
import type { Rect, Size } from '@ra-atr/document';
import type { Block } from './answer.ts';
import { AROUND, type ReadLine } from './beside.ts';
import { median } from './word-places/strip.ts';
import type { ReaderWord } from './words.ts';

export interface Answer {
	blocks: readonly Block[];
	/** With their boxes in pixels of the page. */
	words: readonly ReaderWord[];
}

/** A line of an answer by where it stands there; its place is in shares of the page. */
interface Held extends ReadLine {
	block: number;
	line: number;
	words: readonly ReaderWord[];
}

/** Lines that go before this one of a block, or before a block as one of their own. */
interface Insert {
	block: number;
	line?: number;
	lines: readonly Held[];
}

/** The least room, as a share of the page's width, of a word that is known only to stand between two others. */
const NARROW = 0.01;
/** With fewer new letters it is mostly the end of a line that stands beside the part. */
const MORE = 30;
/** A line that is so much like a piece of the text is in it already. */
const ALIKE = 0.7;
/** A word this close to a line that was read stands on it, as a share of the page's height. */
const UPON = 0.004;
/** A line that shares so much of the narrower one's width with a passage stands over or under it. */
const UNDER = 0.5;
/** A leaf below that sticks out beside this one: its strip is so narrow, and so many of its lines begin within a word. */
const [STRIP, WITHIN] = [0.33, 0.35];
/** On a left page its strips stand where the margin notes do. There only their short lines tell, in letters a line. */
const STUBS = 8;
/** How a line of a list begins, also "h Lorentz" (Herr). */
const NAME = /^[^\p{L}\p{N}]*(?:\p{L}[^\p{L}\p{N}]+)?[\p{Lu}\p{N}]/u;

/** The lines of an answer of which at least one word has a place. */
export function placedLines({ blocks, words }: Answer, { width, height }: Size): Held[] {
	const found: Held[] = [];
	for (const [block, inBlock] of Map.groupBy(words, (word) => word.block))
		for (const [line, inLine] of Map.groupBy(inBlock, (word) => word.line)) {
			const boxes = inLine.flatMap(({ box }) => (box && box[2] > box[0] ? [box] : []));
			const text = blocks[block]?.lines[line];
			if (text === undefined || boxes.length === 0) continue;
			const x = Math.min(...boxes.map(([left]) => left)) / width;
			// One stray word cannot move the median.
			const y = median(boxes.map(([, top]) => top)) / height;
			const right = Math.max(...boxes.map((box) => box[2])) / width;
			const bottom = median(boxes.map((box) => box[3])) / height;
			found.push({ block, line, text, words: inLine, x, y, w: right - x, h: bottom - y });
		}
	return found.toSorted((a, b) => a.block - b.block || a.line - b.line);
}

/**
 * The page's answer with the new lines of what was read of its `part`, and how many words they have; undefined where
 * they bring nothing. `side`: which page of an opening it is.
 */
export function putIn(
	page: Answer,
	{ part, answer }: { part: Rect; answer: Answer },
	size: Size,
	side?: 'left' | 'right',
): (Answer & { gained: number }) | undefined {
	const held = placedLines(page, size);
	const own = placedLines({ ...answer, words: within(answer.words, part, size) }, size);
	const lines = newLines(own, held, page, size);
	if (lines.length === 0 || isOfOtherLeaf(lines, side)) return;
	const inserts = runsOf(lines).map((run) => placeOf(run, held, page.blocks));
	const gained = lines.reduce((sum, { words }) => sum + words.length, 0);
	return { ...withInserts(page, inserts), gained };
}

/**
 * The words of an answer to a part, each with a place on it. One whose box lies beside it gets the room between its
 * neighbours on the line. A line without a word on the part gets no place, and so is not put in.
 */
function within(words: readonly ReaderWord[], part: Rect, { width, height }: Size): ReaderWord[] {
	const [left, right] = [part.x * width, (part.x + part.w) * width];
	const [top, bottom] = [part.y * height, (part.y + part.h) * height];
	/** Beyond that the sheet is empty, and a word there has a wrong place. */
	const isOn = ({ box }: ReaderWord) => {
		if (!box) return false;
		const [x, y] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
		const [across, down] = [AROUND.x * width, AROUND.y * height];
		return x >= left - across && x <= right + across && y >= top - down && y <= bottom + down;
	};
	const ofLine = Map.groupBy(words, ({ block, line }) => `${block} ${line}`);
	return [...ofLine.values()].flatMap((line) => {
		const on = line.map(isOn);
		const known = line.flatMap(({ box }, i) => (on[i] && box ? [box] : []));
		if (known.length === 0) return line.map(({ box: _, looked: __, ...word }) => word);
		const [y0, y1] = [median(known.map((box) => box[1])), median(known.map((box) => box[3]))];
		return line.map((word, i): ReaderWord => {
			if (on[i]) return word;
			const before = line[on.lastIndexOf(true, i)]?.box?.[2] ?? left;
			const next = on.indexOf(true, i);
			const after = (next < 0 ? undefined : line[next]!.box?.[0]) ?? right;
			const [x0, x1] = [Math.min(before, after), Math.max(before, after)];
			const wider = Math.max(0, NARROW * width - (x1 - x0)) / 2;
			const { looked: _, ...known } = word;
			return { ...known, box: [Math.max(0, x0 - wider), y0, Math.min(width, x1 + wider), y1] };
		});
	});
}

/** Only the letters and figures of a text, small. */
const lettersOf = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The lines of a part that the page lacks. A short one of a new passage is new though the page has such words elsewhere. */
function newLines(
	ofPart: readonly Held[],
	ofPage: readonly Held[],
	{ blocks }: Answer,
	size: Size,
): readonly Held[] {
	const free = ofPart.filter((line) => !standsOn(line, ofPage, size));
	const text = lettersOf(blocks.flatMap(({ lines }) => lines).join(''));
	const unlike = free.filter((line) => likeness(lettersOf(line.text), text) < ALIKE);
	const count = (lines: readonly Held[]) =>
		lines.reduce((sum, line) => sum + lettersOf(line.text).length, 0);
	const news = count(unlike);
	if (news < MORE) return [];
	return news >= 0.5 * count(free) ? free : unlike;
}

/** Whether at least half of a line, by its letters, stands where these do. */
function standsOn(line: Held, lines: readonly Held[], { width, height }: Size): boolean {
	let [all, on] = [0, 0];
	for (const { text, box } of line.words) {
		if (!box || box[2] <= box[0]) continue;
		const [x, y] = [(box[0] + box[2]) / 2 / width, (box[1] + box[3]) / 2 / height];
		all += text.length;
		const isOn = lines.some(
			(of) => x >= of.x && x <= of.x + of.w && y >= of.y - UPON && y <= of.y + of.h + UPON,
		);
		if (isOn) on += text.length;
	}
	return 2 * on >= all;
}

/**
 * How like the most similar piece of a text a line is, 0 to 1: the share of their letters that both have in the same
 * order. The piece is the one that takes the fewest letters added and left out to make the line of it.
 */
export function likeness(line: string, text: string): number {
	const length = line.length;
	if (length === 0) return 1;
	/** By how many letters of the text have been seen: the changes so far, and where the piece begins. */
	let changes = new Uint32Array(text.length + 1);
	let begins = Uint32Array.from(changes, (_, at) => at);
	for (let i = 1; i <= length; i++) {
		const next = new Uint32Array(text.length + 1).fill(i, 0, 1);
		const from = new Uint32Array(text.length + 1);
		for (let j = 1; j <= text.length; j++) {
			const [without, added] = [changes[j]! + 1, next[j - 1]! + 1];
			const same = line[i - 1] === text[j - 1] ? changes[j - 1]! : Infinity;
			const least = Math.min(same, without, added);
			next[j] = least;
			// Of several pieces the longest: it has more of the line.
			from[j] = Math.min(
				same === least ? begins[j - 1]! : j,
				without === least ? begins[j]! : j,
				added === least ? from[j - 1]! : j,
			);
		}
		[changes, begins] = [next, from];
	}
	let best = 0;
	for (let j = 0; j <= text.length; j++) {
		const piece = j - begins[j]!;
		best = Math.max(best, (length + piece - changes[j]!) / (length + Math.max(length, piece)));
	}
	return best;
}

/** Whether new lines are those of a leaf that lies under this page's and sticks out beside it: it has its own picture. */
function isOfOtherLeaf(lines: readonly Held[], side?: 'left' | 'right'): boolean {
	const left = Math.min(...lines.map(({ x }) => x));
	const right = Math.max(...lines.map(({ x, w }) => x + w));
	const cut = lines.filter(({ text }) => !NAME.test(text)).length / lines.length;
	if (right - left >= STRIP || cut < WITHIN) return false;
	if (side !== 'left') return left > 0.5;
	const letters = lines.reduce((sum, { text }) => sum + lettersOf(text).length, 0);
	return right < 0.5 && letters < STUBS * lines.length;
}

/** The lines that follow each other in one block of the answer. */
function runsOf(lines: readonly Held[]): Held[][] {
	const runs: Held[][] = [];
	for (const line of lines) {
		const last = runs.at(-1)?.at(-1);
		if (last?.block === line.block && last.line + 1 === line.line) runs.at(-1)!.push(line);
		else runs.push([line]);
	}
	return runs;
}

const middleOf = ({ y, h }: Rect): number => y + h / 2;

/**
 * Where these lines go: after the line that they stand under and those of its block that stand beside them on the left;
 * else before the line that they stand over; else, in a margin, before the first block that begins lower on the page.
 */
function placeOf(lines: Held[], held: readonly Held[], blocks: readonly Block[]): Insert {
	const [first] = lines as [Held, ...Held[]];
	const left = Math.min(...lines.map(({ x }) => x));
	const right = Math.max(...lines.map(({ x, w }) => x + w));
	const bottom = Math.max(...lines.map(({ y, h }) => y + h));
	const isShared = ({ x, w }: Rect) =>
		Math.min(x + w, right) - Math.max(x, left) >= UNDER * Math.min(w, right - left);
	const near = held.filter(isShared);
	const over = near.filter((line) => middleOf(line) < middleOf(first));
	if (over.length > 0) {
		let last = over.reduce((a, b) => (middleOf(b) >= middleOf(a) ? b : a));
		for (const line of held) {
			const follows = line.block === last.block && line.line === last.line + 1;
			if (follows && line.x + line.w < left && middleOf(line) < bottom) last = line;
		}
		const isLast = last.line + 1 === blocks[last.block]!.lines.length;
		return isLast
			? { block: last.block + 1, lines }
			: { block: last.block, line: last.line + 1, lines };
	}
	const [below, ...others] = near;
	if (below) {
		const { block, line } = others.reduce((a, b) => (middleOf(b) < middleOf(a) ? b : a), below);
		return line === 0 ? { block, lines } : { block, line, lines };
	}
	const top = Math.min(...lines.map(({ y }) => y));
	const lower = [...Map.groupBy(held, ({ block }) => block)].find(([, ofBlock]) =>
		ofBlock.every(({ y }) => y > top),
	);
	return { block: lower?.[0] ?? blocks.length, lines };
}

type Box = NonNullable<Block['box']>;

const boxRound = (lines: readonly Held[]): Box => [
	Math.min(...lines.map(({ x }) => x)),
	Math.min(...lines.map(({ y }) => y)),
	Math.max(...lines.map(({ x, w }) => x + w)),
	Math.max(...lines.map(({ y, h }) => y + h)),
];

/** The box that holds both, whichever of its corners comes first. */
const both = (a: Readonly<Box>, b: Readonly<Box>): Box => [
	Math.min(a[0], a[2], b[0], b[2]),
	Math.min(a[1], a[3], b[1], b[3]),
	Math.max(a[0], a[2], b[0], b[2]),
	Math.max(a[1], a[3], b[1], b[3]),
];

function withInserts({ blocks, words }: Answer, inserts: readonly Insert[]): Answer {
	const all: Block[] = [];
	const placed: ReaderWord[] = [];
	const ofBlock = Map.groupBy(words, ({ block }) => block);
	/** From the top of the page, where several come to one place. */
	const sorted = inserts.toSorted((a, b) => middleOf(a.lines[0]!) - middleOf(b.lines[0]!));
	const take = (line: Held, at: number) =>
		placed.push(...line.words.map((word) => ({ ...word, block: all.length, line: at })));
	for (let i = 0; i <= blocks.length; i++) {
		for (const { lines } of sorted.filter(({ block, line }) => block === i && line === undefined)) {
			lines.forEach(take);
			all.push({
				cls: 'Text',
				box: boxRound(lines),
				isOpen: false,
				lines: lines.map(({ text }) => text),
			});
		}
		const block = blocks[i];
		if (!block) break;
		const within = sorted.filter(({ block, line }) => block === i && line !== undefined);
		const ofLine = Map.groupBy(ofBlock.get(i) ?? [], ({ line }) => line);
		const texts: string[] = [];
		block.lines.forEach((text, n) => {
			for (const { lines } of within.filter(({ line }) => line === n))
				for (const line of lines) {
					take(line, texts.length);
					texts.push(line.text);
				}
			for (const word of ofLine.get(n) ?? [])
				placed.push({ ...word, block: all.length, line: texts.length });
			texts.push(text);
		});
		const box =
			block.box && within.reduce((box, { lines }) => both(box, boxRound(lines)), block.box);
		all.push(within.length > 0 ? { ...block, box, lines: texts } : block);
	}
	return { blocks: all, words: placed };
}
