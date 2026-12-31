/**
 * The text that a page of a PDF holds. Such a file does not say what a line or a paragraph is, nor in which order they are
 * read: it has pieces of text, each with its place. Lines are made of those that follow each other closely, and regions of
 * lines that stand below one another.
 */
import { boundsOf, type Rect, type Size } from '../page.ts';
import { readingOrder } from '../reading-order.ts';
import { pageOf, type ReadBlock, type Transcription } from './blocks.ts';

/** A piece of text, in the pixels of the page as it is drawn. */
export interface PdfPiece {
	text: string;
	/** Where its baseline begins. */
	x: number;
	y: number;
	/** Where the text goes from there, one long: to the right, and down. */
	along: readonly [x: number, y: number];
	width: number;
	/** Of its letters, and how much of that stands above the baseline, from 0 to 1. */
	height: number;
	ascent: number;
}

/** All as shares of the height of the letters. */
const LINE = {
	/** The next piece stands at most so far from the last one, and begins at most so far before its end. */
	gap: 1.8,
	/** So far where the file does not have it as the next one: it can be of another column. */
	near: 0.6,
	back: 0.6,
	/** And its baseline is at most so much higher or lower. */
	off: 0.5,
	/** From here on there is a blank between the two. */
	blank: 0.15,
};
const REGION = {
	/** White between two lines of one region, at most. */
	gap: 0.9,
	/** The one line's letters are at most so many times as high as the other's. */
	size: 1.35,
};

/** How the page is turned to have the text upright: a quarter turn, one, two or three times. */
type Turns = 0 | 1 | 2 | 3;

/** A place on the page as it is where the text stands upright. The page's corner need not be at 0 there. */
const UPRIGHT = [
	(x: number, y: number) => [x, y],
	(x: number, y: number) => [y, -x],
	(x: number, y: number) => [-x, -y],
	(x: number, y: number) => [-y, x],
] as const satisfies readonly ((x: number, y: number) => [number, number])[];

const turnsOf = ([x, y]: PdfPiece['along']): Turns =>
	((Math.round(Math.atan2(y, x) / (Math.PI / 2)) + 4) % 4) as Turns;

/** A piece where the text stands upright. */
interface Placed {
	text: string;
	/** Which of the file's pieces it is. */
	at: number;
	isAfterBlank: boolean;
	from: number;
	to: number;
	/** Its baseline, where it begins and where it ends. */
	base: number;
	end: number;
	top: number;
	height: number;
}

interface PdfLine {
	pieces: Placed[];
	rect: Rect;
	height: number;
}

/** The same rectangle on the page as it lies. */
function lying({ x, y, w, h }: Rect, turns: Turns): Rect {
	const back = UPRIGHT[((4 - turns) % 4) as Turns];
	const [one, other] = [back(x, y), back(x + w, y + h)];
	return {
		x: Math.min(one[0], other[0]),
		y: Math.min(one[1], other[1]),
		w: turns % 2 ? h : w,
		h: turns % 2 ? w : h,
	};
}

/** Those that can be seen on the page, by how they are turned. */
function placedIn(pieces: readonly PdfPiece[], { width, height }: Size): Map<Turns, Placed[]> {
	const all = new Map<Turns, Placed[]>();
	let isAfterBlank = false;
	let at = 0;
	for (const { text, x, y, along, width: long, height: high, ascent } of pieces) {
		if (!text.trim()) {
			isAfterBlank = true;
			continue;
		}
		const [endX, endY] = [x + along[0] * long, y + along[1] * long];
		const [midX, midY] = [(x + endX) / 2, (y + endY) / 2];
		const isSeen = midX >= 0 && midX <= width && midY >= 0 && midY <= height;
		if (isSeen && long > 0 && high > 0) {
			const turns = turnsOf(along);
			const [from, base] = UPRIGHT[turns](x, y);
			const [to, end] = UPRIGHT[turns](endX, endY);
			const top = Math.min(base, end) - ascent * high;
			const own = all.get(turns) ?? [];
			own.push({ text, at, isAfterBlank, from, to, base, end, top, height: high });
			all.set(turns, own);
		}
		isAfterBlank = false;
		at++;
	}
	return all;
}

