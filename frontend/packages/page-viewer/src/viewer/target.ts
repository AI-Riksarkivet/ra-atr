/** From the text beside a page back to the page: every element of it says what it stands for. */
import type { PageTarget } from './page-marks.ts';

const near = (element: EventTarget | null, name: string): DOMStringMap | undefined =>
	(element as Element | null)?.closest<HTMLElement>(`[data-${name}]`)?.dataset;

/**
 * What of the page an element of the text stands for: the row that it is in has the block in `data-block` and, unless it
 * is the block's own, the line in `data-line`; within it `data-cell` and `data-word` say the rest. Null for one in no row.
 */
export function targetOf(element: EventTarget | null): PageTarget | null {
	const row = near(element, 'block');
	if (!row) return null;
	const line = row.line === undefined ? null : Number(row.line);
	const word = near(element, 'word')?.word;
	const cell = near(element, 'cell')?.cell;
	return {
		group: row.block!,
		line,
		cell: line === null || cell === undefined ? null : { line, cell: Number(cell) },
		word: line === null || word === undefined ? null : { line, word: Number(word) },
	};
}
