/** A table's row as its cells, each with the words that stand in it. */
import { carryTags, cutTags, joinTags, wordRanges, type Tag } from '@ra-atr/document';
import { carry, sureOfLine } from '@ra-atr/reading';
import type { Line, LineWord } from '#lib/types.ts';

export interface Cell {
	readonly text: string;
	/** None where the row does not know its words. */
	readonly words: readonly LineWord[];
	/** What a person has said of words in it, counted from its first one. */
	readonly tags?: readonly Tag[] | undefined;
	/** A person had found the row right that it is from. */
	readonly isRight?: boolean;
}

export interface Row {
	/** The line that it is; null for a row that the table did not have. */
	readonly line: number | null;
	readonly cells: readonly Cell[];
	/** The line that is a part of it now, and no row of its own any more. */
	readonly joins?: number | null;
	/** A person has written in it, and not only moved its cells. */
	readonly isWritten?: boolean;
}

/** Only a table's row has a tab in it. */
export const isRow = (text: string): boolean => text.includes('\t');

export function cellsIn(line: Pick<Line, 'text' | 'words' | 'tags'>): Cell[] {
	const words = wordRanges(line).length > 0 ? line.words! : [];
	let at = 0;
	return line.text.split('\t').map((text) => {
		const from = at;
		at += text.match(/\S+/g)?.length ?? 0;
		const tags = cutTags(line.tags, [from, at]);
		return { text, words: words.slice(from, at), ...(tags && { tags }) };
	});
}

/** The model has said something of a word that no person has seen to. */
export const isLeft = ({ certainty }: LineWord): boolean => certainty !== undefined;

/** Words that a person has written, or found right: how sure the model was of them says nothing any more. */
export const seenTo = (words: readonly LineWord[]): LineWord[] =>
	words.map(({ text, bbox, looked }) => ({ text, bbox, ...(looked && { looked }) }));

export const hasText = ({ text }: Cell): boolean => text.trim() !== '';

/** A row that is to be built otherwise. What was right of it is so in whatever row it comes to stand. */
export const rowIn = (line: Line): Row => ({
	line: line.id,
	cells: cellsIn(line).map((cell) =>
		line.checked ? { ...cell, words: seenTo(cell.words), isRight: true } : cell,
	),
});

/** Whether a person had found all of it right that stands in these cells. */
export const areRight = (cells: readonly Cell[]): boolean =>
	cells.some(hasText) && cells.every((cell) => cell.isRight || !hasText(cell));

/** The cell once a person has found it right; null where they had, or where there is nothing to be right or wrong. */
export const foundRight = (cell: Cell): Cell | null =>
	cell.words.some(isLeft) ? { ...cell, words: seenTo(cell.words) } : null;

/** The line's cells, one where it is no row, once a person has written this for it. One that they changed is theirs, with all the words in it. */
export function cellsFor(line: Pick<Line, 'text' | 'words' | 'tags'>, text: string): Cell[] {
	const [had, texts] = [cellsIn(line), text.split('\t')];
	const written = (texts: readonly string[], before: readonly Cell[]): Cell[] => {
		if (texts.length === 0) return [];
		const words = before.flatMap(({ words }) => words);
		const [text, was] = [texts.join('\t'), before.map((cell) => cell.text).join('\t')];
		return cellsIn({
			text,
			words: seenTo(carry(texts.join(' '), words)),
			tags: carryTags(joinTags(before), was, text),
		});
	};
	if (had.length === texts.length)
		return had.flatMap((cell, i) => (cell.text === texts[i] ? cell : written([texts[i]!], [cell])));
	// It has more cells now, or fewer: what is as it was at both ends stays, and the rest was written for the rest.
	const least = Math.min(had.length, texts.length);
	let [from, end] = [0, 0];
	while (from < least && had[from]!.text === texts[from]) from++;
	while (end < least - from && had.at(-1 - end)!.text === texts.at(-1 - end)) end++;
	return [
		...had.slice(0, from),
		...written(texts.slice(from, texts.length - end), had.slice(from, had.length - end)),
		...had.slice(had.length - end),
	];
}

/**
 * What the row is with these cells. How sure the model was of it goes by the words that are left to it; once there are
 * none, a row that a person has not changed (`isRead`) is right as it was read.
 */
export function rowOf(
	line: Pick<Line, 'words' | 'checked'>,
	cells: readonly Cell[],
	isRead: boolean,
): Partial<Line> & Pick<Line, 'text'> {
	const words = cells.flatMap(({ words }) => words);
	const isDone = !words.some(isLeft);
	return {
		text: cells.map(({ text }) => text).join('\t'),
		...(line.words && { words }),
		tags: joinTags(cells),
		...(!isDone && { confidence: sureOfLine(words.map(({ certainty = 1 }) => certainty)) }),
		checked: line.checked || (isDone && isRead) || undefined,
	};
}

/**
 * What the model had read, where that can be put back: in a row that was divided, or made of two, a part of it stands in
 * another one, or did.
 */
export function readBefore({
	text,
	read,
	edited,
}: Pick<Line, 'text' | 'read' | 'edited'>): string | null {
	if (!edited || !read || read.includes('\n')) return null;
	return read.split('\t').length === text.split('\t').length ? read : null;
}
