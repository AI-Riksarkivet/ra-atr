/**
 * How much of a page its reading passed over: the share of its height that has writing on which no word stands.
 *
 * The page reader now and then begins in the middle of a page or jumps over a paragraph, and is as sure of its answer as
 * of any other. The picture shows it. A row of the page is written when it has about as many strokes as the rows of the
 * words that were read; the dark board round a page, ruled lines and the flourishes of a heading are no writing. The
 * rule and its limits are those with which the archive's pages were read.
 */
import type { Rect } from '@ra-atr/document';
import { pixelsOf, shrink, type Gray } from './word-places/ink.ts';
import { median } from './word-places/strip.ts';

/** The picture is looked at so many rows high. The other lengths are rows and columns of that. */
const HIGH = 1000;
/** Fewer words say nothing of a page's ink: most pages with fewer are backs with the front shining through. */
const WORDS = 3;
/** Ink has this share of the read words' contrast with the paper: writing that shines through from the back has less. */
const INK = 0.55;
/** No ink has less contrast, in grey levels, however faint the read words are. */
const FAINT = 18;
/** Darker than this share of the paper under the read words is the board, or a shadow. */
const PAPER = 0.6;
/** A vertical line as long is ruled, or a fold. */
const RULE = 45;
/** A written row has at least so many strokes, as dense as this share of a read row's. */
const STROKES = { least: 7, share: 0.35 };
/** How far in from the page's edges writing is looked for where no word stands, as a share of its width. */
const BESIDE = 0.12;
/** So many rows without a word are looked at. */
const GAP = 45;
/** A stretch is written where this share of so many rows round each is. */
const WINDOW = { rows: 41, filled: 0.4 };
/** The shortest stretch, two lines of small writing. */
const STRETCH = 30;

type Run = [start: number, end: number];

/** The share of the page's height with writing and none of `words`; null where they are too few to say. */
export function passedOver(page: Gray, words: readonly Rect[]): number | null {
	if (page.height < HIGH) return null;
	const small = shrink(page, HIGH / page.height);
	const scale = small.height / page.height;
	const boxes = words.flatMap(({ x, y, w, h }) => {
		const scaled = { x: x * scale, y: y * scale, w: w * scale, h: h * scale };
		const [left, top, right, bottom] = pixelsOf(scaled, small);
		return right - left > 5 && bottom - top > 3 ? [[left, top, right, bottom] as const] : [];
	});
	if (boxes.length < WORDS) return null;
	return stretches(small, boxes).reduce((sum, [a, b]) => sum + b - a, 0) / small.height;
}

type Box = readonly [left: number, top: number, right: number, bottom: number];

function stretches(grey: Gray, boxes: readonly Box[]): Run[] {
	const { data, width, height } = grey;
	const paper = paperOf(grey);
	const under = (box: Box, share: number, of: (at: number) => number) => {
		const found: number[] = [];
		for (let y = box[1]; y < box[3]; y++)
			for (let x = box[0]; x < box[2]; x++) found.push(of(y * width + x));
		return found.sort((a, b) => a - b)[Math.floor(share * (found.length - 1))]!;
	};
	const ofWords = median(boxes.map((box) => under(box, 0.92, (at) => paper[at]! - data[at]!)));
	const underWords = median(boxes.map((box) => under(box, 0.5, (at) => paper[at]!)));
	const [least, darkest] = [Math.max(FAINT, INK * ofWords), PAPER * underWords];
	const ink = data.map((value, at) => (paper[at]! - value > least && paper[at]! > darkest ? 1 : 0));
	clearRuled(ink, width, height);

	const read = new Uint8Array(width * height);
	for (const [left, top, right, bottom] of boxes)
		for (let y = top; y < bottom; y++) read.fill(1, y * width + left, y * width + right);
	const left = Math.min(Math.floor(BESIDE * width), ...boxes.map((box) => box[0]));
	const right = Math.max(Math.floor((1 - BESIDE) * width), ...boxes.map((box) => box[2]));
	/** Each stroke counts once a row, however wide it is. */
	const begins = (row: number, x: number) => x > 0 && ink[row + x]! > ink[row + x - 1]!;
	const dense: number[] = [];
	const free = new Uint8Array(height).fill(1);
	for (let y = 0; y < height; y++) {
		let [strokes, covered] = [0, 0];
		for (let x = 0, row = y * width; x < width; x++)
			if (read[row + x]) {
				covered++;
				if (begins(row, x)) strokes++;
			}
		if (covered === 0) continue;
		dense.push(strokes / covered);
		free.fill(0, Math.max(0, y - 4), y + 5);
	}
	const density = STROKES.share * median(dense);
	const written = Uint8Array.from({ length: height }, (_, y) => {
		let [count, first, last] = [0, 0, 0];
		for (let x = left; x < right; x++)
			if (begins(y * width, x)) {
				if (count++ === 0) first = x;
				last = x;
			}
		return count >= STROKES.least && count / (last - first + 1) > density ? 1 : 0;
	});
	return runs(free, GAP).flatMap(([start, end]) => {
		const reach = WINDOW.rows >> 1;
		const filled = Uint8Array.from({ length: end - start }, (_, i) => {
			const [from, to] = [Math.max(start, start + i - reach), Math.min(end, start + i + reach + 1)];
			const rows = written.subarray(from, to).reduce((sum, is) => sum + is, 0);
			return rows > WINDOW.filled * WINDOW.rows ? 1 : 0;
		});
		return runs(filled, STRETCH);
	});
}

