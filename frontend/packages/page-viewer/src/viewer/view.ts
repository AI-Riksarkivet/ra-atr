/**
 * Where a page lies on the stage, and where it should lie to show a part of it. A view is the stage's own
 * (`#lib/media/image/ImageView.ts`): CSS pixels a page pixel, and the page's top left corner in CSS pixels.
 */
import type { Point, Rect } from '@ra-atr/document';
import type { TextSize } from './marks.ts';

export interface View {
	zoom: number;
	panX: number;
	panY: number;
}

export interface Size {
	width: number;
	height: number;
}

/** The stage, and the page that lies on it. */
export interface Stage extends Size {
	page: Size;
	/** What a page that is fitted keeps from each edge. */
	pad: number;
	/** What it keeps from the lower edge besides, where something lies over the stage. */
	foot?: number;
}

/** The part of the stage, on each side, a shown rectangle keeps clear of. */
const MARGIN = 0.06;
/** The most a view zooms in by itself: past it a word fills the stage and nothing around it is seen. */
const CLOSEST = 3;
/** Text lower than this on screen is not read, so following a line to it zooms in. */
const READABLE_PX = 16;
/** So high it stands then, where the line has room for it. */
const COMFORTABLE_PX = 28;

/** The zoom at which `rect` fills the stage but for `margin` on each side. */
const zoomTo = (rect: Rect, stage: Size, margin: number): number =>
	Math.min(
		(stage.width * (1 - 2 * margin)) / Math.max(1, rect.w),
		(stage.height * (1 - 2 * margin)) / Math.max(1, rect.h),
	);

/** The view that shows `rect` whole and as large as it goes, in the middle of the stage. */
export function viewOf(rect: Rect, stage: Size): View {
	const zoom = Math.min(CLOSEST, zoomTo(rect, stage, MARGIN));
	return {
		zoom,
		panX: stage.width / 2 - (rect.x + rect.w / 2) * zoom,
		panY: stage.height / 2 - (rect.y + rect.h / 2) * zoom,
	};
}

/**
 * Where something of this length begins on a side of the stage, that would begin at `from`: in the middle where it has
 * room, and otherwise so that it leaves nothing of the side empty.
 */
function along(from: number, length: number, side: number, before: number, after: number): number {
	const room = side - before - after - length;
	return room >= 0 ? before + room / 2 : Math.min(before, Math.max(before + room, from));
}

/** The view next to `view` at which the page leaves no part of the stage empty while a part of it is cut off. */
export const settled = ({ zoom, panX, panY }: View, stage: Stage): View => ({
	zoom,
	panX: along(panX, stage.page.width * zoom, stage.width, stage.pad, stage.pad),
	panY: along(
		panY,
		stage.page.height * zoom,
		stage.height,
		stage.pad,
		stage.pad + (stage.foot ?? 0),
	),
});

/** Whether the page has room on the stage as it is, with room to spare. */
export const isWithin = ({ zoom }: View, { width, height, page, pad, foot = 0 }: Stage): boolean =>
	page.width * zoom < width - 2 * pad && page.height * zoom < height - 2 * pad - foot;

/** The zoom that is there, where `rect` can be read at that and is seen whole; else the one at which it is. */
function zoomFor(
	rect: Rect,
	stage: Size,
	now: number,
	within: Rect,
	{ high, wide }: TextSize,
): number {
	const at = (px: number): number => Math.min(CLOSEST, px / high);
	const widest = zoomTo(rect, stage, MARGIN / 2);
	// A line that is too long to be read where it is seen whole.
	const most = widest < at(READABLE_PX) ? at(COMFORTABLE_PX) : widest;
	if (now >= at(READABLE_PX) && now <= most) return now;
	const whole = viewOf({ ...within, w: Math.max(within.w, wide) }, stage).zoom;
	if (whole < at(READABLE_PX)) return at(READABLE_PX);
	return now > most ? whole : Math.min(whole, at(COMFORTABLE_PX));
}

/**
 * The view that follows a reader to `rect`, or null where they already see it: whole, and high enough to be read. At a
 * zoom that suits it the page only moves, and only the way that it has to; and it zooms to what suits all the `text`,
 * so that going from line to line does not zoom at every step. A word is followed `within` its line, of which as much is
 * shown as there is room for.
 */
