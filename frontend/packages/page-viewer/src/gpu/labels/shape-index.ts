import Flatbush from 'flatbush';
import { isInside } from './even-odd.ts';

/**
 * Picking with a CPU spatial index (`docs/design/renderer.md` §2.7): flatbush over the rows' boxes answers which shapes
 * are near the cursor, and each of those is tested exactly. A pick is judged against what is drawn, the stroke
 * included, and has a tolerance past it: shapes whose drawing holds the cursor come first, smallest area first (a line or
 * a keypoint under the cursor among them, by its box's area); after them the shapes whose drawing is within the
 * tolerance of it, nearest first, so a thin line, a keypoint or a box a few pixels wide is picked without landing on it
 * exactly.
 */

/** How far past what is drawn of a shape, in CSS pixels, a pick still finds it. */
export const PICK_TOLERANCE_PX = 5;

/** How a shape is tested: a box by its box and a polygon by its outline, each holding what is inside it; a line and a
 *  keypoint, which have no inside, by their distance. */
export type PickKind = 'box' | 'polygon' | 'line' | 'point';

/** One shape as a pick tests it; `points[start..end]` is its flat outline or path for a polygon or a line. */
export interface PickShape {
	kind: PickKind;
	x: number;
	y: number;
	w: number;
	h: number;
	points: ArrayLike<number>;
	start: number;
	end: number;
	/** How far its drawing reaches past its geometry, in the units of the shapes: half its stroke for a box, an outline
	 *  or a path, and for a keypoint its marker's radius with half the marker's stroke. */
	reach: number;
}

/** What a pick asks of the layer. */
export interface PickSource {
	/** The farthest any shape's drawing reaches past its geometry (`PickShape.reach`), in the units of the shapes. */
	readonly reach: number;
	/** The rows whose shape may lie within the box, each once: the index's, and the rows it does not hold. */
	near(minX: number, minY: number, maxX: number, maxY: number): number[];
	/** Row `i`'s shape written into `out`; false when the row cannot be picked (hidden, deleted, or not on the
	 *  picture). */
	shape(i: number, out: PickShape): boolean;
}

/** A static index over rows' boxes. A row whose box is not finite is not in it. */
export class ShapeIndex {
	private readonly tree: Flatbush | null;
	private readonly rows: Int32Array;

	constructor(
		x: ArrayLike<number>,
		y: ArrayLike<number>,
		w: ArrayLike<number>,
		h: ArrayLike<number>,
		numRows: number,
	) {
		let count = 0;
		for (let i = 0; i < numRows; i += 1) if (finiteBox(x[i]!, y[i]!, w[i]!, h[i]!)) count += 1;
		this.rows = new Int32Array(count);
		if (count === 0) {
			this.tree = null;
			return;
		}
		const tree = new Flatbush(count);
		let at = 0;
		for (let i = 0; i < numRows; i += 1) {
			const x0 = x[i]!;
			const y0 = y[i]!;
			const w0 = w[i]!;
			const h0 = h[i]!;
			if (!finiteBox(x0, y0, w0, h0)) continue;
			// A box of negative size is held by its corners, so it is found where it is drawn.
			tree.add(
				Math.min(x0, x0 + w0),
				Math.min(y0, y0 + h0),
				Math.max(x0, x0 + w0),
				Math.max(y0, y0 + h0),
			);
			this.rows[at++] = i;
		}
		tree.finish();
		this.tree = tree;
	}

	/** The rows whose box meets the given one. */
	search(minX: number, minY: number, maxX: number, maxY: number): number[] {
		if (this.tree === null) return [];
		const found = this.tree.search(minX, minY, maxX, maxY);
		for (let k = 0; k < found.length; k += 1) found[k] = this.rows[found[k]!]!;
		return found;
	}
}

function finiteBox(x: number, y: number, w: number, h: number): boolean {
	return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h);
}

/**
 * Every shape a pick at `(x, y)` finds, in the order a click cycles through them: those whose drawing holds the point,
 * smallest area first, then those whose drawing is within `tolerance` of it, nearest first (the smaller first at the
 * same distance). `tolerance` is in the units of the shapes.
 */
