/** Which pixels of a page hold ink, at the scale words are placed at. */
import type { Rect } from '@ra-atr/document';

/** A picture's lightness, a byte a pixel, row by row. */
export interface Gray {
	readonly data: Uint8Array;
	readonly width: number;
	readonly height: number;
}

/** How much each pixel differs from the paper round it, 0 where there is no ink; `scale` of its pixels a page's. */
export interface Ink {
	readonly mask: Uint8Array;
	readonly width: number;
	readonly height: number;
	readonly scale: number;
}

/** Lines this far apart are placed at the page's own size or smaller; finer strokes would only add specks. */
export const PITCH_PX = 48;
/** The neighbourhood a pixel is compared with, in pixels at that scale, and how much darker ink is than it. */
const WINDOW = 41;
const HALF = WINDOW >> 1;
const DARKER = 0.2;

/** A table on a page, and how far apart its rows of writing are. */
export interface Table {
	readonly rect: Rect;
	readonly pitch: number;
}

/**
 * The ink of a page whose lines stand `pitch` pixels apart, without the ruled lines of its tables. In the rectangles of
 * `light` the writing is lighter than its ground, and its ink is how much lighter each pixel is.
 */
export function inkOf(
	page: Gray,
	pitch: number,
	light: readonly Rect[] = [],
	tables: readonly Table[] = [],
): Ink {
	const scale = Math.min(1, PITCH_PX / Math.max(1, pitch));
	const small = scale < 1 ? shrink(page, scale) : page;
	const { width, height } = small;
	const mask = darker(small);
	for (const rect of light) lighter(small, times(rect, scale), mask);
	const ink = { mask, width, height, scale };
	for (const { rect, pitch } of tables) clearRules(ink, times(rect, scale), pitch * scale);
	return ink;
}

/** A stroke longer than so many rows are apart, down or across, is a ruled line and no letter's. */
const RULED = { down: 2, across: 3 };

/** Takes a table's ruled lines from its ink: they would fill the white between its rows and between its words. */
function clearRules({ mask, width, height }: Ink, { x, y, w, h }: Rect, pitch: number): void {
	const around = { x: x - pitch / 2, y: y - pitch / 2, w: w + pitch, h: h + pitch };
	const [left, top, right, bottom] = pixelsOf(around, { width, height });
	const ruled: [start: number, step: number, length: number][] = [];
	const look = (start: number, step: number, length: number, longest: number) => {
		for (let i = 0, run = 0; i <= length; i++) {
			if (i < length && mask[start + i * step]! > 0) run++;
			else {
				if (run > longest) ruled.push([start + (i - run) * step, step, run]);
				run = 0;
			}
		}
	};
	for (let i = left; i < right; i++) look(top * width + i, width, bottom - top, RULED.down * pitch);
	for (let i = top; i < bottom; i++) look(i * width + left, 1, right - left, RULED.across * pitch);
	for (const [start, step, length] of ruled)
		for (let i = 0; i < length; i++) mask[start + i * step] = 0;
}

/** What differs from a ground by less than this is its grain. */
const GRAIN = 40;
/** Bands thinner than this are ruled lines: nothing is written on them. */
const THINNEST = 8;

/** A block in bands of one ground each, from its top: a table's headings often stand on another than the rest. */
export function groundsIn(page: Gray, rect: Rect): Rect[] {
	const [left, top, right, bottom] = pixelsOf(rect, page);
	const step = Math.max(1, Math.floor((right - left) / 300));
	const bands: { y: number; h: number; ground: number }[] = [];
	for (let y = top; y < bottom; y++) {
		const row: number[] = [];
		for (let x = left; x < right; x += step) row.push(page.data[y * page.width + x]!);
		// Letters cover less than half of a row of pixels.
		const ground = row.sort((a, b) => a - b)[row.length >> 1]!;
		const band = bands.at(-1);
		if (band && Math.abs(band.ground - ground) < GRAIN) band.h++;
		else bands.push({ y, h: 1, ground });
	}
	return bands.flatMap(({ y, h }) => (h < THINNEST ? [] : [{ x: left, y, w: right - left, h }]));
}

/** Whether what is written in a rectangle is lighter than its ground: the writing is what differs most from it. */
export function isLight(page: Gray, rect: Rect): boolean {
	const [left, top, right, bottom] = pixelsOf(rect, page);
	const counts = new Uint32Array(256);
	// Some 20 000 of its pixels are enough.
	const step = Math.max(1, Math.floor(Math.sqrt(((right - left) * (bottom - top)) / 20_000)));
	let all = 0;
	for (let y = top; y < bottom; y += step)
		for (let x = left; x < right; x += step, all++) counts[page.data[y * page.width + x]!]!++;
	let [ground, under] = [0, counts[0]!];
	while (ground < 255 && under < all / 2) under += counts[++ground]!;
	const lighter = counts.reduce((sum, count, v) => {
		const by = v - ground;
		return Math.abs(by) < GRAIN ? sum : sum + count * by * Math.abs(by);
	}, 0);
	return lighter > 0;
}