export function followTo(
	rect: Rect,
	stage: Stage,
	now: View,
	within: Rect = rect,
	text: TextSize = { high: rect.h, wide: 0 },
): View | null {
	const zoom = zoomFor(rect, stage, now.zoom, within, text);
	const isSame = zoom === now.zoom;
	// From end to end it is the line that is seen, where it has room.
	const { x, w } = within.w * zoom <= stage.width ? within : rect;
	const [left, top] = [x * zoom + now.panX, rect.y * zoom + now.panY];
	const isAcross = isSame && left >= 0 && left + w * zoom <= stage.width;
	const isDown =
		isSame &&
		top >= stage.height * MARGIN &&
		top + rect.h * zoom <= stage.height * (1 - MARGIN) - (stage.foot ?? 0);
	if (isAcross && isDown) return null;
	const margin = stage.width * MARGIN;
	/** Where the line begins that has the word in the middle: a line for itself is shown from its beginning. */
	const from = within === rect ? margin : stage.width / 2 - (rect.x + rect.w / 2 - within.x) * zoom;
	const to = settled(
		{
			zoom,
			panX: isAcross
				? now.panX
				: along(from, within.w * zoom, stage.width, margin, margin) - within.x * zoom,
			panY: isDown ? now.panY : stage.height / 2 - (rect.y + rect.h / 2) * zoom,
		},
		stage,
	);
	// At the page's edge it cannot be seen better.
	const isThere = Math.max(Math.abs(to.panX - now.panX), Math.abs(to.panY - now.panY)) < 1;
	return isSame && isThere ? null : to;
}

/** The view at the zoom `to`, with what lies at this point of the stage staying there. */
export const zoomedAt = ({ zoom, panX, panY }: View, to: number, { x, y }: Point): View => ({
	zoom: to,
	panX: x - ((x - panX) * to) / zoom,
	panY: y - ((y - panY) * to) / zoom,
});

/** The view with the page moved by so many pixels of the stage. */
export const movedOn = ({ zoom, panX, panY }: View, { x, y }: Point): View => ({
	zoom,
	panX: panX + x,
	panY: panY + y,
});

/** Nothing on the stage is further off than this, in CSS pixels, between two views that look alike. */
const ALIKE_PX = 0.25;

/** Whether nobody could tell the two views apart, or, with `within`, whether nothing is that many pixels from its place. */
export function isAlike(
	one: View,
	other: View,
	{ width, height }: Size,
	within = ALIKE_PX,
): boolean {
	const factor = other.zoom / one.zoom;
	const isNear = (at: number, from: number, to: number): boolean =>
		Math.abs((at - from) * factor + to - at) < within;
	return (
		[0, width].every((x) => isNear(x, one.panX, other.panX)) &&
		[0, height].every((y) => isNear(y, one.panY, other.panY))
	);
}

/**
 * The view `share` of the way from `from` to `to`: the zoom by equal factors, and every point of the page straight from
 * where it is on the stage to where it will be, so that one which lies in the same place in both stays in it.
 */
export function between(from: View, to: View, share: number): View {
	const factor = Math.log(to.zoom / from.zoom);
	const way = factor === 0 ? share : Math.expm1(factor * share) / Math.expm1(factor);
	return {
		zoom: from.zoom * Math.exp(factor * share),
		panX: from.panX + (to.panX - from.panX) * way,
		panY: from.panY + (to.panY - from.panY) * way,
	};
}

/** How much a flight zooms out on its way: at 1 about by half to a place that lies three stages off. */
const LIFT = 0.9;

/** A way from one view to another. */
export interface Flight {
	/** How far it seems to who looks on: 1 is about as far as the stage is wide. */
	length: number;
	/** The view `share` of the way. */
	at(share: number): View;
}

/**
 * The way on which the page passes at an even pace, however far it goes and however much nearer it comes: to a place that
 * is far off it zooms out a little and in again, so that a person sees where they are taken. After van Wijk and Nuij,
 * "Smooth and efficient zooming and panning" (2003).
 */
export function flight(from: View, to: View, { width, height }: Size): Flight {
	const side = (width + height) / 2;
	const middle = ({ zoom, panX, panY }: View): Point => ({
		x: (width / 2 - panX) / zoom,
		y: (height / 2 - panY) / zoom,
	});
	const [start, end] = [middle(from), middle(to)];
	const [w0, w1] = [side / from.zoom, side / to.zoom];
	const far = Math.hypot(end.x - start.x, end.y - start.y);
	if (far < w0 * 1e-6)
		return {
			length: Math.abs(Math.log(w1 / w0)) / LIFT,
			at: (share) => between(from, to, share),
		};
	const lifted = LIFT ** 2 * far;
	const grown = w1 ** 2 - w0 ** 2;
	const r0 = -Math.asinh((grown + lifted ** 2) / (2 * w0 * lifted));
	const r1 = -Math.asinh((grown - lifted ** 2) / (2 * w1 * lifted));
	return {
		length: (r1 - r0) / LIFT,
		at(share) {
			const r = r0 + (r1 - r0) * share;
			const zoom = side / ((w0 * Math.cosh(r0)) / Math.cosh(r));
			const gone = (w0 / lifted) * (Math.cosh(r0) * Math.tanh(r) - Math.sinh(r0));
			return {
				zoom,
				panX: width / 2 - (start.x + (end.x - start.x) * gone) * zoom,
				panY: height / 2 - (start.y + (end.y - start.y) * gone) * zoom,
			};
		},
	};
}

