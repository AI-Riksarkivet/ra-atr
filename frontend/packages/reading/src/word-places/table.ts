/**
 * The rows of writing in a table. A cell may run over several rows, so that a line of the table's text is no row on the
 * ink: each column is laid out as a block of its own, in which every cell is a line.
 */
import type { Rect } from '@ra-atr/document';
import { lettersOf } from './align.ts';
import { divide, type Part, type Word } from './divide.ts';
import type { Ink } from './ink.ts';
import { LETTER, rowsIn } from './rows.ts';
import type { Steps } from './steps.ts';
import { median, smooth, type Strip } from './strip.ts';

/** A word of a table, in the order of the text. */
export interface CellWord {
	readonly text: string;
	/** About where it is, in pixels of the page; null where nothing says. */
	readonly near: Rect | null;
	/** Its cell: which line of the table's text, and which column. */
	readonly line: number;
	readonly column: number;
}

/** A row of writing in one column, in pixels of the page, and what stands on it: parts of the words, by their index. */
export interface TableRow {
	readonly strip: Strip;
	readonly parts: readonly Part[];
	/** How far apart rows of writing in its size are, where nothing keeps them apart. */
	readonly size: number;
}

/** What the ink says of a table. */
export interface TableOnInk {
	/** None where the text does not fit the ink. */
	readonly rows: readonly TableRow[];
	/** Whether there is white between the rows, as in print. */
	readonly clear: boolean;
}

/** How much closer than thought the rows may be: those of a table are often far apart. */
const CLOSER = [1, 1.4, 2, 2.8];
/** The most that a word may cost, all in all, in a table that was laid out right. */
const DEAREST = 3;
/** The share of the words that stand in columns with white between their rows, in a table that has it. */
const MOSTLY_CLEAR = 0.7;

/**
 * The rows of a table, all in pixels of the page. `pitch` is the most that they are thought to be apart, and `slope`
 * the page's.
 */
export function* rowsOfTable(
	rect: Rect,
	words: readonly CellWord[],
	pitch: number,
	inkAt: (pitch: number) => Ink,
	slope: number,
): Steps<TableOnInk> {
	let best: ReturnType<typeof layOut> = null;
	for (const closer of CLOSER) {
		const apart = pitch / closer;
		yield;
		const ink = inkAt(apart);
		yield;
		const tried = layOut(rect, words, apart, ink, slope);
		if (tried && tried.cost < (best?.cost ?? Infinity)) best = tried;
	}
	if (!best) return { rows: [], clear: false };
	const { rows, cost, inClear } = best;
	return {
		rows: cost < DEAREST * words.length ? rows : [],
		clear: inClear >= MOSTLY_CLEAR * words.length,
	};
}

function layOut(
	rect: Rect,
	words: readonly CellWord[],
	pitch: number,
	ink: Ink,
	slope: number,
): { rows: TableRow[]; cost: number; inClear: number } | null {
	const { scale } = ink;
	const onInk = ({ x, y, w, h }: Rect) => {
		return { x: x * scale, y: y * scale, w: w * scale, h: h * scale };
	};
	const byColumn = new Map<number, (CellWord & { index: number })[]>();
	words.forEach((word, index) => {
		const placed = { ...word, near: word.near && onInk(word.near), index };
		byColumn.set(word.column, [...(byColumn.get(word.column) ?? []), placed]);
	});
	const inOrder = [...byColumn].sort(([a], [b]) => a - b).map(([, of]) => of);
	const { x, y, w, h } = onInk(rect);
	const borders = bordersOf(ink, { x, y, w, h }, inOrder, pitch * scale);
	if (!borders) return null;
	const columns = inOrder.map((of, i) => {
		// Rows are looked for a little beyond a block's edge: here the next column's words begin.
		const w = borders[i + 1]! - borders[i]! - 0.2 * pitch * scale;
		return { of, ...rowsIn(ink, { x: borders[i]!, y, w, h }, pitch * scale, slope) };
	});
	// One hand or type all over the table: a column with few words says too little of it.
	const letter = median(
		columns.flatMap(({ of, strips }) => {
			const wide = strips.reduce((sum, { from, to }) => sum + to - from, 0);
			// No space is seen at a row's end.
			const letters = of.reduce((sum, { text }) => sum + lettersOf(text) + 1, -strips.length);
			return wide > 0 && letters > 0 ? [wide / letters] : [];
		}),
	);
	// As much as its letters ask for, or less: a typewriter's are wide, and its rows close.
	const size = Math.min(letter / LETTER, median(columns.map(({ apart }) => apart))) / scale;
	const rows: TableRow[] = [];
	let [cost, inClear] = [0, 0];
	for (const { of, strips, apart, clear } of columns) {
		if (clear) inClear += of.length;
		const lines = of.map(({ text, near, line }, i): Word => {
			return { text, near, begins: i === 0 || of[i - 1]!.line !== line };
		});
		const divided = divide(lines, strips, apart, letter);
		cost += divided?.cost ?? Infinity;
		divided?.rows.forEach((parts, r) => {
			const { from, to, mid, slope } = strips[r]!;
			if (parts.length > 0)
				rows.push({
					strip: { from: from / scale, to: to / scale, mid: mid / scale, slope },
					parts: parts.map((part) => ({ ...part, word: of[part.word]!.index })),
					size,
				});
		});
	}
	return { rows, cost, inClear };
}

