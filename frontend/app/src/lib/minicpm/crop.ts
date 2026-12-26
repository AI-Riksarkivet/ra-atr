/**
 * A text line cut out of a page for MiniCPM-OCR as its model card asks: the line's bounding box, white
 * outside the line's outline. The model was trained on such crops.
 */
import type { Rgb } from './preprocess';

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** RGBA pixels, as ImageData holds them. */
export interface Rgba {
	data: Uint8ClampedArray | Uint8Array;
	width: number;
	height: number;
}

/**
 * `box` of `page` as RGB (the box is clipped to the page). With an `outline` (page coordinates, at least
 * three points), every pixel whose centre is outside it is white.
 */
export function cropLine(page: Rgba, box: Box, outline?: { x: number; y: number }[]): Rgb {
	const x0 = Math.min(Math.max(0, Math.round(box.x)), page.width - 1);
	const y0 = Math.min(Math.max(0, Math.round(box.y)), page.height - 1);
	const width = Math.max(1, Math.min(Math.round(box.w), page.width - x0));
	const height = Math.max(1, Math.min(Math.round(box.h), page.height - y0));
	const data = new Uint8Array(width * height * 3);
	const masked = outline !== undefined && outline.length >= 3;
	if (masked) data.fill(255);
	const spans = masked ? null : [0, width];
	for (let y = 0; y < height; y++) {
		const inside = spans ?? insideSpans(outline!, y0 + y + 0.5);
		for (let s = 0; s + 1 < inside.length; s += 2) {
			// Pixels whose centre x + 0.5 lies in [from, to).
			const from = Math.max(0, Math.ceil(inside[s] - 0.5 - (spans ? 0 : x0)));
			const to = Math.min(width, Math.ceil(inside[s + 1] - 0.5 - (spans ? 0 : x0)));
			for (let x = from; x < to; x++) {
				const source = ((y0 + y) * page.width + x0 + x) * 4;
				const target = (y * width + x) * 3;
				data[target] = page.data[source];
				data[target + 1] = page.data[source + 1];
				data[target + 2] = page.data[source + 2];
			}
		}
	}
	return { data, width, height };
}

/** Where the horizontal line at `y` is inside the polygon: sorted x of its crossings, in pairs (even-odd). */
function insideSpans(polygon: { x: number; y: number }[], y: number): number[] {
	const crossings: number[] = [];
	for (let i = 0; i < polygon.length; i++) {
		const a = polygon[i];
		const b = polygon[(i + 1) % polygon.length];
		if (a.y <= y === b.y <= y) continue;
		crossings.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
	}
	return crossings.sort((p, q) => p - q);
}
