import { describe, expect, it } from 'vitest';
import {
	FORM_BOX,
	FORM_LINE,
	FORM_NONE,
	FORM_POINT,
	FORM_POLYGON,
	cutInsides,
	pack,
	PRIM_BOX,
	PRIM_CIRCLE,
	PRIM_CLOSED,
	PRIM_DELTA,
	PRIM_SEGMENT,
	PRIM_WORDS,
	Scene,
	type ShapeRows,
} from './scene.ts';

interface Row {
	form: number;
	x?: number;
	y?: number;
	w?: number;
	h?: number;
	rotation?: number;
	path?: number[];
}

/** Rows as the scene reads them, each geometry `edits`' over the row's own. */
function rowsOf(rows: Row[], edits: ReadonlyMap<number, Row> = new Map()): ShapeRows {
	const at = (i: number): Row => edits.get(i) ?? rows[i]!;
	return {
		numRows: rows.length,
		form: (i) => at(i).form,
		box: (i, out) => {
			const row = at(i);
			out.x = row.x ?? 0;
			out.y = row.y ?? 0;
			out.w = row.w ?? 0;
			out.h = row.h ?? 0;
			out.rotation = row.rotation ?? 0;
		},
		path: (i, out) => {
			out.values = at(i).path ?? [];
			out.start = 0;
			out.end = out.values.length;
		},
	};
}

/** Each record's row and kind, in the order drawn. */
function drawn(packed: { words: Uint32Array; count: number }): [number, number][] {
	const out: [number, number][] = [];
	for (let r = 0; r < packed.count; r += 1)
		out.push([packed.words[r * PRIM_WORDS + 5]!, packed.words[r * PRIM_WORDS + 6]! & 0xff]);
	return out;
}

const box = (w: number, h: number, x = 0, y = 0): Row => ({ form: FORM_BOX, x, y, w, h });

/** The first point of record `r`, which a fill's corner is read from. */
const corner = (packed: { floats: Float32Array }, r: number): [number, number] => [
	packed.floats[r * PRIM_WORDS]!,
	packed.floats[r * PRIM_WORDS + 1]!,
];

/** A triangle's area. */
const area = (t: [number, number][]): number =>
	Math.abs(
		(t[1]![0] - t[0]![0]) * (t[2]![1] - t[0]![1]) - (t[2]![0] - t[0]![0]) * (t[1]![1] - t[0]![1]),
	) / 2;