/** What ink in its way costs a border, where there is as much of it as on the mean: a share of a column's words. */
const COST_OF_INK = 0.25;

/**
 * Where columns begin and end, one more than there are of them, from the words of each; null where the ink has too few
 * gaps. Between two of them the border is in the gap that the smallest share of their words was looked at on its wrong
 * side of, and that has the least ink. All are chosen together: two narrow columns can share a cell of the model's grid.
 */
function bordersOf(
	ink: Ink,
	{ x, y, w, h }: Rect,
	columns: readonly (readonly CellWord[])[],
	pitch: number,
): number[] | null {
	const [left, right] = [Math.max(0, Math.round(x)), Math.min(ink.width, Math.round(x + w))];
	const [top, bottom] = [Math.max(0, Math.round(y)), Math.min(ink.height, Math.round(y + h))];
	const down = new Float32Array(Math.max(1, right - left));
	for (let row = top; row < bottom; row++)
		for (let i = 0; i < down.length; i++) down[i]! += ink.mask[row * ink.width + left + i]!;
	const profile = smooth(down, 0.15 * pitch);
	const mean = profile.reduce((sum, v) => sum + v, 0) / profile.length || 1;
	/** Of a column's words, the share that begins before a place. */
	const begun = (words: readonly CellWord[], at: number) => {
		const near = words.flatMap((word) => word.near ?? []);
		// A word begins anywhere in the cell that was looked at, which is twice as wide as it is high.
		const before = near.map(({ x, h }) => Math.min(1, Math.max(0, (left + at - x) / (2 * h))));
		return before.reduce((sum, v) => sum + v, 0) / Math.max(1, near.length);
	};

	interface Way {
		readonly cost: number;
		readonly borders: readonly number[];
	}
	const gaps = gapsIn(profile);
	/** The cheapest way to the border before the next column, for each gap that it may be in. */
	let ways: (Way | null)[] = [];
	let cheapest: Way | null = { cost: 0, borders: [] };
	for (let k = 1; k < columns.length; k++) {
		const [before, sofar] = [ways, cheapest];
		cheapest = null;
		let way = k === 1 ? sofar : null;
		ways = gaps.map((at, i) => {
			const wrong = 1 - begun(columns[k - 1]!, at) + begun(columns[k]!, at);
			const cost = wrong + COST_OF_INK * Math.min(2, profile[at]! / mean);
			const next = way && { cost: way.cost + cost, borders: [...way.borders, left + at] };
			const other = before[i];
			if (other && (!way || other.cost < way.cost)) way = other;
			if (next && (!cheapest || next.cost < cheapest.cost)) cheapest = next;
			return next;
		});
	}
	return cheapest && [left, ...cheapest.borders, left + down.length];
}

/** The middle of each place between two others that have more ink. */
function gapsIn(profile: Float32Array): number[] {
	const gaps: number[] = [];
	let from = -1;
	for (let i = 1; i < profile.length; i++) {
		if (profile[i]! < profile[i - 1]!) from = i;
		if (profile[i]! > profile[i - 1]! && from >= 0) {
			gaps.push((from + i - 1) >> 1);
			from = -1;
		}
	}
	return gaps;
}
