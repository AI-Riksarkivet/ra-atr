/**
 * What the shape renderer draws of a label table, as records the GPU reads (`docs/design/renderer.md` §2.4, §2.6): two
 * batches, drawn in order.
 *
 * - **The base** is packed from every row in bulk when a table is read, and again when the app is idle after an edit
 *   (`fold`). It is ordered **largest area first**, so a small shape is drawn over a large one, the rule picking uses
 *   (smallest first). Its polygons' fills are cut apart from its packing (`cutFills`), so a table's first frame, its
 *   outlines, need not wait for them.
 * - **The delta** holds only the rows whose geometry differs from the base's copy of them: a row an edit moved, or made
 *   another kind of shape, since the base was packed, and a row appended after it (a shape drawn). Each such row's
 *   base copy is superseded (8 bytes of its style, `style.ts`) and the delta is packed again whole, so an edit packs
 *   and uploads only its own rows. The delta is drawn after the base, so a row being edited is drawn above every base
 *   shape until the next fold puts it back in its place.
 *
 * A record is 32 bytes (`PRIM_WORDS` words), one of five kinds, every one of them drawn as one quad (six vertices, the
 * vertex shader reading `records[vertex_index / 6]`): a box (a centre, a half size and a turn, in image units), a
 * keypoint's circle (a centre in image units, its radius in screen pixels), one segment of an outline or a line (its
 * two ends), a link (`link-path.ts`), and a video track's stretch, two records whose first draws its box at the playhead
 * and whose second draws nothing (`packSegments`). One buffer of them for every kind keeps the draw order the base's, across kinds,
 * in one draw call.
 *
 * ```
 * p0 vec2f | p1 vec2f | rotation f32 | row u32 | kind u8, flags u8 | pad
 * ```
 *
 * A path's segments are consecutive records, and each one names its path where a box keeps its turn and its pad: how
 * many segments the path has (word 4) and the index of its first record in the batch (word 7). Its outline is drawn
 * translucent, each pixel by the one segment nearest to it (`shapes.fragment.wgsl`), which finds its neighbours by
 * them. A polygon's fill is triangles over the same records (`cutInsides`): segment `k` starts at point `k`.
 */
import { words as words64 } from '#lib/gpu/core/words.ts';
import { insideOf } from './even-odd.ts';

/** How a row is drawn: not at all by this renderer (a mask, a row with no geometry), a box, a keypoint, an open path
 *  (a line, a baseline) or a closed one (a polygon's outline). */
export const FORM_NONE = 0;
export const FORM_BOX = 1;
export const FORM_POINT = 2;
export const FORM_LINE = 3;
export const FORM_POLYGON = 4;

/** A record's kind. */
export const PRIM_BOX = 0;
export const PRIM_CIRCLE = 1;
export const PRIM_SEGMENT = 2;
export const PRIM_LINK = 3;
/** A stretch of a video track: two records, its start's and its end's (`packSegments`). */
const PRIM_TRACK = 4;

/** A record's flag: it is the delta's, so its row's `superseded` style does not hide it. */
export const PRIM_DELTA = 1;
/** A segment's flag: its path is closed, its last segment joined to its first. */
export const PRIM_CLOSED = 2;
/** A track stretch's flag: it has no end, its box held still from its start on. */
export const PRIM_HELD = 4;

/** Words a record takes. */
export const PRIM_WORDS = 8;

/** A row's box, as `ShapeRows.box` writes it: its top left, size and turn about its centre, in image units. */
export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
	rotation: number;
}

/** A row's path, as `ShapeRows.path` writes it: `values[start..end]`, flat `[x0, y0, x1, y1, …]`. */
export interface Path {
	values: ArrayLike<number>;
	start: number;
	end: number;
}

/** Where every row is now, as the scene reads it: its form, its box and its path, an edit's or a track's over the
 *  table's. */
export interface ShapeRows {
	numRows: number;
	form(i: number): number;
	box(i: number, out: Box): void;
	path(i: number, out: Path): void;
}

/** Records packed for the GPU, with the words seen as floats over the same bytes. */
export interface Packed {
	readonly words: Uint32Array;
	readonly floats: Float32Array;
	/** How many are drawn. Any past them each hold one corner of a fill (`cutInsides`). */
	readonly count: number;
	/** The rows packed, in the order drawn. */
	readonly rows: Uint32Array;
}

/** No triangles. */
const NO_FILLS = new Uint32Array(0);

const EMPTY: Packed = {
	words: new Uint32Array(0),
	floats: new Float32Array(0),
	count: 0,
	rows: new Uint32Array(0),
};

