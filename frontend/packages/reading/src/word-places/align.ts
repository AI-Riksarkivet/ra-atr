/**
 * The words of one line laid on its ink. The text says how many words there are and about how wide each is, the ink
 * where the white between them is; the cheapest way to cut the ink into that many words is taken.
 */

/** The line's ink a column, along the line: what stands in it, and where a stroke only runs on. */
export interface Columns {
	/** Ink pixels in each column. */
	readonly ink: Float32Array;
	/** 1 where the column holds nothing but a thin level stroke: a leader or a ruled line, no letter. */
	readonly level: Uint8Array;
}

export type Range = readonly [from: number, to: number];

export interface Asked {
	readonly text: string;
	/** Where the word is thought to begin and end, in columns, give or take `within`; null where nothing says. */
	readonly near: { readonly range: Range; readonly within: number } | null;
}

/**
 * What each part of a cutting costs. Tuned on half of 31 pages of three hands with known word boxes; on the other half
 * a word's middle fell in the word as often.
 */
const COSTS = {
	/** A word e times wider or narrower than its letters. */
	width: 3.3,
	/** A white gap left inside a word, as wide as the one between words. */
	inside: 0.065,
	/** Two words cut where there is no white. */
	touching: 1.35,
	/** Ink left out, a letter's width of it. */
	left: 1.7,
	/** The same before the first word and after the last, where a line is thought to run: a neighbouring page, a stain. */
	ends: 0.3,
	/** A word with hardly any ink: its letters are somewhere else, and this is a ruled line or shines through the paper. */
	faint: 2,
	/** Letters under a dash, a letter's width of them. */
	dash: 3,
	/** An end of a word as far from where it is thought to be as that is sure within. */
	away: 0.17,
	/** The least of a word's cost that does not grow with its length. */
	short: 0.7,
};

/** How much a dash's width counts. */
const LOOSE = 0.15;

