/** A region that is read on its own takes its place in what the page has already, whichever engine reads it. */
import { boundsOf, centredIn, isTable, placeOfLine, readingOrder } from '@ra-atr/document';
import { isSameRect, removeGroups, renamed } from '#lib/reader-document.ts';
import type { ImageDocument, Line, LineGroup, Rect } from '#lib/types.ts';

type Text = Pick<ImageDocument, 'groups' | 'lines'>;

/** The room that a page has made for a region, while that is being read. */
export interface Room {
	/** The block that is read again in its own frame. */
	again: LineGroup | undefined;
	/** The region has been read: what it brought becomes one with the block that it lies in, if it can. */
	close: () => void;
}

/** Where a region comes in the block that it lies in. */
interface Within {
	block: LineGroup;
	/** So many of its lines come before what the region brings. */
	at: number;
	/** Lines of the block gave way, over its whole width: what the region brings stands for them. */
	instead: boolean;
}

/** What a region brings again of a block. */
interface Share {
	group: LineGroup;
	lines: Line[];
	places: (Rect | null)[];
	/** For each of its lines, whether it gives way. */
	gone: boolean[];
}

/** How much of a rectangle lies in a region, 0 to 1. */
function covered({ x, y, w, h }: Rect, by: Rect): number {
	const across = Math.min(x + w, by.x + by.w) - Math.max(x, by.x);
	const down = Math.min(y + h, by.y + by.h) - Math.max(y, by.y);
	return (Math.max(0, across) * Math.max(0, down)) / Math.max(1, w * h);
}

function shareOf(group: LineGroup, byId: ReadonlyMap<number, Line>, rect: Rect): Share {
	const lines = group.lineIds.map((id) => byId.get(id)!);
	const places = lines.map((line) => placeOfLine(line, group));
	const share = { group, lines, places };
	const all = !!group.rect && covered(group.rect, rect) > 0.98;
	// Nobody knows which of the lines lie in the region: all of them give way.
	const unknown = places.every((place) => place === null);
	if (all || unknown) {
		const near = !!group.rect && (centredIn(group.rect, rect) || centredIn(rect, group.rect));
		return { ...share, gone: places.map(() => all || near) };
	}
	const inside = places.map((place) => place && centredIn(place, rect));
	// A line whose place is not known goes with those that it stands between.
	const gone = inside.map((is, i) => {
		if (is !== null) return is;
		const before = inside.slice(0, i).findLast((is) => is !== null) ?? true;
		return before && (inside.slice(i).find((is) => is !== null) ?? true);
	});
	return { ...share, gone };
}

function sharesOf(page: Text, rect: Rect): Share[] {
	const byId = new Map(page.lines.map((line) => [line.id, line]));
	return page.groups.map((group) => shareOf(group, byId, rect));
}

/** The lines that give way to a region, and the block that goes as a whole though the region holds only a part of it. */
export function givingWay(page: Text, rect: Rect): { lines: Line[]; whole?: LineGroup } {
	const shares = sharesOf(page, rect);
	const whole = shares.find(
		({ group, places, gone }) =>
			gone.length > 1 &&
			gone[0] &&
			places.every((place) => place === null) &&
			// Nobody draws a frame to the pixel.
			covered(group.rect!, rect) < 0.8,
	)?.group;
	return {
		lines: shares.flatMap(({ lines, gone }) => lines.filter((_, i) => gone[i])),
		...(whole && { whole }),
	};
}

/**
 * What a block is read again in. A model draws its box round the text that it wrote, and the frame that a person had drawn
 * may hold more than that, as the last column of a table. So it is that frame, unless something else would give way to it.
 */
export function frameOf(page: ImageDocument, group: LineGroup): Rect | undefined {
	const read = page.reads?.find(({ id }) => id === group.readId);
	if (!read || read.whole || group.reshaped) return group.rect;
	const own = new Set(group.lineIds);
	const isAlone = givingWay(page, read.rect).lines.every(({ id }) => own.has(id));
	return isAlone ? read.rect : group.rect;
}

