/** Rows of writing in one hand and one size, their words laid on the ink. */
import { shareOf, type Point, type Rect, type Room } from '@ra-atr/document';
import type { Asked } from './align.ts';
import type { Ink } from './ink.ts';
import { placeWords } from './place.ts';
import { each, type Steps } from './steps.ts';
import { columnsOf, inkWeights, leanOf, median, stripOf, stripsNear, type Strip } from './strip.ts';

/** A block of a page that a page reader read. */
export interface Block {
	readonly id: string;
	readonly rect: Rect;
	/** How many lines of text it has. */
	readonly lines: number;
	/** A line of a table is a row of it. */
	readonly table?: boolean;
}

/** A row of writing, in pixels of the page. */
export interface Row {
	readonly words: readonly RowWord[];
	/** Round it, as a detector drew it. */
	readonly outline?: readonly Point[];
	/** The room that it stands in, if nothing is known of its words. */
	readonly about?: Room;
	readonly block?: Block;
	/** Where it runs, if it was found on its block's ink. */
	readonly strip?: Strip;
	/** Its middle, its stretch, and how much of the page's height it takes. */
	readonly y: number;
	readonly from: number;
	readonly to: number;
	readonly high: number;
}

/** A word that stands on a row, or the part of it that does. */
export interface RowWord {
	readonly text: string;
	/** About where it is; null where nothing says. */
	readonly near: Rect | null;
	/** Which word of which line it is, and how much of it stands here. */
	readonly line: number;
	readonly word: number;
	readonly share: number;
}

/** A word's box over and under its row's middle, in pitches: from one row to the next. */
const OVER = 0.46;
const UNDER = 0.34;
/** How sure a place that is only thought of is along the row, in heights of its box. */
const SURE = 1.6;

/** The box of each row's words; null for a word that has no place. `inkAt`: the page's ink for rows so far apart. */
export function* placeRows(
	rows: readonly Row[],
	inkAt: (pitch: number) => Ink,
): Steps<(Rect | null)[][]> {
	yield;
	const apart = pitchOf(rows);
	const ink = inkAt(apart);
	const { scale } = ink;
	const pitch = apart * scale;
	yield;
	const strips = yield* stripsOf(rows, ink, pitch);
	yield;
	const weights = inkWeights(ink, strips, pitch);
	const lean = yield* leanOf(ink, strips, pitch, weights);
	const asked = yield* each(rows, (row, i) => ({
		columns: columnsOf(ink, strips[i]!, pitch, lean, weights),
		words: row.words.map(({ text, near }): Asked => {
			if (!near) return { text, near: null };
			const [from, to] = [near.x, near.x + near.w].map((x) => x * scale - strips[i]!.from) as [
				number,
				number,
			];
			return { text, near: { range: [from, to], within: SURE * near.h * scale } };
		}),
		isThought: !!row.about || row.words.some(({ near }) => near),
	}));
	const placed = yield* placeWords(asked, pitch);
	return placed.map((ranges, i) =>
		ranges.map((range) => range && boxOn(strips[i]!, range, pitch, scale)),
	);
}

/** From one row to the next, over the page. */
function pitchOf(rows: readonly Row[]): number {
	const apart = rows.flatMap((row) => {
		// Those of a table are kept apart by its cells: only their letters tell of their size.
		if (row.block?.table && row.strip) return [row.high];
		let next = Infinity;
		for (const other of rows) {
			if (other.y <= row.y || other.block?.id !== row.block?.id) continue;
			const shared = Math.min(row.to, other.to) - Math.max(row.from, other.from);
			if (shared > 0.4 * Math.min(row.to - row.from, other.to - other.from))
				next = Math.min(next, other.y - row.y);
		}
		return next < Infinity ? [next] : [];
	});
	return median(apart.length > 2 ? apart : rows.map(({ high }) => high));
}

/** Where each row runs on the ink. */
function* stripsOf(rows: readonly Row[], ink: Ink, pitch: number): Steps<Strip[]> {
	const { scale } = ink;
	const thought = rows.filter(({ outline, strip }) => !outline && !strip);
	const near = yield* stripsNear(
		thought.map(({ words, about, block, from, to }) => {
			const known = about ? [shareOf(about)] : words.flatMap(({ near }) => near ?? []);
			const reach = 1.5 * SURE * median(known.map(({ h }) => h));
			// Past its block's edge a row has none of its ink: there the next page begins, or the table under it.
			const edges = block?.rect ?? about?.room;
			const least = edges ? Math.max(0, edges.x - pitch / scale / 2) : 0;
			const most = edges ? edges.x + edges.w + pitch / scale / 2 : Infinity;
			// Words that nothing is known of may stand anywhere before the first known one and after the last.
			const start = words[0]!.near ? Math.max(least, from - reach) : least;
			const end = words.at(-1)?.near ? Math.min(most, to + reach) : most;
			const first = Math.min(Math.floor(start * scale), ink.width - 1);
			return {
				from: first,
				to: Math.max(first + 1, Math.min(ink.width, Math.ceil(end * scale))),
				points: known.map(({ x, y, w, h }) => [(x + w / 2) * scale, (y + h / 2) * scale] as const),
				...(about && {
					room: {
						top: about.room.y * scale,
						bottom: (about.room.y + about.room.h) * scale,
						nth: about.nth,
					},
				}),
			};
		}),
		ink,
		pitch,
	);
	let at = 0;
	return yield* each(rows, ({ outline, strip }) => {
		if (outline)
			return stripOf(
				outline.map(({ x, y }) => [x, y]),
				ink,
				pitch,
			);
		return strip ? stripAt(strip, ink) : near[at++]!;
	});
}

/** A strip in pixels of the page in those of an ink, a little wider than what it was found to hold. */
function stripAt({ from, to, mid, slope }: Strip, { scale, width }: Ink): Strip {
	const first = Math.max(0, Math.floor(from * scale) - 2);
	return {
		from: first,
		to: Math.min(width, Math.ceil(to * scale) + 2),
		mid: mid * scale + slope * (first - from * scale),
		slope,
	};
}

/** The box of a range of a strip's columns, in pixels of the page, cut to the page. */
function boxOn(
	strip: Strip,
	[a, b]: readonly [number, number],
	pitch: number,
	scale: number,
): Rect {
	const middle = strip.mid + strip.slope * ((a + b) / 2);
	const x = Math.max(0, strip.from + a) / scale;
	const y = Math.max(0, middle - OVER * pitch) / scale;
	return { x, y, w: (strip.from + b) / scale - x, h: (middle + UNDER * pitch) / scale - y };
}
