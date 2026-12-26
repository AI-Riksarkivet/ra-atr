/** The piece of the page's picture that shows what is written in a line, or in a cell of a table. */
import type { Rect, Size } from '#lib/types.ts';

/** What is seen round the text, by its height. */
const ROOM = 0.5;
/** How high the text stands in it, in pixels: as high as there is room for, between these two. */
const [LOWEST, HIGHEST] = [16, 26];

/** The place with room round it, as far as the page goes. `high`: how high the text stands on the page. */
export function cutRound(place: Rect, high: number, page: Size): Rect {
	const room = ROOM * high;
	const [x, y] = [Math.max(0, place.x - room), Math.max(0, place.y - room)];
	return {
		x,
		y,
		w: Math.min(page.width, place.x + place.w + room) - x,
		h: Math.min(page.height, place.y + place.h + room) - y,
	};
}

/** How large it is shown where there is `room` for it: a long line is wider than that, rather than too small to read. */
export const zoomIn = (cut: Rect, high: number, room: number): number =>
	Math.min(HIGHEST / high, Math.max(LOWEST / high, room / cut.w));
