/**
 * The live preview a tool or an editor draws while a person draws or drags a shape (`docs/design/renderer.md` §2.9): the
 * box being stretched, the polygon so far, the handles of the shape being edited. A draft is a few calls each pointer
 * move (`clear`, then `rect`, `polyline`, `circle`, `handle`), written as records the draft layer draws over the
 * labels in the image stage's one pass (`draft-layer.ts`); nothing here touches the GPU.
 *
 * A record is 40 bytes (`DRAFT_WORDS` words), one of three kinds, each drawn as one quad:
 *
 * ```
 * p0 vec2f | p1 vec2f | extra u32 | stroke rgba8 | kind u8, flags u8 | first u32 | width f32 | fill rgba8
 * ```
 *
 * - a box: its centre (`p0`) and half size (`p1`), in image units, or in CSS pixels for a handle (`DRAFT_SCREEN`);
 * - a circle: its centre (`p0`) and radius (`p1.x`), in CSS pixels, or in image units (`DRAFT_IMAGE`);
 * - one segment of a path: its two ends. A path's segments are consecutive records, each naming how many its path has
 *   (`extra`) and its first record (`first`), so its translucent outline is drawn each pixel once, by the segment
 *   nearest to it, as the labels' outlines are (`shapes-own.wgsl`).
 *
 * An outline's width is in CSS pixels, at every zoom, unless the style says image units (the brush, whose stroke is
 * its own width on the picture). A path's inside is cut into triangles whenever it is drawn (`insideOf`), each corner an
 * index of the point it is, twice its record plus one for a segment's far end, so the last point of an open path is
 * reached. The corners a path that crosses itself is cut at are no point of it: they are the ends of segments with no
 * outline, after its own.
 */
import { insideOf } from '#lib/gpu/labels/even-odd.ts';
import { colourWord } from '#lib/gpu/labels/style.ts';

/** Words a record takes. */
export const DRAFT_WORDS = 10;

/** A record's kind. */
export const DRAFT_BOX = 0;
export const DRAFT_CIRCLE = 1;
export const DRAFT_SEGMENT = 2;

/** A segment's flag: its path is closed, its last segment joined to its first (the bit `shapes-own.wgsl` reads). */
export const DRAFT_CLOSED = 2;
/** The outline's width, and a circle's radius, are in image units rather than CSS pixels. */
export const DRAFT_IMAGE = 4;
/** A box's half size is in CSS pixels: a handle, the same size on screen at every zoom. */
export const DRAFT_SCREEN = 8;

/** How a part of a draft is drawn. Colours are `0xRRGGBB`; a part with no width has no outline, and one with no fill
 *  colour no inside. */
export interface DraftStyle {
	stroke?: number;
	/** The outline's alpha, 1 unless said. */
	strokeAlpha?: number;
	/** The outline's width, in CSS pixels unless `imageUnits`. */
	width?: number;
	fill?: number;
	/** The fill's alpha, 1 unless said. */
	fillAlpha?: number;
	/** The width, and a circle's radius, in image units. */
	imageUnits?: boolean;
}

const NO_FILLS = new Uint32Array(0);

export class Draft {
	/** The records, `DRAFT_WORDS` words each, for the first `count`; the floats are a view of the same bytes. */
	words = new Uint32Array(16 * DRAFT_WORDS);
	floats = new Float32Array(this.words.buffer);
	count = 0;
	/** The fills' triangles, as corner indices (`2 × record + end`). */
	fills: Uint32Array = NO_FILLS;
	/** Counts the changes: the layer uploads a draft whose version is not the one it holds. */
	version = 0;

	/** Draw nothing. */
	clear(): void {
		if (this.count === 0 && this.fills.length === 0) return;
		this.count = 0;
		this.fills = NO_FILLS;
		this.version += 1;
	}

	/** A box in image units, from its top left. */
	rect(x: number, y: number, w: number, h: number, style: DraftStyle): void {
		this.#put(x + w / 2, y + h / 2, Math.abs(w) / 2, Math.abs(h) / 2, DRAFT_BOX, 0, style);
	}

