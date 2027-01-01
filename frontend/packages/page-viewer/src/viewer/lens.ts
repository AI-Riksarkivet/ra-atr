/** What a magnifying glass over a page shows, and how the part of a page that is in view is told. */
import type { Point, Rect } from '@ra-atr/document';
import { settled, type Size, type Stage, type View } from './view.ts';

/** So much nearer than the page is, but no pixel of the scan larger than this: there is nothing more to be seen then. */
const NEARER = 2.5;
const LARGEST_PIXEL = 4;

/** How near the scan is under a glass over a page that is shown at `zoom`. */
export const lensZoom = (zoom: number): number =>
	Math.max(zoom, Math.min(zoom * NEARER, LARGEST_PIXEL));

/** The part of the scan under a glass of that size, whose middle is at `at` of the stage. */
export function underLens(at: Point, glass: Size, view: View): Rect {
	const near = lensZoom(view.zoom);
	const [w, h] = [glass.width / near, glass.height / near];
	return {
		x: (at.x - view.panX) / view.zoom - w / 2,
		y: (at.y - view.panY) / view.zoom - h / 2,
		w,
		h,
	};
}

/** The part of the page that is in view, as shares of it; null while all of it is. */
export function seenOf(view: View, { width, height, page }: Stage): Rect | null {
	const [w, h] = [page.width * view.zoom, page.height * view.zoom];
	if (!(w > 0) || !(h > 0)) return null;
	const share = (value: number): number => Math.min(1, Math.max(0, value));
	const [left, top] = [share(-view.panX / w), share(-view.panY / h)];
	const [right, bottom] = [share((width - view.panX) / w), share((height - view.panY) / h)];
	// A pixel may be missing by how numbers are rounded.
	if ((right - left) * w > w - 1 && (bottom - top) * h > h - 1) return null;
	return { x: left, y: top, w: right - left, h: bottom - top };
}

/** The view that has this place of the page, in shares of it, in its middle, as far as the page goes. */
export function lookAt(at: Point, view: View, stage: Stage): View {
	const { zoom } = view;
	return settled(
		{
			zoom,
			panX: stage.width / 2 - at.x * stage.page.width * zoom,
			panY: stage.height / 2 - at.y * stage.page.height * zoom,
		},
		stage,
	);
}