const middle = ({ y, h }: Rect): number => y + h / 2;

function homeIn({ group, places, gone }: Share, rect: Rect): Within | null {
	const first = gone.indexOf(true);
	if (first >= 0) {
		// Lines at the same height that stay are those of another column, or of the other page of an opening.
		const beside = places.some(
			(place, i) => !gone[i] && place && rect.y < middle(place) && middle(place) < rect.y + rect.h,
		);
		return { block: group, at: first, instead: !beside };
	}
	// The lines of another column say nothing.
	const over = places.map((place) =>
		place && place.x < rect.x + rect.w && rect.x < place.x + place.w
			? middle(place) <= middle(rect)
			: null,
	);
	const at = over.includes(true) ? over.lastIndexOf(true) + 1 : over.indexOf(false);
	return at < 0 ? null : { block: group, at, instead: false };
}

/** Make a block as large as its lines, as far as it is known where they stand. */
function fit(group: LineGroup, lines: readonly Line[]): void {
	resize(group, lines, boundsOf(lines.flatMap((line) => placeOfLine(line, group) ?? [])));
}

/** Give a block another box. */
export function resize(group: LineGroup, lines: readonly Line[], to: Rect | null): void {
	if (!to) return;
	const [x, y] = [Math.floor(to.x), Math.floor(to.y)];
	group.rect = { x, y, w: Math.ceil(to.x + to.w) - x, h: Math.ceil(to.y + to.h) - y };
	// The page reader's lines have the rectangle of their block.
	if (group.reader) for (const line of lines) line.bbox = { ...group.rect, confidence: 0 };
}

/**
 * Make room on the page for a region that is about to be read. The lines that lie in it go, and so do the blocks that have
 * none left. What it brings is written where they stood (`gap`), between the two parts of a block that it lies in.
 */
export function makeRoom(page: ImageDocument, rect: Rect): Room {
	const again = page.groups.find((group) => {
		const frame = frameOf(page, group);
		return frame && isSameRect(frame, rect);
	});
	const { home, empty } = clear(page, rect);
	// So many of the blocks that stay come before the one that is read again.
	const own =
		again &&
		page.groups.slice(0, page.groups.indexOf(again)).filter(({ id }) => !empty.includes(id)).length;
	removeGroups(page, empty);
	const join = !again && home ? divide(page, home) : undefined;
	if (!join) page.gap = page.groups[own ?? placeOf(page.groups, rect)]?.id;
	const there = new Set(page.groups.map(({ id }) => id));
	return {
		again,
		close() {
			page.gap = undefined;
			const added = page.groups.filter(({ id }) => !there.has(id));
			if (join) join(added);
			else if (again) takeOver(page, again, added, !!again.rect && isSameRect(again.rect, rect));
			else settle(page, added);
		},
	};
}

/** Put what a region brought where its text is read, now that it is known where that stands in the frame. */
function settle(page: ImageDocument, added: LineGroup[]): void {
	const area = boundsOf(added.flatMap(({ rect }) => rect ?? []));
	if (!area) return;
	const others = page.groups.filter((group) => !added.includes(group));
	page.groups = others.toSpliced(placeOf(others, area), 0, ...added);
}

/** Take the lines that lie in the region from their blocks. Says which have none left, and which one it lies in. */
function clear(page: ImageDocument, rect: Rect): { home: Within | null; empty: string[] } {
	let home: Within | null = null;
	const empty: string[] = [];
	const taken = new Set<number>();
	for (const share of sharesOf(page, rect)) {
		const { group, lines, gone } = share;
		const at = group.rect;
		if (lines.length === 0 ? at && centredIn(at, rect) : gone.every(Boolean)) {
			empty.push(group.id);
			continue;
		}
		if (!home && at && centredIn(rect, at)) home = homeIn(share, rect);
		if (!gone.includes(true)) continue;
		const rest = lines.filter((_, i) => !gone[i]);
		for (const [i, { id }] of lines.entries()) if (gone[i]) taken.add(id);
		group.lineIds = rest.map(({ id }) => id);
		if (home?.block !== group) fit(group, rest);
	}
	page.lines = page.lines.filter(({ id }) => !taken.has(id));
	return { home, empty };
}