	/** A square handle centred on an image point, `sidePx` CSS pixels a side at every zoom. */
	handle(x: number, y: number, sidePx: number, style: DraftStyle): void {
		this.#put(x, y, sidePx / 2, sidePx / 2, DRAFT_BOX, DRAFT_SCREEN, style);
	}

	/** A circle centred on an image point, its radius in CSS pixels (or image units, `imageUnits`). */
	circle(x: number, y: number, radius: number, style: DraftStyle): void {
		this.#put(x, y, radius, 0, DRAFT_CIRCLE, 0, style);
	}

	/**
	 * A path through `points` (flat `[x0, y0, x1, y1, …]`, image units), its last point joined to its first when
	 * `closed` and it has three or more; a fill, when the style has one, covers the polygon its points make, closed or
	 * not.
	 */
	polyline(points: ArrayLike<number>, closed: boolean, style: DraftStyle): void {
		const n = points.length >> 1;
		if (n < 2) return;
		const ring = closed && n >= 3;
		const segments = ring ? n : n - 1;
		const first = this.count;
		const flags = ring ? DRAFT_CLOSED : 0;
		for (let k = 0; k < segments; k += 1) {
			const j = (k + 1) % n;
			this.#put(
				points[2 * k]!,
				points[2 * k + 1]!,
				points[2 * j]!,
				points[2 * j + 1]!,
				DRAFT_SEGMENT,
				flags,
				style,
			);
			this.#ofPath(segments, first);
		}
		const { fill, fillAlpha } = style;
		if (fill === undefined || n < 3) return;
		const { triangles, added } = insideOf(Array.from(points));
		if (triangles.length === 0) return;
		const past = 2 * this.count;
		const inside = { fill, fillAlpha };
		for (let k = 0; k < added.length; k += 4) {
			this.#put(added[k]!, added[k + 1]!, added[k + 2]!, added[k + 3]!, DRAFT_SEGMENT, 0, inside);
			this.#ofPath(1, this.count - 1);
		}
		const corner = (k: number): number => {
			if (k >= n) return past + (k - n);
			return k < segments ? 2 * (first + k) : 2 * (first + segments - 1) + 1;
		};
		const fills = new Uint32Array(this.fills.length + triangles.length);
		fills.set(this.fills);
		for (let t = 0; t < triangles.length; t += 1)
			fills[this.fills.length + t] = corner(triangles[t]!);
		this.fills = fills;
	}

	/** The record written last is of a path of `segments`, whose first is the record `first`. */
	#ofPath(segments: number, first: number): void {
		const at = (this.count - 1) * DRAFT_WORDS;
		this.words[at + 4] = segments;
		this.words[at + 7] = first;
	}

	#put(
		x0: number,
		y0: number,
		x1: number,
		y1: number,
		kind: number,
		flags: number,
		style: DraftStyle,
	): void {
		if ((this.count + 1) * DRAFT_WORDS > this.words.length) {
			const grown = new Uint32Array(this.words.length * 2);
			grown.set(this.words);
			this.words = grown;
			this.floats = new Float32Array(grown.buffer);
		}
		const at = this.count * DRAFT_WORDS;
		const { words, floats } = this;
		const bits = flags | (style.imageUnits ? DRAFT_IMAGE : 0);
		floats[at] = x0;
		floats[at + 1] = y0;
		floats[at + 2] = x1;
		floats[at + 3] = y1;
		words[at + 4] = 0;
		words[at + 5] = colourWord(style.stroke ?? 0, alphaByte(style.stroke, style.strokeAlpha));
		words[at + 6] = (kind & 0xff) | ((bits & 0xff) << 8);
		words[at + 7] = 0;
		floats[at + 8] = style.stroke === undefined ? 0 : (style.width ?? 0);
		words[at + 9] = colourWord(style.fill ?? 0, alphaByte(style.fill, style.fillAlpha));
		this.count += 1;
		this.version += 1;
	}
}

/** A colour's alpha as a byte: none for no colour. */
function alphaByte(colour: number | undefined, alpha = 1): number {
	return colour === undefined ? 0 : Math.round(Math.min(1, Math.max(0, alpha)) * 255);
}
