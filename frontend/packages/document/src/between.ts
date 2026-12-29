/** About where a line stands on the page whose place nobody knows, such as one that only a person has written. */
import { isTable } from './blocks.ts';
import { boundsOf, placeOfLine, type Line, type LineGroup, type Page, type Rect } from './page.ts';

/** From one line to the next, in heights of a line, where the block's others do not say it. */
const APART = 1.4;

const middleOf = ({ y, h }: Rect): number => y + h / 2;
const median = (numbers: readonly number[]): number | undefined =>
	numbers.toSorted((a, b) => a - b)[numbers.length >> 1];

/** Where most words of a table's row stand: a few of them are easily taken for those of the rows beside it. */
function rowOf({ words = [] }: Line): Rect | null {
	const places = words.map(({ bbox }) => bbox).filter(({ w }) => w > 0);
	const middle = median(places.map(middleOf));
	const h = median(places.map(({ h }) => h));
	return middle === undefined || h === undefined
		? null
		: { ...boundsOf(places)!, y: middle - h / 2, h };
}

/** What is free between two lines of a block, and which of the lines that nobody knows the place of stands where in it. */
export interface Room {
	readonly room: Rect;
	/** They stand one under the other: it is the first at 0. */
	readonly nth: number;
	readonly of: number;
	/** How high the lines beside them are. */
	readonly high: number;
}

/**
 * The room for a line without a place: from the one above it to the one below, and before the first of the block or
 * after its last as far as a page reader's box goes, but at least as much as as many lines take up. Null where no other
 * line of the block has a place.
 */
export function roomFor(
	{ lines, imageSize }: Pick<Page, 'lines' | 'imageSize'>,
	group: LineGroup,
	id: number,
): Room | null {
	const byId = new Map(lines.map((line) => [line.id, line]));
	const placeIn = (line: Line) => (isTable(group) && rowOf(line)) || placeOfLine(line, group);
	const places = group.lineIds.map((each) => {
		const line = byId.get(each);
		return line && each !== id ? placeIn(line) : null;
	});
	const at = group.lineIds.indexOf(id);
	const before = places.findLastIndex((place, i) => place && i < at);
	const after = places.findIndex((place, i) => place && i > at);
	const above = places[before];
	const next = places[after];
	/** The one after it may be the first of another column. */
	const below = above && next && middleOf(next) <= middleOf(above) ? null : next;
	const beside = [above, below].filter((place) => !!place);
	if (at < 0 || beside.length === 0) return null;

	const high = beside.reduce((sum, { h }) => sum + h, 0) / beside.length;
	const steps = places.flatMap((place, i) => {
		const next = places[i + 1];
		const step = place && next ? middleOf(next) - middleOf(place) : 0;
		return step > 0 ? step : [];
	});
	const of = (after < 0 ? places.length : after) - before - 1;
	const least = of * (median(steps) ?? APART * high);

	const box = group.reader ? group.rect : undefined;
	let top = above ? above.y + above.h : Math.min(box?.y ?? Infinity, below!.y - least);
	let bottom = below ? below.y : Math.max(box ? box.y + box.h : 0, top + least);
	if (bottom - top < least)
		[top, bottom] = [(top + bottom - least) / 2, (top + bottom + least) / 2];
	bottom = Math.min(imageSize?.height ?? Infinity, Math.max(bottom, least));
	top = Math.max(0, Math.min(top, bottom - least));
	const { x, w } = box ?? boundsOf(beside)!;
	return { room: { x, y: top, w, h: bottom - top }, nth: at - before - 1, of, high };
}

/** A line's share of the room that it stands in with others. */
export const shareOf = ({ room, nth, of }: Room): Rect => {
	return { ...room, y: room.y + (room.h * nth) / of, h: room.h / of };
};

/** About where a line stands that has no place: its share of the room that there is for it. */
export function placeBetween(
	page: Pick<Page, 'lines' | 'imageSize'>,
	group: LineGroup,
	id: number,
): Rect | null {
	const room = roomFor(page, group, id);
	return room && shareOf(room);
}