/** How many records a row of `form` with a path of `values` numbers packs into. */
function recordsOf(form: number, values: number): number {
	if (form === FORM_BOX || form === FORM_POINT) return 1;
	const points = values >> 1;
	if (form === FORM_LINE) return points >= 2 ? points - 1 : 0;
	if (form === FORM_POLYGON) return points >= 3 ? points : 0;
	return 0;
}

/** Pack `order`'s rows as records, in that order, each with `flags`. */
export function pack(rows: ShapeRows, order: Uint32Array, flags: number): Packed {
	if (order.length === 0) return EMPTY;
	const box: Box = { x: 0, y: 0, w: 0, h: 0, rotation: 0 };
	const path: Path = { values: [], start: 0, end: 0 };
	let count = 0;
	for (const i of order) {
		const form = rows.form(i);
		if (form === FORM_LINE || form === FORM_POLYGON) {
			rows.path(i, path);
			count += recordsOf(form, path.end - path.start);
		} else count += recordsOf(form, 0);
	}
	const words = new Uint32Array(count * PRIM_WORDS);
	const floats = new Float32Array(words.buffer);
	let at = 0;
	const put = (
		x0: number,
		y0: number,
		x1: number,
		y1: number,
		row: number,
		kind: number,
		bits = flags,
	): void => {
		floats[at] = x0;
		floats[at + 1] = y0;
		floats[at + 2] = x1;
		floats[at + 3] = y1;
		words[at + 5] = row;
		words[at + 6] = (kind & 0xff) | ((bits & 0xff) << 8);
		at += PRIM_WORDS;
	};
	for (const i of order) {
		const form = rows.form(i);
		if (form === FORM_BOX) {
			rows.box(i, box);
			floats[at + 4] = box.rotation;
			put(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2, i, PRIM_BOX);
		} else if (form === FORM_POINT) {
			rows.box(i, box);
			put(box.x, box.y, 0, 0, i, PRIM_CIRCLE);
		} else if (form === FORM_LINE || form === FORM_POLYGON) {
			rows.path(i, path);
			const { values, start, end } = path;
			const segments = recordsOf(form, end - start);
			if (segments === 0) continue;
			const first = at / PRIM_WORDS;
			const bits = form === FORM_POLYGON ? flags | PRIM_CLOSED : flags;
			const segment = (k: number, j: number): void => {
				words[at + 4] = segments;
				words[at + 7] = first;
				put(values[k]!, values[k + 1]!, values[j]!, values[j + 1]!, i, PRIM_SEGMENT, bits);
			};
			for (let k = start; k + 3 < end; k += 2) segment(k, k + 2);
			if (form === FORM_POLYGON) segment(start + ((end - start) & ~1) - 2, start);
		}
	}
	return { words, floats, count, rows: order };
}

/** `rows`' drawn rows (any form but none), largest box area first; rows of one area in row order. Reads the
 *  candidates alone, so the delta's rows are ordered without the table's being read. */
function largestFirst(rows: ShapeRows, candidates: Iterable<number>): Uint32Array {
	const box: Box = { x: 0, y: 0, w: 0, h: 0, rotation: 0 };
	const drawn: number[] = [];
	const areas: number[] = [];
	for (const i of candidates) {
		if (rows.form(i) === FORM_NONE) continue;
		rows.box(i, box);
		drawn.push(i);
		areas.push(Math.abs(box.w * box.h));
	}
	const order = Uint32Array.from(drawn.keys()).sort(
		(a, b) => areas[b]! - areas[a]! || drawn[a]! - drawn[b]!,
	);
	return order.map((k) => drawn[k]!);
}

/**
 * The two batches and what they stand for. Overrides are compared by identity: the base keeps the override object each
 * row's base copy was packed from, and a row whose override is another object since is the delta's.
 */
export class Scene {
	/** Records of every row the base was packed over, largest first; a new object each time it is packed. */
	base: Packed = EMPTY;
	/** Records of the rows whose geometry differs from the base's copy; a new object each time it is packed. */
	delta: Packed = EMPTY;
	/** The base's polygon fills, none until they are cut (`cutFills`) after it is packed. */
	baseFill: Uint32Array = NO_FILLS;
	/** The delta's polygon fills, cut whenever it is packed. */
	deltaFill: Uint32Array = NO_FILLS;
	/** How many rows of the table the base was packed over: a row past them is a shape appended since. */
	#baseRows = 0;
	/** The override each row's base copy was packed from. */
	#baseOverrides = new Map<number, unknown>();
	#deltaRows = new Set<number>();