export function pickAt(x: number, y: number, tolerance: number, source: PickSource): number[] {
	const margin = tolerance + source.reach;
	const rows = source.near(x - margin, y - margin, x + margin, y + margin);
	// The hits, kept sorted as they are found: few rows are near a point, so an insertion is cheaper than a sort.
	const inside: number[] = [];
	const insideArea: number[] = [];
	const nearBy: number[] = [];
	const nearDistance: number[] = [];
	const nearArea: number[] = [];
	const shape = SHAPE;
	for (let k = 0; k < rows.length; k += 1) {
		const row = rows[k]!;
		if (!source.shape(row, shape)) continue;
		const limit = shape.reach + tolerance;
		const squared = squaredDistanceTo(x, y, shape, limit * limit);
		if (squared > limit * limit) continue;
		const area = Math.abs(shape.w * shape.h);
		if (squared <= shape.reach * shape.reach) {
			let at = inside.length;
			while (at > 0 && before(area, row, insideArea[at - 1]!, inside[at - 1]!)) at -= 1;
			inside.splice(at, 0, row);
			insideArea.splice(at, 0, area);
		} else {
			// How far the point is from what is drawn: past the stroke, not the geometry.
			const distance = Math.sqrt(squared) - shape.reach;
			let at = nearBy.length;
			while (
				at > 0 &&
				(distance < nearDistance[at - 1]! ||
					(distance === nearDistance[at - 1]! &&
						before(area, row, nearArea[at - 1]!, nearBy[at - 1]!)))
			)
				at -= 1;
			nearBy.splice(at, 0, row);
			nearDistance.splice(at, 0, distance);
			nearArea.splice(at, 0, area);
		}
	}
	for (let k = 0; k < nearBy.length; k += 1) inside.push(nearBy[k]!);
	return inside;
}

/** Whether a hit of `area` at `row` goes before one of `otherArea` at `otherRow`: the smaller first, then the earlier
 *  row. */
function before(area: number, row: number, otherArea: number, otherRow: number): boolean {
	return area < otherArea || (area === otherArea && row < otherRow);
}

const EMPTY = new Float32Array(0);
/** The one shape every pick writes its rows into in turn (a pick runs to its end before another begins). */
const SHAPE: PickShape = {
	kind: 'box',
	x: 0,
	y: 0,
	w: 0,
	h: 0,
	points: EMPTY,
	start: 0,
	end: 0,
	reach: 0,
};

/**
 * The square of how far `(px, py)` is from a shape's geometry: 0 inside a box or a polygon; from a line's path or a
 * keypoint's position. A shape whose box is farther than `limit` (a squared distance) answers that of its box, without
 * its outline being read.
 */
function squaredDistanceTo(px: number, py: number, shape: PickShape, limit: number): number {
	const { kind, x, y, w, h, points, start, end } = shape;
	if (kind === 'point') return (px - x) ** 2 + (py - y) ** 2;
	const x0 = Math.min(x, x + w);
	const x1 = Math.max(x, x + w);
	const y0 = Math.min(y, y + h);
	const y1 = Math.max(y, y + h);
	const dx = Math.max(x0 - px, 0, px - x1);
	const dy = Math.max(y0 - py, 0, py - y1);
	const toBox = dx * dx + dy * dy;
	if (toBox > limit) return toBox;
	if (kind === 'line') return squaredDistanceToPath(px, py, points, start, end, false);
	if (kind === 'polygon') {
		if (toBox === 0 && isInside(px, py, points, start, end)) return 0;
		return squaredDistanceToPath(px, py, points, start, end, true);
	}
	return toBox;
}

/** The square of the distance from `(px, py)` to the path `points[start..end]`, closed back to its first point when
 *  `closed`. */
function squaredDistanceToPath(
	px: number,
	py: number,
	points: ArrayLike<number>,
	start: number,
	end: number,
	closed: boolean,
): number {
	if (end - start < 2) return Number.POSITIVE_INFINITY;
	let best = (px - points[start]!) ** 2 + (py - points[start + 1]!) ** 2;
	const last = closed ? end : end - 2;
	for (let i = start; i < last; i += 2) {
		const j = i + 2 < end ? i + 2 : start;
		const squared = squaredSegmentDistance(
			px,
			py,
			points[i]!,
			points[i + 1]!,
			points[j]!,
			points[j + 1]!,
		);
		if (squared < best) best = squared;
	}
	return best;
}

/** The square of the distance from `(px, py)` to the segment a→b. */
function squaredSegmentDistance(
	px: number,
	py: number,
	ax: number,
	ay: number,
	bx: number,
	by: number,
): number {
	const dx = bx - ax;
	const dy = by - ay;
	const length = dx * dx + dy * dy;
	const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
	const ex = px - (ax + t * dx);
	const ey = py - (ay + t * dy);
	return ex * ex + ey * ey;
}
