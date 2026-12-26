/** How far two texts are from each other: the fewest letters to put in, take out or exchange to make the one the other. */
import type { Range } from '../search.ts';

/** Of each text the rows of the table are the bits of numbers, so many in one. */
const BITS = 32;

/**
 * How far two lists of numbers are from each other: the letters of two texts, or their words with a number for each. The
 * table that this is worked out in has a row for each number of the one list and a column for each of the other; here 32
 * rows are done at once, as the bits of one number (Myers 1999, Hyyrö 2003), and a page of a newspaper is no wait.
 */
export function distance(a: ArrayLike<number>, b: ArrayLike<number>): number {
	if (a.length === 0 || b.length === 0) return a.length + b.length;
	const blocks = Math.ceil(a.length / BITS);
	const none = new Int32Array(blocks);
	/** By number: the rows that have it. */
	const rows = new Map<number, Int32Array>();
	for (let i = 0; i < a.length; i++) {
		let its = rows.get(a[i]!);
		if (!its) rows.set(a[i]!, (its = new Int32Array(blocks)));
		its[Math.floor(i / BITS)]! |= 1 << (i % BITS);
	}
	/** The rows where the table goes up by one from the row before, in this column; and those where it goes down. */
	const up = new Int32Array(blocks).fill(-1);
	const down = new Int32Array(blocks);
	const last = 1 << ((a.length - 1) % BITS);
	let apart = a.length;
	for (let j = 0; j < b.length; j++) {
		const its = rows.get(b[j]!) ?? none;
		// Whether the table goes up, or down, from the column before to this one, in the last row of the block above.
		let more = 1;
		let less = 0;
		let rises = 0;
		let falls = 0;
		for (let k = 0; k < blocks; k++) {
			const goesUp = up[k]!;
			const goesDown = down[k]!;
			const vertical = its[k]! | goesDown;
			const same = its[k]! | less;
			const horizontal = (((same & goesUp) + goesUp) ^ goesUp) | same;
			rises = goesDown | ~(horizontal | goesUp);
			falls = goesUp & horizontal;
			const nextRises = (rises << 1) | more;
			const nextFalls = (falls << 1) | less;
			more = rises >>> 31;
			less = falls >>> 31;
			up[k] = nextFalls | ~(vertical | nextRises);
			down[k] = nextRises & vertical;
		}
		if (rises & last) apart++;
		else if (falls & last) apart--;
	}
	return apart;
}

function codesOf(text: string): Uint16Array {
	const codes = new Uint16Array(text.length);
	for (let i = 0; i < text.length; i++) codes[i] = text.charCodeAt(i);
	return codes;
}

/** The same for two texts. */
export const textDistance = (a: string, b: string): number => distance(codesOf(a), codesOf(b));

/** Longer than any word but for a row of dots. */
const row = new Uint16Array(64);

/** The same for two words: there are many of them, and hardly a letter in each. */
export function wordDistance(a: string, b: string): number {
	if (a === b) return 0;
	const { length } = b;
	if (length >= row.length) return textDistance(a, b);
	for (let j = 0; j <= length; j++) row[j] = j;
	for (let i = 0; i < a.length; i++) {
		const letter = a.charCodeAt(i);
		let before = row[0]!;
		let now = i + 1;
		row[0] = now;
		for (let j = 1; j <= length; j++) {
			const exchanged = letter === b.charCodeAt(j - 1) ? before : before + 1;
			before = row[j]!;
			now = Math.min(exchanged, before + 1, now + 1);
			row[j] = now;
		}
	}
	return row[length]!;
}

/** The letters that each of two words has otherwise than the other. Of words with little in common, all. */
export function lettersApart(a: string, b: string): [ofA: Range[], ofB: Range[]] {
	const all = ({ length }: string): Range[] => (length > 0 ? [[0, length]] : []);
	if (wordDistance(a, b) * 2 > Math.max(a.length, b.length)) return [all(a), all(b)];
	const table = [Array.from({ length: b.length + 1 }, (_, j) => j)];
	for (let i = 1; i <= a.length; i++) {
		const [before, now] = [table[i - 1]!, [i]];
		for (let j = 1; j <= b.length; j++)
			now.push(
				Math.min(before[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1), before[j]! + 1, now[j - 1]! + 1),
			);
		table.push(now);
	}
	const [inA, inB]: Range[][] = [[], []];
	for (let [i, j] = [a.length, b.length]; i > 0 || j > 0;) {
		const now = table[i]![j]!;
		const both = i > 0 && j > 0;
		if (both && a[i - 1] === b[j - 1] && table[i - 1]![j - 1] === now) [i, j] = [i - 1, j - 1];
		else {
			const isExchanged = both && table[i - 1]![j - 1] === now - 1;
			const isLeftOut = isExchanged || (i > 0 && table[i - 1]![j] === now - 1);
			if (isLeftOut) mark(inA!, --i);
			if (isExchanged || !isLeftOut) mark(inB!, --j);
		}
	}
	return [inA!.reverse(), inB!.reverse()];
}

/** One letter more, before those that are marked already. */
function mark(marked: Range[], at: number): void {
	const next = marked.at(-1);
	if (next?.[0] === at + 1) marked[marked.length - 1] = [at, next[1]];
	else marked.push([at, at + 1]);
}
