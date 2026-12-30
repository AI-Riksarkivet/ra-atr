/**
 * What becomes of a line that a person changes: what stands in it, what the model had read there, and what is known of
 * its words. The changes themselves, and the way back from each, are in `edits.svelte.ts`.
 */
import { isSeen, type Rect } from '@ra-atr/document';
import type { BBox, Line } from '#lib/types.ts';
import { areRight, cellsFor, hasText, isRow, rowOf, type Row } from './table-rows.ts';

/** Whether it says something new that a line is right: also of a table's row that a person has corrected a cell of. */
export const canBeRight = (line: Line): boolean =>
	line.complete && !line.checked && (isRow(line.text) || !isSeen(line));

/** What the model had read in the line; undefined where only a person has seen it. */
export const readIn = ({ text, read, edited }: Line): string | undefined =>
	edited ? read : text || undefined;

/** The same of two rows that are one now, each in a line of its own. */
export function readInBoth(above: Line, below: Line): string | undefined {
	const reads = [above, below].map(readIn).filter((read) => read !== undefined);
	return reads.filter(Boolean).join('\n') || reads[0];
}

/** A line that could not be read is done when a person has written it. Its words are to be laid on the ink again. */
export const WRITTEN = {
	complete: true,
	failed: undefined,
	stale: true,
} as const satisfies Partial<Line>;

/** What the model had read where a person has another text now; that one again is no correction. */
export const readFor = (read: string | undefined, text: string): Pick<Line, 'read' | 'edited'> =>
	text === read ? { read: undefined, edited: undefined } : { read, edited: true };

/**
 * What changes in a line when a person has written this for it, or has taken it from another text; null where that says
 * nothing new.
 */
export function writtenFor(line: Line, text: string, takenFrom?: string): Partial<Line> | null {
	if (text === line.text) return canBeRight(line) ? { checked: true } : null;
	const { read, edited } = readFor(readIn(line), text);
	return {
		read,
		edited,
		partly: undefined,
		takenFrom: edited ? takenFrom : undefined,
		...WRITTEN,
		...rowOf(line, cellsFor(line, text), !edited),
	};
}

/**
 * The row with these cells: what was read in them is as it was read, in other columns. `taken`: the row that some of them
 * are from, and that is there no longer.
 */
export function builtWith(line: Line, { cells, isWritten = false }: Row, taken?: Line): Line {
	const text = cells.map(({ text }) => text).join('\t');
	const read = taken ? readInBoth(line, taken) : readIn(line);
	if (!isWritten && text === line.text && read === readIn(line)) return line;
	const { words } = line;
	// Whoever moves cells, and back again, has not said that they are right.
	const right = { words, checked: areRight(cells) };
	return {
		...line,
		...readFor(read, text),
		takenFrom: undefined,
		...(isWritten && text !== line.text && WRITTEN),
		...rowOf(right, cells, isWritten && text === read),
	};
}

/** A row that a table did not have, beside that one. A page reader says only where their block is. */
export const newRow = (
	id: number,
	{ cells, isWritten }: Row,
	{ bbox, words, placed }: Line,
): Line => ({
	id,
	bbox,
	confidence: 0,
	complete: true,
	edited: true,
	// The row that its cells are from has it.
	...(isWritten ? WRITTEN : cells.some(hasText) && { read: '' }),
	placed,
	...rowOf({ words, checked: areRight(cells) }, cells, false),
});

/** The row as the line that it is in what is no table: its cells one after the other. An empty one is no line; null. */
export function asLine(row: Line): Line | null {
	const inOne = (text: string): string =>
		text
			.split(/[\t\n]/)
			.map((cell) => cell.trim())
			.filter(Boolean)
			.join(' ');
	const text = isRow(row.text) ? inOne(row.text) : row.text;
	if (!text) return null;
	if (!row.edited) return { ...row, text };
	const { read, edited } = readFor(row.read === undefined ? undefined : inOne(row.read), text);
	return { ...row, text, read, edited, takenFrom: edited ? row.takenFrom : undefined };
}

/**
 * A line's box where a person has put it, in another place or size. The outline in it goes along; a baseline that a file
 * had for it was that of the place before.
 */
export function movedTo({ polygon, baseline: _, ...from }: BBox, to: Rect): BBox {
	const outline = polygon?.map(({ x, y }) => ({
		x: Math.round(to.x + ((x - from.x) * to.w) / Math.max(1, from.w)),
		y: Math.round(to.y + ((y - from.y) * to.h) / Math.max(1, from.h)),
	}));
	// Where nobody knew that a line stands there, the person says it now.
	const confidence = from.confidence || 1;
	return { ...from, ...to, confidence, ...(outline && { polygon: outline }) };
}
