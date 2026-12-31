/**
 * Whether the boxes that a model gave for a page's regions lie beside its writing. General models often place them
 * wrongly, each page in a way of its own, so they cannot be put right: a person can only be told.
 *
 * It is seen by the ink that no box holds, and, on a page so full that a box moved down holds other lines, by the letters
 * that lie across the edges of the boxes. Only pieces as large as letters and words count, for of all that is dark on an
 * archive's scan about half is the board round the page, its edges and its stains. Tried on 33 printed pages, each read
 * eight times by three general models: it told half of the answers with a tenth of the words or more outside their box,
 * four in five of those with a third, and one of 176 that were right.
 */
import type { Rect } from '@ra-atr/document';
import { type Gray, inkOf, PITCH_PX, shrink } from './word-places/ink.ts';

/** The picture is looked at so many rows high. The other lengths are pixels of that. */
const HIGH = 1400;
/** From this share of the writing without a box they are said to be wrong, */
const LEAST = 0.25;
/**
 * or from so many edges, and this share of all, that are cut: letters cover this share of such an edge, and it goes
 * through the middle half of each.
 */
const CUT = { least: 4, share: 0.25, covered: 0.2, middle: 0.25 };
/** A narrower box, as a share of the page's width, has too few letters at its edges. */
const NARROW = 0.05;
/** A piece of writing has so many pixels, is so high, */
const PIECE = { pixels: 6, high: 4 };
/** and at most as large as these shares of the page. A flatter one is a ruled line. */
const LARGEST = { high: 0.05, wide: 0.25, flat: 12 };
/** Fewer pieces are no writing to go by. */
const PIECES = 30;
/** A box may end this share of the page before its letters do. */
const LEEWAY = 0.006;

/** A box that a model gave; `isText`: lines stand in it, and it is no table, formula or picture. */
export interface Given {
	rect: Rect;
	isText: boolean;
}

export function isAstray(page: Gray, boxes: readonly Given[]): boolean {
	if (boxes.length === 0) return false;
	const scale = Math.min(1, HIGH / page.height);
	const small = scale < 1 ? shrink(page, scale) : page;
	const { mask, width, height } = inkOf(small, PITCH_PX);
	const [across, down] = [LEEWAY * width, LEEWAY * height];
	const wide = boxes.map(({ rect: { x, y, w, h } }) => ({
		left: x * scale - across,
		top: y * scale - down,
		right: (x + w) * scale + across,
		bottom: (y + h) * scale + down,
	}));
	const pieces = piecesOf(mask, width, height);
	if (pieces.length < PIECES) return false;
	let [all, outside] = [0, 0];
	for (const { x, y, pixels } of pieces) {
		all += pixels;
		const isHeld = wide.some(
			(box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
		);
		if (!isHeld) outside += pixels;
	}
	if (outside > LEAST * all) return true;

	const edges = boxes
		.filter(({ rect, isText }) => isText && rect.w * scale >= NARROW * width)
		.flatMap(({ rect: { x, y, w, h } }) =>
			[y, y + h].map((at) => ({ y: at * scale, left: x * scale, right: (x + w) * scale })),
		);
	const cut = edges.filter(({ y, left, right }) => {
		const across = pieces.filter(
			(piece) =>
				piece.x >= left && piece.x <= right && Math.abs(piece.y - y) < CUT.middle * piece.h,
		);
		return across.reduce((sum, { w }) => sum + w, 0) > CUT.covered * (right - left);
	}).length;
	return cut >= CUT.least && cut > CUT.share * edges.length;
}

/** What hangs together of the ink and is as large as letters or words: the middle of each, its size and its pixels. */
function piecesOf(mask: Uint8Array, width: number, height: number) {
	const isSeen = new Uint8Array(mask.length);
	const pieces: { x: number; y: number; w: number; h: number; pixels: number }[] = [];
	const open: number[] = [];
	for (let from = 0; from < mask.length; from++) {
		if (!mask[from] || isSeen[from]) continue;
		let [pixels, left, right, top, bottom] = [0, width, 0, height, 0];
		open.push(from);
		isSeen[from] = 1;
		for (let at = open.pop(); at !== undefined; at = open.pop()) {
			const x = at % width;
			const y = (at - x) / width;
			pixels++;
			[left, right] = [Math.min(left, x), Math.max(right, x)];
			[top, bottom] = [Math.min(top, y), Math.max(bottom, y)];
			for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++)
				for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
					const next = ny * width + nx;
					if (!mask[next] || isSeen[next]) continue;
					isSeen[next] = 1;
					open.push(next);
				}
		}
		const [w, h] = [right - left + 1, bottom - top + 1];
		const isLarge = h > LARGEST.high * height || w > LARGEST.wide * width || w > LARGEST.flat * h;
		if (pixels >= PIECE.pixels && h >= PIECE.high && !isLarge)
			pieces.push({ x: (left + right) / 2, y: (top + bottom) / 2, w, h, pixels });
	}
	return pieces;
}
