/** Where the lines of a page run, found on its ink, and what ink stands in each column of one. */
import type { Columns } from './align.ts';
import type { Ink } from './ink.ts';
import { each, type Steps } from './steps.ts';

/** A line's run in pixels of the ink: the middle of its small letters, `mid` at column `from` and `slope` down a column. */
export interface Strip {
	readonly from: number;
	readonly to: number;
	readonly mid: number;
	readonly slope: number;
}

/** The small letters' height, and how far a line's letters reach over and under its middle, in pitches. */
export const LETTERS = 0.36;
const ABOVE = 0.62;
const BELOW = 0.5;
const STEEPEST = 0.15;

export const median = (values: readonly number[]): number => {
	const sorted = values.toSorted((a, b) => a - b);
	const middle = sorted.length >> 1;
	return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const clamp = (value: number, least: number, most: number) =>
	Math.min(Math.max(value, least), most);

/** Ink a row along lines of a slope, rows counted from `top` at the middle column of [from, to). */
export function rowsAlong(
	ink: Ink,
	from: number,
	to: number,
	top: number,
	bottom: number,
	slope: number,
): Float32Array {
	const rows = new Float32Array(Math.max(0, bottom - top));
	const middle = (from + to) / 2;
	const step = Math.max(1, Math.floor((to - from) / 700));
	for (let x = Math.max(0, from); x < Math.min(ink.width, to); x += step) {
		const shift = Math.round(slope * (x - middle));
		const first = Math.max(top, -shift);
		const last = Math.min(bottom, ink.height - shift);
		for (let y = first, at = (first + shift) * ink.width + x; y < last; y++, at += ink.width)
			rows[y - top]! += ink.mask[at]!;
	}
	return rows;
}

/** Each row's mean over `reach` rows round it. */
export function smooth(rows: Float32Array, reach: number): Float32Array {
	const half = Math.max(1, Math.round(reach / 2));
	const sums = new Float32Array(rows.length + 1);
	for (let i = 0; i < rows.length; i++) sums[i + 1] = sums[i]! + rows[i]!;
	return rows.map((_, i) => {
		const [a, b] = [Math.max(0, i - half), Math.min(rows.length, i + half + 1)];
		return (sums[b]! - sums[a]!) / (2 * half + 1);
	});
}

/** The least from one row to the next, as a share of what it mostly is, and the least ink of a row beside the others'. */
export const LEAST_APART = 0.6;
const LEAST_INK = 0.04;

/** The highest places of a profile within [first, last], none of them as near to a higher one as `apart`. */
export function peaksOf(
	profile: Float32Array,
	first: number,
	last: number,
	apart: number,
): number[] {
	const peaks: number[] = [];
	for (let i = Math.max(1, first); i <= Math.min(last, profile.length - 2); i++)
		if (profile[i]! > profile[i - 1]! && profile[i]! >= profile[i + 1]!) peaks.push(i);
	peaks.sort((a, b) => profile[b]! - profile[a]!);
	const least = LEAST_INK * (profile[peaks[Math.floor(peaks.length / 10)]!] ?? 0);
	const taken: number[] = [];
	for (const i of peaks)
		if (profile[i]! > least && taken.every((k) => Math.abs(k - i) > apart)) taken.push(i);
	return taken.sort((a, b) => a - b);
}

/** How unlike each other rows are: the more, the clearer lines stand out. */
export const energy = (rows: Float32Array) => rows.reduce((sum, v) => sum + v * v, 0);

/** The strip that holds the most of a line's small letters, near the one it is thought to run in. */
function settle(ink: Ink, strip: Strip, pitch: number, reach = 0.3): Strip {
	const middle = (strip.from + strip.to) / 2;
	const at = strip.mid + strip.slope * (middle - strip.from);
	const [top, bottom] = [
		Math.round(at - pitch * (reach + 0.5)),
		Math.round(at + pitch * (reach + 0.5)),
	];
	let best = { value: -1, mid: at, slope: strip.slope };
	const wide = (strip.to - strip.from) / pitch;
	// A short line says little about its slope.
	const bend = wide > 6 ? 0.03 : wide > 3 ? 0.015 : 0;
	for (let slope = strip.slope - bend; slope <= strip.slope + bend + 1e-9; slope += 0.0075) {
		const rows = smooth(rowsAlong(ink, strip.from, strip.to, top, bottom, slope), pitch * LETTERS);
		rows.forEach((value, i) => {
			const off = Math.abs(top + i - at) / pitch;
			if (off > reach) return;
			const weighed = value * (1 - 0.35 * (off / reach) ** 2);
			if (weighed > best.value) best = { value: weighed, mid: top + i, slope };
		});
		if (bend === 0) break;
	}
	return { ...strip, mid: best.mid - best.slope * (middle - strip.from), slope: best.slope };
}

/** The strip of a line whose outline is known. */
export function stripOf(
	outline: readonly (readonly [number, number])[],
	ink: Ink,
	pitch: number,
): Strip {
	const points = outline.map(([x, y]) => [x * ink.scale, y * ink.scale] as const);
	const xs = points.map(([x]) => x);
	const from = clamp(Math.floor(Math.min(...xs)), 0, ink.width - 1);
	const to = clamp(Math.ceil(Math.max(...xs)), from + 1, ink.width);
	const middles: [number, number][] = [];
	const steps = 24;
	for (let i = 0; i < steps; i++) {
		const x = from + ((i + 0.5) * (to - from)) / steps;
		const crossed: number[] = [];
		points.forEach(([x0, y0], k) => {
			const [x1, y1] = points[(k + 1) % points.length]!;
			if (x0 <= x !== x1 <= x) crossed.push(y0 + ((x - x0) * (y1 - y0)) / (x1 - x0));
		});
		if (crossed.length > 1) middles.push([x, (Math.min(...crossed) + Math.max(...crossed)) / 2]);
	}
	if (middles.length === 0) {
		const ys = points.map(([, y]) => y);
		return settle(ink, { from, to, mid: (Math.min(...ys) + Math.max(...ys)) / 2, slope: 0 }, pitch);
	}
	const slope = slopeOf([middles]);
	const mid = median(middles.map(([x, y]) => y - slope * (x - from)));
	return settle(ink, { from, to, mid, slope }, pitch);
}

/** The slope most pairs of points of the same line agree on. */
function slopeOf(lines: readonly (readonly (readonly [number, number])[])[]): number {
	const slopes: number[] = [];
	for (const points of lines)
		points.forEach(([x0, y0], i) => {
			for (const [x1, y1] of points.slice(i + 1)) {
				const run = x1 - x0;
				// A pair far apart says more: it counts as often as it is wide.
				const times = Math.min(6, Math.floor(Math.abs(run) / 60));
				for (let k = 0; k < times; k++) slopes.push((y1 - y0) / run);
			}
		});
	return slopes.length ? clamp(median(slopes), -STEEPEST, STEEPEST) : 0;
}

/** What is known of a line before it is found: its first and last column, and the middles of what was looked at. */
export interface Thought {
	readonly from: number;
	readonly to: number;
	readonly points: readonly (readonly [number, number])[];
	/** Of one that nothing was looked at of: between which heights it stands, and on which row of writing there. */
	readonly room?: { readonly top: number; readonly bottom: number; readonly nth: number };
}

/** Lines whose stretches share this much of the shorter one stand one under the other. */
const STACKED = 0.4;
const ROUNDS = 4;
/** A row of writing in a room has this much of the ink that a row beside it has: less is what hangs down from there. */
const WRITTEN = 0.4;

/** The middle of that row of writing in a room; undefined where there are not so many. */
function rowIn(
	ink: Ink,
	{ from, to, room }: Thought,
	pitch: number,
	slope: number,
): number | undefined {
	if (!room) return undefined;
	const top = Math.round(room.top - pitch);
	const rows = smooth(
		rowsAlong(ink, from, to, top, Math.round(room.bottom + pitch), slope),
		pitch * LETTERS,
	);
	const least = WRITTEN * Math.max(...rows);
	const written = peaksOf(
		rows,
		Math.ceil(room.top) - top,
		Math.floor(room.bottom) - top,
		LEAST_APART * pitch,
	).filter((row) => rows[row]! > least);
	const row = written[room.nth];
	return row === undefined ? undefined : top + row;
}

/**
 * The strips of lines that are only thought to be somewhere, all in pixels of the ink: each on the row of ink nearest
 * to where it is thought to be, over its own stretch, so that a note in the margin does not take the line beside it.
 */
export function* stripsNear(lines: readonly Thought[], ink: Ink, pitch: number): Steps<Strip[]> {
	const guess = slopeOf(lines.map(({ points }) => points));
	const wide = lines.toSorted((a, b) => b.to - b.from - (a.to - a.from)).slice(0, 12);
	let slope = guess;
	let most = -1;
	for (let s = guess - 0.04; s <= guess + 0.0401; s += 0.005) {
		yield;
		let value = 0;
		for (const { from, to, points } of wide) {
			const y = rowAt(points, s, (from + to) / 2);
			value += energy(rowsAlong(ink, from, to, Math.round(y - pitch), Math.round(y + pitch), s));
		}
		value *= 1 - 2 * Math.abs(s - guess);
		if (value > most) [most, slope] = [value, s];
	}
	const found = yield* each(lines, (line) => {
		const { from, to, points } = line;
		const middle = (from + to) / 2;
		const thought = rowIn(ink, line, pitch, slope) ?? rowAt(points, slope, middle);
		const top = Math.round(thought - 1.2 * pitch);
		const rows = smooth(
			rowsAlong(ink, from, to, top, Math.round(thought + 1.2 * pitch), slope),
			pitch * LETTERS,
		);
		const full = Math.max(1, ...rows);
		return { from, to, middle, thought, top, full, rows, row: thought };
	});
	for (let round = 0; round < ROUNDS; round++)
		yield* each(found, (line, i) => {
			const rivals = found.flatMap((other, k) => {
				const shared = Math.min(line.to, other.to) - Math.max(line.from, other.from);
				if (k === i || shared < STACKED * Math.min(line.to - line.from, other.to - other.from))
					return [];
				// Both rows as they cross the middle of this line.
				const shift = slope * (line.middle - other.middle);
				const apart = line.thought - other.thought - shift;
				// Words written between two lines are closer to them than lines are to each other.
				const least = Math.min(LEAST_APART * pitch, Math.max(0.25 * pitch, 0.8 * Math.abs(apart)));
				return Math.abs(apart) > 3 * pitch
					? []
					: [{ row: other.row + shift, sign: Math.sign(apart) || Math.sign(i - k), least }];
			});
			let best = -Infinity;
			line.rows.forEach((value, at) => {
				const y = line.top + at;
				const off = (y - line.thought) / (0.5 * pitch);
				let worth = value / line.full - 0.5 * off * off;
				for (const { row, sign, least } of rivals)
					worth -= 2 * Math.max(0, 1 - (sign * (y - row)) / least);
				if (worth > best) [best, line.row] = [worth, y];
			});
		});
	return yield* each(found, ({ from, to, middle, row }) =>
		settle(ink, { from, to, mid: row - slope * (middle - from), slope }, pitch, 0.18),
	);
}

/** The row a line of a slope through most of the points has at a column. */
const rowAt = (points: readonly (readonly [number, number])[], slope: number, x: number) =>
	median(points.map(([px, py]) => py - slope * (px - x)));

/**
 * How dark ink must be to count, in shares of the darkness of these lines' strokes: under the first it is a stain or
 * shines through the paper, from the second it counts in full.
 */
const [PALE, FULL] = [0.2, 0.5];

/** What a pixel counts for by how much darker than the paper it is: 1 for the dark strokes of these lines. */
export function inkWeights(ink: Ink, strips: readonly Strip[], pitch: number): Float32Array {
	const counts = new Uint32Array(256);
	const core = Math.round(pitch * LETTERS * 0.5);
	let all = 0;
	for (const { from, to, mid, slope } of strips)
		for (let x = from; x < to; x += 2) {
			const middle = Math.round(mid + slope * (x - from));
			for (let y = Math.max(0, middle - core); y <= Math.min(ink.height - 1, middle + core); y++) {
				const by = ink.mask[y * ink.width + x]!;
				if (by > 0) [counts[by], all] = [counts[by]! + 1, all + 1];
			}
		}
	let dark = 255;
	for (let more = 0; dark > 1 && more + counts[dark]! < all * 0.2; dark--) more += counts[dark]!;
	return Float32Array.from(counts, (_, by) => clamp((by / dark - PALE) / (FULL - PALE), 0, 1));
}

/** How far the hand leans: columns to the right a row up, the lean that leaves the clearest white between letters. */
export function* leanOf(
	ink: Ink,
	strips: readonly Strip[],
	pitch: number,
	weights: Float32Array,
): Steps<number> {
	const some = strips.toSorted((a, b) => b.to - b.from - (a.to - a.from)).slice(0, 10);
	let best = 0;
	let most = -1;
	for (let lean = -0.3; lean <= 1.21; lean += 0.1) {
		yield;
		let value = 0;
		for (const strip of some) {
			const { ink: columns } = columnsOf(ink, strip, pitch, lean, weights);
			for (const v of columns) value += v * v;
		}
		value *= 1 - 0.05 * Math.abs(lean);
		if (value > most) [most, best] = [value, lean];
	}
	return best;
}

/** The ink in each column of a strip, the hand set upright. */
export function columnsOf(
	ink: Ink,
	strip: Strip,
	pitch: number,
	lean: number,
	weights: Float32Array,
): Columns {
	const width = strip.to - strip.from;
	const sums = new Float32Array(width);
	const first = new Int16Array(width).fill(1000);
	const last = new Int16Array(width).fill(-1000);
	const [above, below, core] = [Math.round(pitch * ABOVE), Math.round(pitch * BELOW), pitch * 0.32];
	for (let x = 0; x < width; x++) {
		const mid = Math.round(strip.mid + strip.slope * x);
		for (let dy = -above; dy <= below; dy++) {
			const y = mid + dy;
			const at = strip.from + x - Math.round(lean * dy);
			if (y < 0 || y >= ink.height || at < 0 || at >= ink.width) continue;
			const weight = weights[ink.mask[y * ink.width + at]!]!;
			if (weight === 0) continue;
			const inner = Math.abs(dy) <= core;
			sums[x]! += inner ? weight : 0.35 * weight;
			if (inner || Math.abs(dy) < pitch * 0.42) {
				first[x] = Math.min(first[x]!, dy);
				last[x] = Math.max(last[x]!, dy);
			}
		}
	}
	return { ink: sums, level: levelRuns(first, last, pitch) };
}

/** Where a thin stroke runs on level for longer than any letter's does. */
function levelRuns(first: Int16Array, last: Int16Array, pitch: number): Uint8Array {
	const level = new Uint8Array(first.length);
	const thin = Math.max(3, pitch * 0.13);
	let from = 0;
	const close = (to: number) => {
		if (to - from >= pitch * 0.75) level.fill(1, from, to);
	};
	for (let x = 0; x <= first.length; x++) {
		const on = x < first.length && last[x]! >= first[x]! && last[x]! - first[x]! <= thin;
		if (!on) {
			close(x);
			from = x + 1;
		}
	}
	return level;
}