const times = ({ x, y, w, h }: Rect, scale: number): Rect => {
	return { x: x * scale, y: y * scale, w: w * scale, h: h * scale };
};

/** The pixels of a picture that lie in a rectangle, up to right and bottom and without them. */
export const pixelsOf = (
	{ x, y, w, h }: Rect,
	{ width, height }: Pick<Gray, 'width' | 'height'>,
) => {
	const inside = (value: number, most: number) => Math.min(Math.max(Math.round(value), 0), most);
	return [
		inside(x, width),
		inside(y, height),
		inside(x + w, width),
		inside(y + h, height),
	] as const;
};

/** The picture at `scale`, of at most 1, each pixel the mean of those it covers. */
export function shrink({ data, width, height }: Gray, scale: number): Gray {
	const w = Math.max(1, Math.round(width * scale));
	const h = Math.max(1, Math.round(height * scale));
	const columns = Uint32Array.from({ length: w + 1 }, (_, i) => Math.round((i * width) / w));
	const out = new Uint8Array(w * h);
	const sums = new Uint32Array(w);
	for (let y = 0; y < h; y++) {
		const from = Math.round((y * height) / h);
		const to = Math.max(from + 1, Math.round(((y + 1) * height) / h));
		sums.fill(0);
		for (let row = from; row < to; row++)
			for (let x = 0, at = row * width; x < w; x++)
				for (const end = row * width + columns[x + 1]!; at < end; at++) sums[x]! += data[at]!;
		for (let x = 0; x < w; x++)
			out[y * w + x] = sums[x]! / ((to - from) * Math.max(1, columns[x + 1]! - columns[x]!));
	}
	return { data: out, width: w, height: h };
}

/** Writes into a page's mask how much lighter than its neighbourhood each pixel of a rectangle is. */
function lighter(page: Gray, rect: Rect, mask: Uint8Array): void {
	const [left, top, right, bottom] = pixelsOf(rect, page);
	// With all that its pixels are compared with.
	const [x, y] = [Math.max(0, left - HALF - 1), Math.max(0, top - HALF - 1)];
	const width = Math.min(page.width, right + HALF) - x;
	const height = Math.min(page.height, bottom + HALF) - y;
	if (right <= left || bottom <= top) return;
	const turned = new Uint8Array(width * height);
	for (let row = 0; row < height; row++)
		for (let i = 0, at = (y + row) * page.width + x; i < width; i++)
			turned[row * width + i] = 255 - page.data[at + i]!;
	const found = darker({ data: turned, width, height });
	for (let row = top; row < bottom; row++) {
		const from = (row - y) * width - x;
		mask.set(found.subarray(from + left, from + right), row * page.width + left);
	}
}

/** Sauvola's threshold over whole-number sums: a pixel is ink where it is darker than its neighbourhood, by how much. */
function darker({ data, width, height }: Gray): Uint8Array {
	const inside = (i: number, size: number) => Math.min(Math.max(i, 0), size - 1);
	const area = WINDOW * WINDOW;
	/** Each column's pixels in the rows of the neighbourhood, and their squares, summed. */
	const sum = new Int32Array(width);
	const squares = new Int32Array(width);
	for (let y = -HALF - 1; y < HALF; y++)
		for (let x = 0, at = inside(y, height) * width; x < width; x++, at++) {
			sum[x]! += data[at]!;
			squares[x]! += data[at]! ** 2;
		}
	/** The columns that come in and go out as the neighbourhood moves on to a pixel. */
	const enters = Int32Array.from(sum, (_, x) => inside(x + HALF, width));
	const leaves = Int32Array.from(sum, (_, x) => inside(x - HALF - 1, width));
	const mask = new Uint8Array(width * height);
	for (let y = 0; y < height; y++) {
		const [below, above] = [inside(y + HALF, height) * width, inside(y - HALF - 1, height) * width];
		for (let x = 0; x < width; x++) {
			const enter = data[below + x]!;
			const leave = data[above + x]!;
			sum[x]! += enter - leave;
			squares[x]! += enter * enter - leave * leave;
		}
		let s = 0;
		let q = 0;
		for (let x = -HALF - 1; x < HALF; x++) {
			s += sum[inside(x, width)]!;
			q += squares[inside(x, width)]!;
		}
		const row = y * width;
		for (let x = 0; x < width; x++) {
			const enter = enters[x]!;
			const leave = leaves[x]!;
			s += sum[enter]! - sum[leave]!;
			q += squares[enter]! - squares[leave]!;
			const mean = s / area;
			const value = data[row + x]!;
			// The threshold is always under the mean, and most pixels are paper.
			if (value >= mean) continue;
			const spread = Math.sqrt(Math.max(q / area - mean * mean, 0));
			if (value < mean * (1 + DARKER * (spread / 128 - 1)))
				mask[row + x] = Math.max(1, mean - value);
		}
	}
	return mask;
}