/**
 * Where a page comes to rest that was let go of while it moved, `by` so much further: not beyond its own edge, or as far
 * as it was carried by hand.
 */
export function thrown(view: View, stage: Stage, by: Point): View {
	const rest = (from: number, by: number, length: number, side: number, foot = 0): number => {
		const [one, other] = [stage.pad, side - stage.pad - foot - length];
		return Math.min(Math.max(from + by, Math.min(one, other, from)), Math.max(one, other, from));
	};
	const { zoom, panX, panY } = view;
	return {
		zoom,
		panX: rest(panX, by.x, stage.page.width * zoom, stage.width),
		panY: rest(panY, by.y, stage.page.height * zoom, stage.height, stage.foot),
	};
}

/** What a block is called, whole and in short, and where it is on the page. */
export interface Name {
	key: string;
	name: string;
	short: string;
	box: Rect;
}

/** Where a block's name stands: on the top edge of its box, or in the margin, beside the box's upper corner. */
type ChipPlace = 'above' | 'left' | 'right';

export interface Chip {
	key: string;
	/** The name, or its short form where that is all there is room for. */
	text: string;
	name: string;
	at: ChipPlace;
	/** The corner of the box that it stands at, in page pixels. */
	x: number;
	y: number;
}

export const CHIP_HEIGHT_PX = 18;
export const CHIP_GAP_PX = 2;
/** A box narrower than this on the screen gets no name at all. */
const MIN_BOX_PX = 14;
const MOST_CHIPS = 256;

interface Area {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

const overlap = (a: Area, b: Area): boolean =>
	a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** How a name can stand where it covers nothing, the best first. */
const ways = (name: string, short: string): readonly Pick<Chip, 'text' | 'at'>[] => [
	{ text: name, at: 'above' },
	{ text: short, at: 'above' },
	{ text: short, at: 'left' },
	{ text: short, at: 'right' },
];

/**
 * The names that fit at `zoom`, none over another; the first of `names` win. A name stands whole above its box where it
 * covers no other block's text, and in short elsewhere: above the box, beside it on a page `pageWidth` wide, and over the
 * text of another only where there is room nowhere else.
 */
export function placeChips(
	names: readonly Name[],
	zoom: number,
	widthOf: (text: string) => number,
	pageWidth: number,
): Chip[] {
	const boxes = names.map(({ box: { x, y, w, h } }): Area => ({
		left: x * zoom,
		top: y * zoom,
		right: (x + w) * zoom,
		bottom: (y + h) * zoom,
	}));
	const chips: Chip[] = [];
	const taken: Area[] = [];
	for (const [i, { key, name, short, box }] of names.entries()) {
		if (chips.length >= MOST_CHIPS) break;
		if (box.w * zoom < MIN_BOX_PX) continue;
		const { left, top, right } = boxes[i]!;
		const areaOf = (text: string, at: ChipPlace): Area => {
			const width = widthOf(text);
			const from = { above: left, left: left - CHIP_GAP_PX - width, right: right + CHIP_GAP_PX };
			const bottom = at === 'above' ? top - CHIP_GAP_PX : top + CHIP_HEIGHT_PX;
			return { left: from[at], top: bottom - CHIP_HEIGHT_PX, right: from[at] + width, bottom };
		};
		const isFree = (area: Area): boolean => !taken.some((other) => overlap(area, other));
		const coversNone = (area: Area): boolean =>
			isFree(area) && !boxes.some((other, j) => j !== i && overlap(area, other));
		const isOnPage = (area: Area): boolean => area.left >= 0 && area.right <= pageWidth * zoom;

		const stands =
			ways(name, short).find(
				({ text, at }) =>
					coversNone(areaOf(text, at)) && (at === 'above' || isOnPage(areaOf(text, at))),
			) ?? (isFree(areaOf(short, 'above')) ? { text: short, at: 'above' as const } : null);
		if (stands === null) continue;
		taken.push(areaOf(stands.text, stands.at));
		chips.push({
			key,
			name,
			...stands,
			x: stands.at === 'right' ? box.x + box.w : box.x,
			y: box.y,
		});
	}
	return chips;
}
