/**
 * The rows of writing in a block, found on its ink. A model that reads print often writes a whole paragraph as one line
 * of text, and where it looked does not say on which row a word stands.
 */
import type { Rect } from '@ra-atr/document';
import type { Ink } from './ink.ts';
import type { Steps } from './steps.ts';
import { energy, LETTERS, median, rowsAlong, smooth, type Strip } from './strip.ts';

/** A letter's width, in rows from one row of writing to the next. */
export const LETTER = 0.42;

/** About how far apart the rows of a block stand that so many letters fill. */
export const pitchOfBlock = ({ w, h }: Rect, letters: number): number =>
	Math.sqrt((w * h) / (LETTER * Math.max(1, letters)));

/** The same for a block that is a row alone: it is as high as the letters, or higher, and as wide as they are. */
export const pitchOfRow = ({ w, h }: Rect, letters: number): number =>
	Math.min(2 * h, w / (LETTER * Math.max(1, letters)));

/** The slope at which the rows of a page's largest blocks stand out most. */
export function* slopeOfRows(ink: Ink, blocks: readonly Rect[]): Steps<number> {
	const largest = blocks.toSorted((a, b) => b.w * b.h - a.w * a.h).slice(0, 8);
	let [best, most] = [0, -1];
	for (let step = -16; step <= 16; step++) {
		yield;
		const slope = step * 0.0025;
		let value = 0;
		for (const { x, y, w, h } of largest) {
			const [from, to] = [Math.round(x), Math.round(x + w)];
			const [top, bottom] = [Math.round(y), Math.round(y + h)];
			value += energy(rowsAlong(ink, from, to, top, bottom, slope));
		}
		value *= 1 - Math.abs(slope);
		if (value > most) [best, most] = [slope, value];
	}
	return best;
}

export interface Rows {
	/** Each from its first ink to its last, from the top. */
	readonly strips: readonly Strip[];
	/** From one to the next. */
	readonly apart: number;
	/** Whether there is white between them, as in print. One row alone says nothing of it. */
	readonly clear: boolean;
}

/** A row begins at least so far inside its block, in pitches: at the edge stand the feet of the letters above it. */
const EDGE = 0.15;
/** The least from one row to the next, as a share of what it mostly is, and the least ink of a row beside the others'. */
const LEAST_APART = 0.6;
const LEAST_INK = 0.04;
/** The ink left between two rows of print, as a share of theirs. A hand's letters reach over it. */
const CLEAR = 0.04;

/** The rows of a block, all in pixels of the ink; `pitch` is about how far apart they are, and `slope` the page's. */
export function rowsIn(ink: Ink, { x, y, w, h }: Rect, pitch: number, slope: number): Rows {
	const from = Math.max(0, Math.round(x - 0.2 * pitch));
	const to = Math.min(ink.width, Math.round(x + w + 0.2 * pitch));
	const top = Math.round(y - 0.3 * pitch);
	const bottom = Math.round(y + h + 0.3 * pitch);
	if (to - from < 2 || bottom - top < 2) return { strips: [], apart: pitch, clear: false };

	const profile = rowsAlong(ink, from, to, top, bottom, slope);
	const apart = stepOf(smooth(profile, 0.2 * pitch), pitch);
	const middles = peaksOf(
		smooth(profile, LETTERS * apart),
		Math.ceil(y + EDGE * pitch) - top,
		Math.floor(y + h - EDGE * pitch) - top,
		LEAST_APART * apart,
	);
	const strips = middles.flatMap((middle) => {
		const mid = top + middle - (slope * (to - from)) / 2;
		return cutToInk(ink, { from, to, mid, slope }, apart) ?? [];
	});
	return { strips, apart, clear: whiteBetween(smooth(profile, 0.12 * pitch), middles, pitch) };
}

/** How far apart rows are: the step at which their profile looks most like itself, not far from what is thought. */
function stepOf(profile: Float32Array, thought: number): number {
	const mean = profile.reduce((sum, v) => sum + v, 0) / profile.length;
	let [best, most] = [thought, -Infinity];
	const longest = Math.min(0.7 * profile.length, 1.6 * thought);
	for (let step = Math.max(3, Math.round(0.6 * thought)); step <= longest; step++) {
		let [both, one, other] = [0, 0, 0];
		for (let i = step; i < profile.length; i++) {
			const [a, b] = [profile[i - step]! - mean, profile[i]! - mean];
			both += a * b;
			one += a * a;
			other += b * b;
		}
		const alike = both / Math.sqrt(one * other + 1e-9);
		const value = alike - 0.25 * Math.abs(Math.log2(step / thought));
		if (value > most) [best, most] = [step, value];
	}
	return best;
}

/** The highest places of a profile within [first, last], none of them as near to a higher one as `apart`. */
function peaksOf(profile: Float32Array, first: number, last: number, apart: number): number[] {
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

/** Whether next to no ink is left between most rows. */
function whiteBetween(profile: Float32Array, middles: readonly number[], pitch: number): boolean {
	const reach = Math.round(0.3 * pitch);
	const highest = (i: number) =>
		Math.max(1, ...profile.subarray(Math.max(0, i - reach), i + reach));
	const left = middles
		.slice(1)
		.map(
			(next, i) =>
				Math.min(...profile.subarray(middles[i], next)) /
				Math.min(highest(middles[i]!), highest(next)),
		);
	return left.length > 0 && median(left) <= CLEAR;
}

/** The strip from its first column to its last with as much ink as a letter has; null for one without. */
function cutToInk(ink: Ink, strip: Strip, pitch: number): Strip | null {
	const { from, to, mid, slope } = strip;
	const reach = Math.round(0.35 * pitch);
	const least = Math.max(1, 0.06 * pitch);
	const hasLetter = (x: number) => {
		const middle = Math.round(mid + slope * (x - from));
		let dark = 0;
		for (
			let y = Math.max(0, middle - reach);
			y <= Math.min(ink.height - 1, middle + reach) && dark < least;
			y++
		)
			if (ink.mask[y * ink.width + x]! > 40) dark++;
		return dark >= least;
	};
	let [first, last] = [from, to - 1];
	while (first < to && !hasLetter(first)) first++;
	if (first === to) return null;
	while (!hasLetter(last)) last--;
	return { from: first, to: last + 1, mid: mid + slope * (first - from), slope };
}
