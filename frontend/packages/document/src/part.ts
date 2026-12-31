/**
 * The part of a scan that is a page: one half of an opening, what is left of a scan that was cropped, or a scan that
 * was turned. Everything on such a page stands in the page's own pixels, the right way up. A file that is written says
 * where it stands on the scan, since that is the picture that others have.
 */
import type { Point, Rect, Size } from './page.ts';

/** How far a part is turned clockwise to stand upright, in degrees. */
export type Turn = 0 | 90 | 180 | 270;

export interface Part {
	/** Where it lies on the scan, in the scan's pixels. */
	rect: Rect;
	turn: Turn;
	/** The whole scan's size. */
	scan: Size;
	/** Which page of an opening it is; unset where the scan has one page. */
	side?: 'left' | 'right' | undefined;
	/** The corners of what is the page's own in `rect`, on the scan; unset where all of it is. The rest is left blank. */
	outline?: Point[] | undefined;
}

/** The size of a picture after it was turned. */
export const turned = ({ width, height }: Size, turn: Turn): Size =>
	turn % 180 === 0 ? { width, height } : { width: height, height: width };

/** The size of the page that a part is. */
export const partSize = ({ rect, turn }: Part): Size =>
	turned({ width: rect.w, height: rect.h }, turn);

/** Where a point of the page is on the scan. */
export function scanPoint({ rect: { x, y, w, h }, turn }: Part, at: Point): Point {
	switch (turn) {
		case 0:
			return { x: x + at.x, y: y + at.y };
		case 90:
			return { x: x + at.y, y: y + h - at.x };
		case 180:
			return { x: x + w - at.x, y: y + h - at.y };
		case 270:
			return { x: x + w - at.y, y: y + at.x };
	}
}

/** Where a point of the scan is on the page; outside of the page for one that lies outside of the part. */
export function pagePoint({ rect: { x, y, w, h }, turn }: Part, at: Point): Point {
	const [right, down] = [at.x - x, at.y - y];
	switch (turn) {
		case 0:
			return { x: right, y: down };
		case 90:
			return { x: h - down, y: right };
		case 180:
			return { x: w - right, y: h - down };
		case 270:
			return { x: down, y: w - right };
	}
}

/** Whether a point of the scan is on the page. */
export function isOnPart({ rect, outline }: Part, { x, y }: Point): boolean {
	if (x < rect.x || x >= rect.x + rect.w || y < rect.y || y >= rect.y + rect.h) return false;
	if (!outline) return true;
	// A line from the point to the right crosses the outline an odd number of times.
	return outline.reduce((isIn, a, i) => {
		const b = outline.at(i - 1)!;
		const crosses = a.y > y !== b.y > y && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
		return crosses ? !isIn : isIn;
	}, false);
}

/** The same rectangle, with its corners where `to` puts them. */
function moved({ x, y, w, h }: Rect, to: (at: Point) => Point): Rect {
	const [a, b] = [to({ x, y }), to({ x: x + w, y: y + h })];
	return {
		x: Math.min(a.x, b.x),
		y: Math.min(a.y, b.y),
		w: Math.abs(a.x - b.x),
		h: Math.abs(a.y - b.y),
	};
}

/** Where a rectangle of the page is on the scan. */
export const scanRect = (part: Part, rect: Rect): Rect => moved(rect, (at) => scanPoint(part, at));

/** Where a rectangle of the scan is on the page. */
export const pageRect = (part: Part, rect: Rect): Rect => moved(rect, (at) => pagePoint(part, at));
