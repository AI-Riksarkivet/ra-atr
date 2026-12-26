/**
 * The rows that the words of a table's cell stand on, by where a model looked for them: a cell may run over several
 * rows. In handwriting the ink does not tell them apart, but there a model mostly looks at the right one.
 */
import type { Rect } from '@ra-atr/document';
import { median } from './strip.ts';

/** What speaks against words standing on one row, beside how far each of them is from it in half pitches. */
const COSTS = {
	/** That there is one more row. */
	row: 1,
	/** Each step back to the left within one. */
	back: 3,
};

interface Looked {
	/** About where it is; null where nothing says. */
	readonly near: Rect | null;
}

/** The words of a cell divided into rows, in their order; `pitch` is about how far apart these are. */
export function rowsByLooks<Word extends Looked>(cell: readonly Word[], pitch: number): Word[][] {
	const known = cell.flatMap(({ near }, word) => (near ? [{ ...near, word }] : []));
	/** The least that so many of the first words cost, and how many of them are before the last row then. */
	const least = [0];
	const before = [0];
	for (let end = 1; end <= known.length; end++) {
		[least[end], before[end]] = [Infinity, 0];
		const heights: number[] = [];
		let back = 0;
		for (let from = end - 1; from >= 0; from--) {
			const { x, y, h } = known[from]!;
			// By more than half a cell of the model's grid, which is twice as wide as high.
			if (from < end - 1 && known[from + 1]!.x < x - h) back += COSTS.back;
			heights.push(y);
			const middle = median(heights);
			const off = heights.reduce((sum, y) => sum + Math.abs(y - middle) / (pitch / 2), 0);
			const cost = least[from]! + COSTS.row + back + off;
			if (cost < least[end]!) [least[end], before[end]] = [cost, from];
			// Dearer than a shorter one and a row more: with yet more words it is never the cheapest.
			else if (cost > least[end]! + COSTS.row) break;
		}
	}
	const rows: Word[][] = [];
	// Words that nothing is known of stay with the one before them, and the first ones with the one after.
	let end = cell.length;
	for (let i = known.length; before[i]! > 0; i = before[i]!) {
		const { word } = known[before[i]!]!;
		rows.unshift(cell.slice(word, end));
		end = word;
	}
	return [cell.slice(0, end), ...rows];
}
