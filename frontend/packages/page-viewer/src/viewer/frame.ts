/** A frame on a picture, whose edges a person moves: what is kept of a scan, or a box on a page. */
import type { Point, Rect } from '@ra-atr/document';

export type Edge = 'left' | 'top' | 'right' | 'bottom';
export const EDGES: readonly Edge[] = ['left', 'top', 'right', 'bottom'];

/** The picture that a frame is moved on, in whatever it is measured in. */
export interface Room {
	readonly width: number;
	readonly height: number;
	/** The least width and height that a frame can be given. */
	readonly least: number;
	/** How far an arrow key moves an edge. */
	readonly step: number;
}

/** A scan, measured in shares of its width and height. */
export const SHARES: Room = { width: 1, height: 1, least: 0.02, step: 0.001 };

/** A page, measured in its pixels. */
export const pixelsOf = ({ width, height }: { width: number; height: number }): Room => ({
	width,
	height,
	least: 8,
	step: Math.max(1, Math.round(width / 1000)),
});

export const within = (value: number, least: number, most: number): number =>
	Math.max(Math.min(value, most), least);

export const edgesOf = ({ x, y, w, h }: Rect): Record<Edge, number> => ({
	left: x,
	top: y,
	right: x + w,
	bottom: y + h,
});

/** The frame with these edges there. One stops at the edge of the picture, and before the one across from it. */
export function withEdges(
	frame: Rect,
	to: Partial<Record<Edge, number>>,
	{ width, height, least }: Room,
): Rect {
	const { left, top, right, bottom } = edgesOf(frame);
	const x = to.left === undefined ? left : within(to.left, 0, right - least);
	const y = to.top === undefined ? top : within(to.top, 0, bottom - least);
	return {
		x,
		y,
		w: (to.right === undefined ? right : within(to.right, x + least, width)) - x,
		h: (to.bottom === undefined ? bottom : within(to.bottom, y + least, height)) - y,
	};
}

/** The frame moved by that much, as far as the picture goes. */
export const movedBy = ({ x, y, w, h }: Rect, by: Point, { width, height }: Room): Rect => ({
	x: within(x + by.x, 0, width - w),
	y: within(y + by.y, 0, height - h),
	w,
	h,
});

/** The frame between two points; null for one too small to have been meant. */
export function frameBetween(a: Point, b: Point, { width, height, least }: Room): Rect | null {
	const x = within(Math.min(a.x, b.x), 0, width);
	const y = within(Math.min(a.y, b.y), 0, height);
	const w = within(Math.max(a.x, b.x), 0, width) - x;
	const h = within(Math.max(a.y, b.y), 0, height) - y;
	return w < least || h < least ? null : { x, y, w, h };
}

export const holdsPoint = ({ x, y, w, h }: Rect, at: Point): boolean =>
	at.x >= x && at.x <= x + w && at.y >= y && at.y <= y + h;

/** The frame on whole pixels. */
export function onPixels({ x, y, w, h }: Rect): Rect {
	const [left, top] = [Math.round(x), Math.round(y)];
	return { x: left, y: top, w: Math.round(x + w) - left, h: Math.round(y + h) - top };
}