describe('packing rows as records', () => {
	it('packs a box as its centre and half size, a point as a circle, a line as its segments and a polygon closed', () => {
		const rows = rowsOf([
			{ form: FORM_BOX, x: 10, y: 20, w: 4, h: 6, rotation: 0.5 },
			{ form: FORM_POINT, x: 3, y: 7 },
			{ form: FORM_LINE, path: [0, 0, 1, 0, 1, 1] },
			{ form: FORM_POLYGON, path: [0, 0, 2, 0, 2, 2] },
			{ form: FORM_NONE },
			{ form: FORM_POLYGON, path: [0, 0, 2, 0] },
		]);
		const packed = pack(rows, Uint32Array.of(0, 1, 2, 3, 4, 5), 0);
		expect(drawn(packed)).toEqual([
			[0, PRIM_BOX],
			[1, PRIM_CIRCLE],
			[2, PRIM_SEGMENT],
			[2, PRIM_SEGMENT],
			[3, PRIM_SEGMENT],
			[3, PRIM_SEGMENT],
			[3, PRIM_SEGMENT],
		]);
		expect([...packed.floats.subarray(0, 5)]).toEqual([12, 23, 2, 3, 0.5]);
		expect([...packed.floats.subarray(PRIM_WORDS, PRIM_WORDS + 2)]).toEqual([3, 7]);
		// The polygon's closing segment runs from its last point back to its first.
		expect([...packed.floats.subarray(6 * PRIM_WORDS, 6 * PRIM_WORDS + 4)]).toEqual([2, 2, 0, 0]);
	});

	it('names on each segment its path’s count of segments and first record, and marks a polygon’s closed', () => {
		const rows = rowsOf([
			box(1, 1),
			{ form: FORM_LINE, path: [0, 0, 1, 0, 1, 1] },
			{ form: FORM_POLYGON, path: [0, 0, 2, 0, 2, 2] },
		]);
		const packed = pack(rows, Uint32Array.of(0, 1, 2), 0);
		const path = (r: number) => [
			packed.words[r * PRIM_WORDS + 4],
			packed.words[r * PRIM_WORDS + 7],
			(packed.words[r * PRIM_WORDS + 6]! >> 8) & PRIM_CLOSED,
		];
		expect([1, 2, 3, 4, 5].map(path)).toEqual([
			[2, 1, 0],
			[2, 1, 0],
			[3, 3, PRIM_CLOSED],
			[3, 3, PRIM_CLOSED],
			[3, 3, PRIM_CLOSED],
		]);
	});

	it('cuts each polygon’s inside into triangles over its own records, leaving a concave one’s notch out, and a line none', () => {
		// A U: its notch, between x 1 and 2 above y 1, is outside it.
		const u = [0, 0, 3, 0, 3, 3, 2, 3, 2, 1, 1, 1, 1, 3, 0, 3];
		const rows = rowsOf([
			{ form: FORM_LINE, path: [0, 0, 5, 5] },
			{ form: FORM_POLYGON, path: u },
			{ form: FORM_POLYGON, path: [10, 10, 12, 10, 12, 12] },
		]);
		const packed = pack(rows, Uint32Array.of(0, 1, 2), 0);
		const { packed: cut, fill: indices } = cutInsides(packed);
		expect(cut).toBe(packed);
		// Each triangle's corners are the first points of its polygon's own segments.
		const triangles: [number, number][][] = [];
		for (let k = 0; k < indices.length; k += 3)
			triangles.push([...indices.subarray(k, k + 3)].map((r) => corner(packed, r)));
		const inside = (t: [number, number][], [x, y]: [number, number]) => {
			const side = (a: [number, number], b: [number, number]) =>
				(b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
			const s = [side(t[0]!, t[1]!), side(t[1]!, t[2]!), side(t[2]!, t[0]!)];
			return s.every((v) => v >= 0) || s.every((v) => v <= 0);
		};
		// The line packs record 0; the U records 1 to 8, the triangle 9 to 11.
		const uTriangles = triangles.filter((t) => t.every(([x]) => x < 10));
		expect(uTriangles.reduce((sum, t) => sum + area(t), 0)).toBe(7);
		expect(uTriangles.some((t) => inside(t, [1.5, 2]))).toBe(false);
		expect(uTriangles.some((t) => inside(t, [0.5, 2]))).toBe(true);
		expect([...indices].every((r) => r >= 1 && r <= 11)).toBe(true);
		expect(triangles.filter((t) => t.every(([x]) => x >= 10)).map(area)).toEqual([2]);
	});

	it('fills a polygon that crosses itself from records past the drawn ones, each of its row and its batch', () => {
		const rows = rowsOf([
			{ form: FORM_POLYGON, path: [10, 10, 12, 10, 12, 12] },
			{ form: FORM_POLYGON, path: [0, 0, 4, 4, 4, 0, 0, 4] },
		]);
		const packed = pack(rows, Uint32Array.of(0, 1), PRIM_DELTA);
		const { packed: cut, fill } = cutInsides(packed);
		expect(cut.count).toBe(packed.count);
		expect(cut.words.subarray(0, packed.words.length)).toEqual(packed.words);
		const filled = [0, 0];
		for (let k = 0; k < fill.length; k += 3) {
			const records = [...fill.subarray(k, k + 3)];
			const [row] = records.map((r) => cut.words[r * PRIM_WORDS + 5]!);
			filled[row!]! += area(records.map((r) => corner(cut, r)));
			for (const r of records) {
				expect(cut.words[r * PRIM_WORDS + 5]).toBe(row);
				expect((cut.words[r * PRIM_WORDS + 6]! >> 8) & PRIM_DELTA).toBe(PRIM_DELTA);
			}
		}
		// The triangle, and the figure eight's two lobes of 4 each.
		expect(filled).toEqual([2, 8]);
	});

	it('marks the delta batch on every record it packs', () => {
		const packed = pack(rowsOf([box(1, 1)]), Uint32Array.of(0), PRIM_DELTA);
		expect(packed.words[6]! >> 8).toBe(PRIM_DELTA);
	});
});

describe('the base and the delta', () => {
	const table = [box(2, 2), box(10, 10), box(5, 5), { form: FORM_NONE }, box(5, 5)];

	it('draws the base largest first, rows of one area in row order, and a row with no shape not at all', () => {
		const scene = new Scene();
		scene.rebuild(rowsOf(table), new Map());
		expect([...scene.base.rows]).toEqual([1, 2, 4, 0]);
		expect(scene.delta.count).toBe(0);
	});

	it('draws an edited row from the delta, above the base, its base copy superseded, until a fold puts it in its place', () => {
		const scene = new Scene();
		scene.rebuild(rowsOf(table), new Map());
		const edits = new Map([[1, box(1, 1)]]);
		scene.settle(rowsOf(table, edits), edits);
		expect([...scene.delta.rows]).toEqual([1]);
		expect(scene.superseded(1)).toBe(true);
		expect(scene.superseded(2)).toBe(false);
		expect(scene.foldable).toBe(true);
		// The same edit settled again changes nothing.
		const delta = scene.delta;
		scene.settle(rowsOf(table, edits), edits);
		expect([...scene.delta.rows]).toEqual([...delta.rows]);

		scene.rebuild(rowsOf(table, edits), edits);
		scene.settle(rowsOf(table, edits), edits);
		expect([...scene.base.rows]).toEqual([2, 4, 0, 1]);
		expect(scene.delta.count).toBe(0);
		expect(scene.superseded(1)).toBe(false);
		expect(scene.foldable).toBe(false);
	});

	it('cuts the base’s polygons when asked after it is packed, and the delta’s whenever it is packed', () => {
		const polygon = { form: FORM_POLYGON, path: [0, 0, 4, 0, 4, 4], x: 0, y: 0, w: 4, h: 4 };
		const rows = [polygon, polygon];
		const scene = new Scene();
		scene.rebuild(rowsOf(rows), new Map());
		expect(scene.baseFill).toHaveLength(0);
		scene.cutFills();
		expect(scene.baseFill).toHaveLength(6);
		const edits = new Map([[1, { ...polygon, path: [0, 0, 8, 0, 8, 8] }]]);
		scene.settle(rowsOf(rows, edits), edits);
		expect([...scene.deltaFill].sort()).toEqual([0, 1, 2]);
	});

	it('draws a row appended since the base from the delta, which a fold puts in its place', () => {
		const scene = new Scene();
		scene.rebuild(rowsOf(table), new Map());
		const grown = [...table, box(100, 100)];
		scene.settle(rowsOf(grown), new Map());
		expect([...scene.delta.rows]).toEqual([5]);
		expect(scene.foldable).toBe(true);
	});

	it('draws a row whose edit was undone back from the delta, since the base was packed with the edit', () => {
		const scene = new Scene();
		const edits = new Map([[2, box(50, 50)]]);
		scene.rebuild(rowsOf(table, edits), edits);
		scene.settle(rowsOf(table), new Map());
		expect([...scene.delta.rows]).toEqual([2]);
		expect(scene.superseded(2)).toBe(true);
	});

	it('reads only the rows the delta holds when it settles a shape drawn on a table of thousands', () => {
		const many = Array.from({ length: 5000 }, (_, i) => box(1 + (i % 7), 1));
		const scene = new Scene();
		scene.rebuild(rowsOf(many), new Map());
		const read = new Set<number>();
		const grown = rowsOf([...many, box(9, 9)]);
		const counted: ShapeRows = {
			numRows: grown.numRows,
			form: (i) => (read.add(i), grown.form(i)),
			box: (i, out) => (read.add(i), grown.box(i, out)),
			path: (i, out) => (read.add(i), grown.path(i, out)),
		};
		const edits = new Map([[42, box(2, 2)]]);
		scene.settle(counted, edits);
		expect([...scene.delta.rows]).toEqual([5000, 42]);
		expect([...read].sort((a, b) => a - b)).toEqual([42, 5000]);
	});
});