const linesOf = (page: Text, { lineIds }: LineGroup): Line[] => {
	const byId = new Map(page.lines.map((line) => [line.id, line]));
	return lineIds.map((id) => byId.get(id)!);
};

/**
 * Divide the block that a region lies in, with the gap for what that brings between its parts. Gives what makes one block
 * of it again: with what was read, where the same model wrote both and it stands for lines that were there, or as it was.
 */
function divide(page: ImageDocument, { block, at, instead }: Within): (added: LineGroup[]) => void {
	const { lineIds } = block;
	const whole = block.rect!;
	const place = page.groups.indexOf(block);
	const parts = new Set([block.id]);
	if (at > 0 && at < lineIds.length) {
		const id = `group-${++page.groupCounter}`;
		const rest = { ...block, id, name: renamed(block, id), lineIds: lineIds.slice(at) };
		fit(rest, linesOf(page, rest));
		page.groups = page.groups.toSpliced(place + 1, 0, rest);
		block.lineIds = lineIds.slice(0, at);
		parts.add(id);
	}
	fit(block, linesOf(page, block));
	page.gap = page.groups[at > 0 ? place + 1 : place]?.id;

	return (added) => {
		const [first] = added;
		if (added.length > 1 || (first && !(instead && isLike(first, block)))) return;
		if (first) parts.add(first.id);
		const all = page.groups.filter(({ id }) => parts.has(id));
		// Somebody has removed it meanwhile.
		if (!all.includes(block)) return;
		block.lineIds = all.flatMap(({ lineIds }) => lineIds);
		resize(block, linesOf(page, block), boundsOf([whole, first?.rect ?? []].flat()));
		page.groups = page.groups.flatMap((group) =>
			group === all[0] ? [block] : all.includes(group) ? [] : [group],
		);
		// What is left to say of its reading is only that it did not come to its end.
		if (first)
			page.reads = page.reads?.filter(({ id, status }) => id !== first.readId || status !== 'done');
	};
}

/**
 * What was read again of a block keeps the name that a person gave it, and the number that a region of lines is called by;
 * and it is of the kind that a person has said, where it is one block still.
 */
function takeOver(page: ImageDocument, was: LineGroup, added: LineGroup[], inBox: boolean): void {
	const [first] = added;
	if (!first) return;
	const isNamed = renamed(was, first.id) === was.name;
	// What came of it as a table has rows, which only a table has.
	const isOfKind = was.kindByHand && added.length === 1 && !isTable(first);
	if (isOfKind) Object.assign(first, { blockClass: was.blockClass, kindByHand: true });
	if (isNamed && (was.blockClass || !first.blockClass)) first.name = was.name;
	else if (isOfKind) first.name = renamed(was, first.id);
	// A model ends a block a little inside of what it was shown: with that box it would be smaller each time.
	if (added.length === 1 && inBox) resize(first, linesOf(page, first), was.rect!);
}

/** Whether what was read of a region can stand among the lines of a block: the same model wrote both, and rows are rows. */
function isLike(added: LineGroup, block: LineGroup): boolean {
	return (
		added.model === block.model &&
		!!added.reader === !!block.reader &&
		isTable(added) === isTable(block)
	);
}

/** So many of the blocks are read before what stands in this rectangle. */
function placeOf(groups: readonly LineGroup[], rect: Rect): number {
	const placed = groups.filter((group) => group.rect);
	const order = readingOrder([...placed.map((group) => group.rect!), rect]);
	const previous = groups.indexOf(placed[order[order.indexOf(placed.length) - 1]]);
	// A block that broke off before its end has no box: it goes with the one before it.
	const next = groups.findIndex((group, i) => i > previous && group.rect);
	return next < 0 ? groups.length : next;
}
