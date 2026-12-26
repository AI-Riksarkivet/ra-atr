/** The page reader's text as it stands on the page: line by line, without the marks that the model writes into it. */
import { gone, type Placed, standing, unmarked, withLineEnds } from './marks.ts';
import { type Part, tablesIn } from './tables.ts';

const HEADING = /^[^\S\n]*#{1,6}[^\S\n]+/gm;

/** A chart, as the reader for print writes it: the names on it, each behind what it is, and its values as a table. */
const CHART = /<chart\b[^<>]*>?[\s\S]*?(?:<\/chart\s*>|$)/gi;
const CHART_MARKS =
	/<\/?chart\b[^<>]*>?|^(?:bind:.*|(?:title|subtitle|axis\[\w*\]|legend\[\w*\]):(?:[^\S\n]*items=)?)/gim;

/** The beginning of a mark, at the end of a text that is still being written; `\\\\` is a whole one, a row's end. */
const BEGUN =
	/(?:(?=\\[a-z{]*$)(?<=(?<!\\)(?:\\\\)*)\\[a-z]*(?:\{[a-z]*)?|<\/?[a-z]*|~~?)$|\*\*?(?=_?\p{L}?$)|(?<![\p{L}\p{N}_])_(?=(?:\p{L}[^_\n]*)?$)/giu;

/** A row with cells, where nothing begins a table, nor a formula: some readers write only the rows. */
const isRows = (text: string): boolean =>
	/^[^&\n]*&.*\\\\/m.test(text) && !text.includes('\\begin{');

/**
 * A block's lines, a table's rows with a tab between their cells. `at` says where each character stands in `text`, -1
 * for such a tab. `cls`: the block's class, or null while nobody knows it. `isOpen`: the model still writes it.
 */
export function textLines(text: string, cls: string | null, isOpen = cls === null): Placed[] {
	const written = isOpen ? text.replace(BEGUN, gone) : text;
	const { bare, pieces } = tablesIn(
		written.replace(CHART, (chart) => chart.replace(CHART_MARKS, gone)),
		cls === null ? isRows(written) : cls.toLowerCase() === 'table',
	);
	const cell = (part: Part | null): Placed => {
		if (!part) return { text: '', at: [] };
		const inside = withLineEnds(bare.slice(...part), ' ').replaceAll('\n', ' ');
		return standing(unmarked(inside), part[0]);
	};
	const lines = pieces.flatMap((piece): Placed[] => {
		if ('row' in piece) {
			const cells = piece.row.map(cell);
			return [
				{
					text: cells.map(({ text }) => text).join('\t'),
					at: cells.flatMap(({ at }, i) => (i === 0 ? at : [-1, ...at])),
				},
			];
		}
		let [from] = piece.lines;
		return unmarked(withLineEnds(bare.slice(...piece.lines), '\n').replace(HEADING, gone))
			.split('\n')
			.map((line) => {
				const placed = standing(line, from);
				from += line.length + 1;
				return placed;
			});
	});
	return lines.filter((line) => line.text.trim() !== '');
}

/** The class of a block that the model has not closed, and so has not named: rows with cells are a table's. */
export const classOfOpen = (lines: readonly string[]): 'Table' | 'Text' =>
	lines.some((line) => line.includes('\t')) ? 'Table' : 'Text';