/** Each piece goes to the line whose end it stands nearest, from left to right. */
function linesOf(placed: readonly Placed[]): PdfLine[] {
	const lines: Placed[][] = [];
	/** Those that another piece can still go to. */
	let open: Placed[][] = [];
	for (const piece of placed.toSorted((a, b) => a.from - b.from)) {
		open = open.filter((line) => piece.from - line.at(-1)!.to <= LINE.gap * line.at(-1)!.height);
		let best: Placed[] | undefined;
		let nearest = Infinity;
		let isThere = false;
		for (const line of open) {
			const last = line.at(-1)!;
			const high = Math.min(last.height, piece.height);
			const off = Math.abs(piece.base - last.end);
			if (off > LINE.off * high) continue;
			// Drawn twice, to look bold.
			if (piece.text === last.text && piece.from - last.from < LINE.blank * high) isThere = true;
			if (piece.from < last.to - LINE.back * high || off >= nearest) continue;
			const most = piece.at === last.at + 1 ? LINE.gap : LINE.near;
			if (piece.from - last.to > most * high) continue;
			nearest = off;
			best = line;
		}
		if (isThere) continue;
		if (best) best.push(piece);
		else {
			const line = [piece];
			lines.push(line);
			open.push(line);
		}
	}
	return lines.map((pieces) => ({
		pieces,
		rect: boundsOf(
			pieces.map(({ from, to, top, base, end, height }) => ({
				x: from,
				y: top,
				w: to - from,
				h: height + Math.abs(end - base),
			})),
		)!,
		height: Math.max(...pieces.map(({ height }) => height)),
	}));
}

/** A line goes to the region whose last line it stands below. */
function regionsOf(lines: readonly PdfLine[]): PdfLine[][] {
	const regions: PdfLine[][] = [];
	let open: PdfLine[][] = [];
	for (const line of lines.toSorted((a, b) => a.rect.y - b.rect.y)) {
		const { rect, height } = line;
		open = open.filter((region) => {
			const last = region.at(-1)!;
			return rect.y - (last.rect.y + last.rect.h) <= REGION.gap * last.height;
		});
		const region = open.find((region) => {
			const last = region.at(-1)!;
			const [low, high] = [Math.min(height, last.height), Math.max(height, last.height)];
			const gap = rect.y - (last.rect.y + last.rect.h);
			const over =
				Math.min(rect.x + rect.w, last.rect.x + last.rect.w) - Math.max(rect.x, last.rect.x);
			return (
				gap <= REGION.gap * low &&
				gap >= -LINE.off * low &&
				high <= REGION.size * low &&
				over >= Math.min(rect.w, last.rect.w) / 2
			);
		});
		if (region) region.push(line);
		else {
			const begun = [line];
			regions.push(begun);
			open.push(begun);
		}
	}
	return regions;
}

const textOf = ({ pieces }: PdfLine): string =>
	pieces
		.map(({ text, from, height, isAfterBlank }, i) => {
			const last = pieces[i - 1];
			return last && (isAfterBlank || from - last.to > LINE.blank * height) ? ` ${text}` : text;
		})
		.join('')
		.replace(/[\s\p{Cc}]+/gu, ' ')
		.trim();

/** A page with fewer letters and figures has a stamp or its number and no text: then it is still to be read. */
const LEAST = 20;

/** Whether the letters say something. A font can lack what tells which sign is which letter. */
function isText(text: string): boolean {
	const signs = [...text.replace(/\s+/g, '')];
	const said = signs.filter((sign) => /[\p{L}\p{N}]/u.test(sign));
	const letters = said.filter((sign) => /\p{L}/u.test(sign));
	const lost = signs.filter((sign) => /[\p{Co}\p{Cn}\p{Cc}\ufffd]/u.test(sign));
	const often = new Map<string, number>();
	for (const letter of letters) often.set(letter, (often.get(letter) ?? 0) + 1);
	return (
		said.length >= LEAST &&
		letters.length > 0 &&
		said.length >= signs.length / 2 &&
		lost.length <= signs.length / 10 &&
		Math.max(...often.values()) <= Math.max(LEAST / 2, letters.length / 2)
	);
}

/** The text of a page of that `size`; null where it holds none, or none that says anything. */
export function readPdfText(pieces: readonly PdfPiece[], size: Size): Transcription | null {
	const placed = placedIn(pieces, size);
	if (!isText(pieces.map(({ text }) => text).join(' '))) return null;
	// First what most of the page is written in: what stands across it is a note in the margin.
	const most = [...placed].toSorted(([, a], [, b]) => b.length - a.length);
	const blocks = most.flatMap(([turns, its]) => {
		const regions = regionsOf(linesOf(its));
		const rects = regions.map((region) => boundsOf(region.map(({ rect }) => rect))!);
		return readingOrder(rects).map((i): ReadBlock => ({
			cls: null,
			rect: lying(rects[i]!, turns),
			model: null,
			lines: regions[i]!.map((line) => ({
				text: textOf(line),
				place: { rect: lying(line.rect, turns), polygon: null },
				confidence: null,
			})),
		}));
	});
	const page = pageOf(blocks);
	return page.groups.length > 0
		? { format: 'pdf', picture: null, number: null, size, ...page }
		: null;
}
