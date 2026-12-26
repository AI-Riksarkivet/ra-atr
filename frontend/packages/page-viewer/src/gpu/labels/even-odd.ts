/**
 * What is inside an outline, by the even-odd rule: a point is inside when a line from it to far away crosses the
 * outline an odd number of times. So both lobes of a figure eight are inside it, and a loop the outline makes within
 * itself is not. The fill, the pick and compare's overlap all read an outline by this module, and the tools a published
 * polygon is read with agree (measured 2026-12-22: pycocotools 2.0.11 and Pillow 13.0.0).
 */
import earcut from 'earcut';

/** An edge that is not level, its lower end first. */
export type Edge = readonly [x0: number, y0: number, x1: number, y1: number];

/** Whether `(px, py)` is inside the closed outline `points[start..end]`, flat `[x0, y0, x1, y1, …]`. */
export function isInside(
	px: number,
	py: number,
	points: ArrayLike<number>,
	start = 0,
	end = points.length,
): boolean {
	let inside = false;
	for (let i = start, j = end - 2; i < end; j = i, i += 2) {
		const xi = points[i]!;
		const yi = points[i + 1]!;
		const xj = points[j]!;
		const yj = points[j + 1]!;
		if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

/** An outline's edges, lowest first, without its level ones, which bound no area. */
export function edgesOf(outline: ArrayLike<number>): Edge[] {
	const edges: Edge[] = [];
	const n = outline.length >> 1;
	for (let i = 0; i < n; i += 1) {
		const j = (i + 1) % n;
		const x0 = outline[2 * i]!;
		const y0 = outline[2 * i + 1]!;
		const x1 = outline[2 * j]!;
		const y1 = outline[2 * j + 1]!;
		if (y0 < y1) edges.push([x0, y0, x1, y1]);
		else if (y1 < y0) edges.push([x1, y1, x0, y0]);
	}
	return edges.sort((e, f) => e[1] - f[1]);
}

/** The most crossings looked for: about a minute of shading with the pencil, to and fro. An outline whose points come in
 *  no order can make millions. */
const MOST_CROSSINGS = 50_000;

/** The heights at which an edge of `p` crosses an edge of `q`, each pair once where the two are one outline's, and no more
 *  than `MOST_CROSSINGS` of them. Both are lowest first (`edgesOf`). */
export function crossingLevels(p: readonly Edge[], q: readonly Edge[]): number[] {
	const levels: number[] = [];
	const own = p === q;
	for (let i = 0; i < p.length; i += 1) {
		const e = p[i]!;
		const ax = e[0];
		const ay = e[1];
		const bx = e[2];
		const by = e[3];
		for (let j = own ? i + 1 : 0; j < q.length; j += 1) {
			const f = q[j]!;
			const cx = f[0];
			const cy = f[1];
			const dx = f[2];
			const dy = f[3];
			// Two that share no height, or no width, cannot cross, nor can any edge that begins higher still.
			if (by <= cy) break;
			if (dy <= ay) continue;
			if (Math.max(ax, bx) <= Math.min(cx, dx) || Math.max(cx, dx) <= Math.min(ax, bx)) continue;
			const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
			if (den === 0) continue;
			const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den;
			const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / den;
			if (t > 0 && t < 1 && u > 0 && u < 1 && levels.push(ay + t * (by - ay)) === MOST_CROSSINGS)
				return levels;
		}
	}
	return levels;
}

/** The heights of an outline's corners and of the points where it crosses itself, in order. Between two of them no edge
 *  begins, ends or crosses another. */
export function levelsOf(edges: readonly Edge[]): Float64Array {
	return Float64Array.from([
		...edges.flatMap((e) => [e[1], e[3]]),
		...crossingLevels(edges, edges),
	]).sort();
}

/** Where an edge is at height `y`. */
function xAt([x0, y0, x1, y1]: Edge, y: number): number {
	return x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
}

/**
 * An outline's edges (lowest first) as one band after another meets them, from the lowest up. Within a band no edge
 * begins, ends or crosses another, so those that meet it stand in one order from left to right; from a band to the next
 * few change places, so the order is kept and put right rather than made again.
 */
export class Bands {
	/** The edges that meet the band from left to right, as their places among the outline's, and where each is at the
	 *  band's middle: the first `count` of each. */
	count = 0;
	met: Uint32Array;
	readonly at: Float64Array;
	/** The edges that met the band before: the first `countBefore`. */
	countBefore = 0;
	metBefore: Uint32Array;
	/** Each edge: where its lower end is, how far across it goes for each unit up, and the height it ends at. */
	readonly #x: Float64Array;
	readonly #low: Float64Array;
	readonly #lean: Float64Array;
	readonly #high: Float64Array;
	/** The first edge not met yet. */
	#next = 0;

	constructor(edges: readonly Edge[]) {
		const n = edges.length;
		this.met = new Uint32Array(n);
		this.metBefore = new Uint32Array(n);
		this.at = new Float64Array(n);
		this.#x = new Float64Array(n);
		this.#low = new Float64Array(n);
		this.#lean = new Float64Array(n);
		this.#high = new Float64Array(n);
		for (let e = 0; e < n; e += 1) {
			const [x0, y0, x1, y1] = edges[e]!;
			this.#x[e] = x0;
			this.#low[e] = y0;
			this.#lean[e] = (x1 - x0) / (y1 - y0);
			this.#high[e] = y1;
		}
	}

	/** Go on to the band from `from` to `to`, two heights next to each other. */
	enter(from: number, to: number): void {
		const middle = from + (to - from) / 2;
		[this.met, this.metBefore] = [this.metBefore, this.met];
		this.countBefore = this.count;
		this.count = 0;
		for (let i = 0; i < this.countBefore; i += 1)
			if (this.#high[this.metBefore[i]!]! > from) this.#meet(this.metBefore[i]!, middle);
		for (; this.#next < this.#low.length && this.#low[this.#next]! <= from; this.#next += 1)
			if (this.#high[this.#next]! > from) this.#meet(this.#next, middle);
	}

	/** Put edge `e` in its place among those met so far. */
	#meet(e: number, y: number): void {
		const { met, at } = this;
		const x = this.#x[e]! + this.#lean[e]! * (y - this.#low[e]!);
		let place = this.count;
		for (; place > 0 && at[place - 1]! > x; place -= 1) {
			met[place] = met[place - 1]!;
			at[place] = at[place - 1]!;
		}
		met[place] = e;
		at[place] = x;
		this.count += 1;
	}
}

/** `outline` with no point given twice in a row, its last and its first among them. */
function distinct(outline: number[]): number[] {
	const n = outline.length;
	const repeats = (i: number): boolean => {
		const j = i === 0 ? n - 2 : i - 2;
		return outline[i] === outline[j] && outline[i + 1] === outline[j + 1];
	};
	let i = 0;
	while (i < n && !repeats(i)) i += 2;
	if (i >= n) return outline;
	const kept: number[] = [];
	for (i = 0; i < n; i += 2) if (!repeats(i)) kept.push(outline[i]!, outline[i + 1]!);
	return kept;
}

/** How many edges in a row are passed over together where the box around them all is clear of an edge. */
const RUN = 16;

interface EdgeBox {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** The box around each run of edges, none for an outline so short that reading its edges one by one is quicker. */
function boxesOf(points: number[]): EdgeBox[] {
	const n = points.length >> 1;
	const boxes: EdgeBox[] = [];
	if (n <= 4 * RUN) return boxes;
	for (let from = 0; from < n; from += RUN) {
		const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		for (let i = from; i <= Math.min(n, from + RUN); i += 1) {
			const x = points[2 * (i % n)]!;
			const y = points[2 * (i % n) + 1]!;
			box.left = Math.min(box.left, x);
			box.right = Math.max(box.right, x);
			box.top = Math.min(box.top, y);
			box.bottom = Math.max(box.bottom, y);
		}
		boxes.push(box);
	}
	return boxes;
}

/** Whether an outline meets itself anywhere but where one edge ends and the next begins. */
function meetsItself(outline: number[]): boolean {
	const points = distinct(outline);
	const n = points.length >> 1;
	const boxes = boxesOf(points);
	for (let i = 0; i < n; i += 1) {
		const next = i + 1 < n ? i + 1 : 0;
		const ax = points[2 * i]!;
		const ay = points[2 * i + 1]!;
		const bx = points[2 * next]!;
		const by = points[2 * next + 1]!;
		const left = Math.min(ax, bx);
		const right = Math.max(ax, bx);
		const top = Math.min(ay, by);
		const bottom = Math.max(ay, by);
		// The edge after this one, and the last edge for the first, only share its end.
		const last = i === 0 ? n - 1 : n;
		for (let k = i + 2; k < last; k += 1) {
			const run = k % RUN === 0 ? boxes[k / RUN] : undefined;
			if (run && (run.top > bottom || run.bottom < top || run.left > right || run.right < left)) {
				k += RUN - 1;
				continue;
			}
			const to = k + 1 < n ? k + 1 : 0;
			const cy = points[2 * k + 1]!;
			const dy = points[2 * to + 1]!;
			if ((cy < top && dy < top) || (cy > bottom && dy > bottom)) continue;
			const cx = points[2 * k]!;
			const dx = points[2 * to]!;
			if ((cx < left && dx < left) || (cx > right && dx > right)) continue;
			// Each edge's ends lie on both sides of the other's line, or on it.
			const c = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
			const d = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
			const a = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
			const b = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
			if (c * d <= 0 && a * b <= 0) return true;
		}
	}
	return false;
}

/** An outline's inside as triangles, three corners each: corner `k` is the outline's point `k`, and past its last one
 *  the points of `added`, flat `[x0, y0, x1, y1, …]`. */
export interface Inside {
	triangles: number[];
	added: number[];
}

/**
 * The triangles of an outline's inside, none over another. An outline that never meets itself is cut by earcut into
 * triangles between its own points. earcut promises nothing for any other, so one of those is cut into trapezoids with
 * level sides, each between the same two edges for as far up as they bound the inside, whose corners are points of
 * their own. One that crosses itself `MOST_CROSSINGS` times or more is earcut's all the same, its inside covered only
 * roughly.
 */
export function insideOf(points: number[]): Inside {
	const added: number[] = [];
	if (!meetsItself(points)) return { triangles: earcut(points), added };
	const triangles: number[] = [];
	const n = points.length >> 1;
	const edges = edgesOf(points);
	const levels = levelsOf(edges);
	if (levels.length >= 2 * edges.length + MOST_CROSSINGS)
		return { triangles: earcut(points), added };
	const bands = new Bands(edges);
	/** The height the trapezoid at the right of each edge begins at. */
	const since = new Float64Array(edges.length);
	const close = (left: number, right: number, to: number): void => {
		const [l, r, from] = [edges[left]!, edges[right]!, since[left]!];
		const k = n + (added.length >> 1);
		added.push(xAt(l, from), from, xAt(r, from), from, xAt(l, to), to, xAt(r, to), to);
		triangles.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
	};
	for (let k = 0; k + 1 < levels.length; k += 1) {
		const from = levels[k]!;
		const to = levels[k + 1]!;
		if (to <= from) continue;
		bands.enter(from, to);
		const { met, count, metBefore, countBefore } = bands;
		// A closed outline crosses every band an even number of times, so the edges stand in pairs, the inside between the
		// two of each. Those before the first change and those after the last one go on as they were.
		const both = Math.min(count, countBefore);
		let start = 0;
		while (start < both && met[start] === metBefore[start]) start += 1;
		start -= start % 2;
		let rest = 0;
		while (rest < both - start && met[count - 1 - rest] === metBefore[countBefore - 1 - rest])
			rest += 1;
		rest -= rest % 2;
		for (let i = start; i < countBefore - rest; i += 2)
			close(metBefore[i]!, metBefore[i + 1]!, from);
		for (let i = start; i < count - rest; i += 2) since[met[i]!] = from;
	}
	for (let i = 0; i < bands.count; i += 2) close(bands.met[i]!, bands.met[i + 1]!, levels.at(-1)!);
	return { triangles, added };
}