	/** Whether the base was packed since its fills were cut. */
	#fillsDue = false;

	/** Pack the base from every row as it is now (`overrides` the edits it is packed with); the delta is then empty.
	 *  The base has no fills until they are cut (`cutFills`). */
	rebuild(rows: ShapeRows, overrides: ReadonlyMap<number, unknown>): void {
		this.adopt(stageBase(rows, overrides));
	}

	/** Draw `staged` as the base, packed apart (`stageBase`), its fills too when they were cut (`cutStagedFills`); the
	 *  delta is then empty, and `settle` puts back in it what changed since it was packed. */
	adopt(staged: StagedBase): void {
		this.base = staged.base;
		this.#baseRows = staged.rows;
		this.#baseOverrides = staged.overrides;
		this.#deltaRows = new Set();
		this.delta = EMPTY;
		this.baseFill = staged.fill ?? NO_FILLS;
		this.#fillsDue = staged.fill === null;
		this.deltaFill = NO_FILLS;
	}

	/** Whether the base's fills wait to be cut. */
	get fillsDue(): boolean {
		return this.#fillsDue;
	}

	/** Cut the base's polygon fills, when it was packed since they were last cut. */
	cutFills(): void {
		if (!this.#fillsDue) return;
		this.#fillsDue = false;
		({ packed: this.base, fill: this.baseFill } = cutInsides(this.base));
	}

	/** The delta as `overrides` (edits) leave it, packed again: the rows whose geometry the base does not hold. */
	settle(rows: ShapeRows, overrides: ReadonlyMap<number, unknown>): void {
		const next = new Set<number>();
		for (const [i, geometry] of overrides)
			if (i < rows.numRows && this.#baseOverrides.get(i) !== geometry) next.add(i);
		for (const [i] of this.#baseOverrides)
			if (i < rows.numRows && !overrides.has(i) && i < this.#baseRows) next.add(i);
		for (let i = this.#baseRows; i < rows.numRows; i += 1) next.add(i);
		this.#deltaRows = next;
		const packed = pack(rows, largestFirst(rows, next), PRIM_DELTA);
		({ packed: this.delta, fill: this.deltaFill } = cutInsides(packed));
	}

	/** The rows the delta draws: each one's base copy is superseded. */
	get deltaRows(): ReadonlySet<number> {
		return this.#deltaRows;
	}

	/** Whether row `i`'s base copy is not drawn: the delta draws it. */
	superseded(i: number): boolean {
		return this.#deltaRows.has(i);
	}

	/** Whether the delta holds a row: what an idle fold puts back in its place. */
	get foldable(): boolean {
		return this.#deltaRows.size > 0;
	}
}

/** A base packed apart from the one drawn, over the rows and with the edits as they were then, its fills cut or not
 *  yet (null): an idle fold packs it and cuts its fills each in a task of its own, then the scene takes it whole
 *  (`Scene.adopt`). */
export interface StagedBase {
	base: Packed;
	fill: Uint32Array | null;
	rows: number;
	overrides: Map<number, unknown>;
}

/** Pack a base from every row as it is now, largest first, `overrides` the edits it is packed with. */
export function stageBase(rows: ShapeRows, overrides: ReadonlyMap<number, unknown>): StagedBase {
	const all = { [Symbol.iterator]: () => rowsUpTo(rows.numRows) };
	return {
		base: pack(rows, largestFirst(rows, all), 0),
		fill: null,
		rows: rows.numRows,
		overrides: new Map(overrides),
	};
}

/** Cut a staged base's polygon fills. */
export function cutStagedFills(staged: StagedBase): void {
	if (staged.fill !== null) return;
	({ packed: staged.base, fill: staged.fill } = cutInsides(staged.base));
}

/** A box as a track stretch holds it: its top left and size, in image units. */
export interface SegmentBox {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** A track stretch as `packSegments` takes it (`#lib/canvas/temporal/tracks.ts` `segmentsOf`): from whole unit `from`
 *  of the item's time base up to `to` (null: held from `from` on), its box moving from `a` to `b`, drawn as row `row`. */
export interface SegmentLike {
	row: number;
	from: number;
	to: number | null;
	a: SegmentBox;
	b: SegmentBox;
}

/**
 * Video tracks' stretches as records the vertex shader interpolates at the playhead (`docs/design/renderer.md` §4.4),
 * two records (64 bytes) a stretch, so a frame that moves the playhead writes the time uniform and nothing else:
 *
 * ```
 * start: a.xy vec2f | a.size vec2f | from low u32 | row u32 | kind u8, flags u8 | from high u32
 * end:   b.xy vec2f | b.size vec2f | to low u32   | row u32 | kind u8, flags u8 | to high u32
 * ```
 *
 * Times are whole units as their low and high 32-bit words, compared with the playhead's in whole numbers in the shader,
 * which draws the stretch's box on the units `[from, to)` and none elsewhere. A stretch keeps its place while the track
 * keeps its keyframes, so one keyframe moved rewrites the two stretches it ends and starts.
 */
export function packSegments(segments: readonly SegmentLike[]): Packed {
	if (segments.length === 0) return EMPTY;
	const words = new Uint32Array(segments.length * 2 * PRIM_WORDS);
	const floats = new Float32Array(words.buffer);
	const rows = new Uint32Array(segments.length);
	let at = 0;
	const put = (box: SegmentBox, unit: number, row: number, flags: number): void => {
		const [low, high] = words64(unit);
		floats[at] = box.x;
		floats[at + 1] = box.y;
		floats[at + 2] = box.width;
		floats[at + 3] = box.height;
		words[at + 4] = low;
		words[at + 5] = row;
		words[at + 6] = PRIM_TRACK | (flags << 8);
		words[at + 7] = high;
		at += PRIM_WORDS;
	};
	segments.forEach((segment, k) => {
		const flags = segment.to === null ? PRIM_HELD : 0;
		put(segment.a, segment.from, segment.row, flags);
		put(segment.b, segment.to ?? segment.from, segment.row, flags);
		rows[k] = segment.row;
	});
	return { words, floats, count: segments.length * 2, rows };
}

function* rowsUpTo(n: number): Generator<number> {
	for (let i = 0; i < n; i += 1) yield i;
}

/**
 * `packed` with the insides of its polygons cut into triangles (`insideOf`, `docs/design/renderer.md` §2.4), in its
 * order, as indices of its records: segment `k` of a polygon starts at its point `k`. The fill pipeline draws them as one
 * indexed draw over the records the outlines are drawn from, so a fill costs its indices alone; its colour, and whether
 * it is drawn, are its row's style. The corners an outline that crosses itself is cut at are no point of it: each is a
 * record of its own past the drawn ones.
 */
export function cutInsides(packed: Packed): { packed: Packed; fill: Uint32Array } {
	const { words, floats, count, rows } = packed;
	const parts: number[][] = [];
	let total = 0;
	const points: number[] = [];
	/** The corners that are no outline's point, and the first record of the polygon each is of. */
	const corners: number[] = [];
	const polygons: number[] = [];
	for (let r = 0; r < count; r += 1) {
		const at = r * PRIM_WORDS;
		const packedWord = words[at + 6]!;
		// A polygon's first segment: its path closed, and the record its path names as its first.
		if ((packedWord & 0xff) !== PRIM_SEGMENT || ((packedWord >> 8) & PRIM_CLOSED) === 0) continue;
		if (words[at + 7] !== r) continue;
		const n = words[at + 4]!;
		points.length = 2 * n;
		for (let k = 0; k < n; k += 1) {
			points[2 * k] = floats[at + k * PRIM_WORDS]!;
			points[2 * k + 1] = floats[at + k * PRIM_WORDS + 1]!;
		}
		const { triangles, added } = insideOf(points);
		const past = count + polygons.length - n;
		for (let k = 0; k < triangles.length; k += 1)
			triangles[k] = triangles[k]! + (triangles[k]! < n ? r : past);
		for (let k = 0; k < added.length; k += 2) {
			corners.push(added[k]!, added[k + 1]!);
			polygons.push(r);
		}
		parts.push(triangles);
		total += triangles.length;
		r += n - 1;
	}
	if (total === 0) return { packed, fill: NO_FILLS };
	const fill = new Uint32Array(total);
	let at = 0;
	for (const part of parts) {
		fill.set(part, at);
		at += part.length;
	}
	if (polygons.length === 0) return { packed, fill };
	const longer = new Uint32Array((count + polygons.length) * PRIM_WORDS);
	const longerFloats = new Float32Array(longer.buffer);
	longer.set(words);
	for (let k = 0; k < polygons.length; k += 1) {
		const record = (count + k) * PRIM_WORDS;
		const of = polygons[k]! * PRIM_WORDS;
		longerFloats[record] = corners[2 * k]!;
		longerFloats[record + 1] = corners[2 * k + 1]!;
		// Whose fill it is, and which batch's.
		longer[record + 5] = words[of + 5]!;
		longer[record + 6] = words[of + 6]!;
	}
	return { packed: { words: longer, floats: longerFloats, count, rows }, fill };
}