const NARROW = /[iljtfrI1.,:;'’`´!()|\-–—=/]/u;
const WIDE = /[mwMWÅÄÖæÆ@%&]/u;
const DASH = /^[-–—_=.·:~]+$/u;

/** What a page shows of a formula that is written as LaTeX: a sign for each of its names, and none of its marks. */
const shown = (text: string) =>
	/\\[a-zA-Z()[\]]|[_^]\{/.test(text)
		? text
				.replace(FORMATS, '')
				.replace(/\\[a-zA-Z]+/g, 'x')
				.replace(/\\[()[\]]|[{}_^\\$]/g, '')
		: text;
/** Names in a formula that say how something is written, and are no signs themselves. */
const FORMATS =
	/\\(text|mathrm|mathbf|mathit|bar|hat|tilde|overline|frac|left|right|mathcal|bm|boldsymbol|operatorname)\b/g;

/** A word's width in letters. */
export function lettersOf(text: string): number {
	let sum = 0;
	for (const c of shown(text))
		sum += NARROW.test(c) ? 0.55 : WIDE.test(c) ? 1.5 : /\p{Lu}/u.test(c) ? 1.35 : 1;
	return Math.max(0.6, sum);
}

/** The letters' strokes before each column, in full columns: what is higher than a level stroke. */
export const strokesOf = ({ ink }: Columns, full: number): Float32Array =>
	sumsOf(ink.map((v) => Math.max(0, Math.min(1, v / full) - 0.3)));

/** The sum of all before each value, and of all. */
function sumsOf(values: Float32Array): Float32Array {
	const sums = new Float32Array(values.length + 1);
	for (let i = 0; i < values.length; i++) sums[i + 1] = sums[i]! + values[i]!;
	return sums;
}

/** A place the ink can be cut at: ink ends before `end`, and begins again at `start`. */
interface Cut {
	readonly end: number;
	readonly start: number;
	/** Ink across the cut, as a share of a full column; 0 in white. */
	readonly ink: number;
}

/** Every white gap, and in long stretches of ink every place where there is little of it. */
function cutsOf({ ink, level }: Columns, letter: number, full: number): Cut[] {
	const solid = (x: number) => ink[x]! > full * 0.06 && !level[x];
	const cuts: Cut[] = [];
	let from = -1;
	let last = -1;
	for (let x = 0; x < ink.length; x++) {
		if (!solid(x)) continue;
		if (from < 0) cuts.push({ end: x, start: x, ink: 0 });
		else if (x - last > 2) {
			thinPlaces(ink, from, last + 1, letter, full, cuts);
			cuts.push({ end: last + 1, start: x, ink: 0 });
			from = x;
		}
		if (from < 0) from = x;
		last = x;
	}
	if (from < 0) return [];
	thinPlaces(ink, from, last + 1, letter, full, cuts);
	cuts.push({ end: last + 1, start: last + 1, ink: 0 });
	return cuts;
}

/** The lowest places of a stretch of ink, about a letter apart. */
function thinPlaces(
	ink: Float32Array,
	from: number,
	to: number,
	letter: number,
	full: number,
	out: Cut[],
): void {
	const reach = Math.max(2, Math.round(letter * 0.6));
	if (to - from < letter * 2.5) return;
	for (let x = from + reach; x < to - reach; x++) {
		let lowest = true;
		for (let i = x - reach; i <= x + reach && lowest; i++)
			lowest = ink[i]! > ink[x]! || (ink[i] === ink[x] && i >= x);
		if (lowest) out.push({ end: x, start: x, ink: Math.min(1, ink[x]! / full) });
	}
}

/** What one hand's lines have in common, in columns. */
export interface Hand {
	/** A letter's width, and its strokes; the white between two words; the ink of a column a small letter high. */
	readonly letter: number;
	readonly ink: number;
	readonly space: number;
	readonly full: number;
}

/** The share of its letters' strokes a word has at least; under it, it is thought to stand elsewhere. */
const INK = 0.2;

/** A word away from where it is thought to be; past twice what that is sure within, the thought is not trusted. */
function wrongPlace(near: Asked['near'], from: number, to: number): number {
	if (near === null) return 0;
	const off = (by: number) => Math.min(4, (by / near.within) ** 2);
	return COSTS.away * (off(from - near.range[0]) + off(to - near.range[1]));
}

/**
 * The columns each word stands in; null for all where the line has no ink to cut. `isThought`: the line is only thought
 * to run there, so that ink before its first word and after its last may be another's.
 */
export function alignWords(
	columns: Columns,
	words: readonly Asked[],
	hand: Hand,
	isThought: boolean,
): (Range | null)[] {
	const { letter, space, full } = hand;
	const cuts = cutsOf(columns, letter, full);
	const n = words.length;
	const m = cuts.length;
	if (n === 0 || m < 2) return words.map(() => null);
	const { ink, level } = columns;
	// Ink before each column, a column counting in full from a third of a letter's height, for what is left out.
	const before = sumsOf(ink.map((v, x) => (level[x] ? 0.12 : Math.min(1, v / (full * 0.3)))));
	const leftOut = (a: Cut, b: Cut, cost = COSTS.left) =>
		((before[Math.max(a.start, b.end)]! - before[a.start]!) / letter) * cost;
	const ends = isThought ? COSTS.ends : COSTS.left;
	const after = (i: number) => (i === n - 1 ? ends : COSTS.left);
	const widths = words.map(({ text }) => lettersOf(text) * letter);
	// A dash is as long as its writer liked.
	const weights = words.map(({ text }, i) =>
		DASH.test(text) ? LOOSE : COSTS.short + Math.min(1, widths[i]! / (6 * letter)),
	);
	const wrongWidth = (i: number, w: number) =>
		COSTS.width * weights[i]! * Math.log((w + letter) / (widths[i]! + letter)) ** 2;
	const strokes = strokesOf(columns, full);
	const wrongInk = (i: number, from: number, to: number) => {
		const has = strokes[to]! - strokes[from]!;
		if (weights[i] === LOOSE) return (COSTS.dash * has) / letter;
		const share = (has + 0.1) / ((widths[i]! / letter) * hand.ink * INK);
		return share < 1 ? COSTS.faint * Math.log(share) ** 2 : 0;
	};

	const gapInside = (cut: Cut) => {
		const wide = (cut.start - cut.end) / space;
		return wide <= 0.35 ? 0 : COSTS.inside * Math.min(4, (wide - 0.35) ** 1.5 * 1.9);
	};
	/** Word i and the next one with nothing between them but cut k. */
	const touching = (i: number, k: number) => {
		const wide = (cuts[k]!.start - cuts[k]!.end) / space;
		if (wide >= 1 || i === n - 1) return 0;
		return COSTS.touching * ((1 - wide) ** 2 * 0.6 + cuts[k]!.ink * 1.6);
	};
	/** `best[i][k]`: the first i words placed, the next one beginning at cut k or later. */
	let best = new Float64Array(m);
	for (let k = 0; k < m; k++) best[k] = leftOut(cuts[0]!, cuts[k]!, ends);
	const choice: Int32Array[] = [];
	const widest = Math.max(1, ...widths);
	for (let i = 0; i < n; i++) {
		const ended = new Float64Array(m).fill(Infinity);
		const begun = new Int32Array(m).fill(-1);
		for (let a = 0; a < m - 1; a++) {
			if (best[a] === Infinity) continue;
			let inner = 0;
			for (let b = a + 1; b < m; b++) {
				const [from, to] = [cuts[a]!.start, cuts[b]!.end];
				const w = to - from;
				if (w > widest * 4 + 6 * letter) break;
				if (b > a + 1) inner += gapInside(cuts[b - 1]!);
				if (w <= 0) continue;
				const cost =
					best[a]! +
					inner +
					wrongWidth(i, w) +
					wrongInk(i, from, to) +
					wrongPlace(words[i]!.near, from, to);
				if (cost < ended[b]!) [ended[b], begun[b]] = [cost, a];
			}
		}
		const next = new Float64Array(m).fill(Infinity);
		const from = new Int32Array(m).fill(-1);
		for (let k = 0; k < m; k++)
			for (let b = 0; b <= k; b++) {
				if (ended[b] === Infinity) continue;
				const cost =
					ended[b]! + (b === k ? touching(i, k) : 0.05 + leftOut(cuts[b]!, cuts[k]!, after(i)));
				if (cost < next[k]!) [next[k], from[k]] = [cost, b];
			}
		choice.push(from, begun);
		best = next;
	}
	const out: (Range | null)[] = words.map(() => null);
	let k = m - 1;
	if (best[k] === Infinity) return out;
	for (let i = n - 1; i >= 0; i--) {
		const b = choice[2 * i]![k]!;
		const a = choice[2 * i + 1]![b]!;
		out[i] = [cuts[a]!.start, cuts[b]!.end];
		k = a;
	}
	return out;
}