/** How bright the paper is round each place: the brightest near it, evened out. */
function paperOf({ data, width, height }: Gray): Uint8Array {
	const across = along(data, width, height, brightest(6));
	const both = along(across, height, width, brightest(6));
	return along(along(both, width, height, mean(12)), height, width, mean(12));
}

type Filter = (row: Uint8Array, out: Uint8Array) => void;

/** Each row through a filter, and the picture turned over its diagonal: two of them go across and down. */
function along(data: Uint8Array, width: number, height: number, filter: Filter): Uint8Array {
	const turned = new Uint8Array(data.length);
	const out = new Uint8Array(width);
	for (let y = 0; y < height; y++) {
		filter(data.subarray(y * width, (y + 1) * width), out);
		for (let x = 0; x < width; x++) turned[x * height + y] = out[x]!;
	}
	return turned;
}

const brightest =
	(reach: number): Filter =>
	(row, out) => {
		for (let i = 0; i < row.length; i++) {
			let most = 0;
			for (let j = Math.max(0, i - reach); j <= Math.min(row.length - 1, i + reach); j++)
				if (row[j]! > most) most = row[j]!;
			out[i] = most;
		}
	};

const mean =
	(reach: number): Filter =>
	(row, out) => {
		const last = row.length - 1;
		/** Beyond its ends the row is seen as in a mirror. */
		const at = (i: number) => row[Math.min(last, Math.abs(i > last ? 2 * last - i : i))]!;
		let sum = 0;
		for (let i = -reach; i <= reach; i++) sum += at(i);
		for (let i = 0; i <= last; i++) {
			out[i] = Math.round(sum / (2 * reach + 1));
			sum += at(i + reach + 1) - at(i - reach);
		}
	};

/** Takes the vertical lines from the ink, also those that lean a little. */
function clearRuled(ink: Uint8Array, width: number, height: number): void {
	const isNear = (y: number, x: number) => {
		const at = y * width + x;
		return ink[at]! || (x > 0 && ink[at - 1]!) || (x < width - 1 && ink[at + 1]!);
	};
	const ruled: [x: number, run: Run][] = [];
	for (let x = 0; x < width; x++) {
		const column = Uint8Array.from({ length: height }, (_, y) => (isNear(y, x) ? 1 : 0));
		for (const run of runs(column, RULE)) ruled.push([x, run]);
	}
	for (const [x, [start, end]] of ruled)
		for (let y = start; y < end; y++)
			ink.fill(0, y * width + Math.max(0, x - 1), y * width + Math.min(width, x + 2));
}

/** Where at least so many of these stand on end. */
function runs(row: Uint8Array, least: number): Run[] {
	const found: Run[] = [];
	for (let i = 0, start = 0; i <= row.length; i++) {
		if (row[i]) continue;
		if (i - start >= least) found.push([start, i]);
		start = i + 1;
	}
	return found;
}
