/**
 * What a person points out on a page that was read: what it is called, what the chat's model is told of it, and which
 * part of the picture shows it.
 */
import {
	boundsOf,
	cellOfWords,
	classKey,
	isTable,
	kindName,
	placeOfLine,
	type Line,
	type LineGroup,
	type Page,
	type Rect,
} from '@ra-atr/document';
import type { PageFocus } from '@ra-atr/page-viewer';
import { marked } from '../src/reading.ts';
import type { Words } from './words.ts';

/** Text that was marked with the pointer, and the lines that it lies in. */
export interface Selected {
	readonly text: string;
	readonly lines: readonly number[];
}

export interface Choice {
	/** What the person reads that it is. */
	readonly name: string;
	/** What it is and what it says, for the model. */
	readonly said: string;
	/** With some of what stands round it; null where nobody knows where it is. */
	readonly area: Rect | null;
}

type Chosen = Pick<PageFocus, 'chosenGroup' | 'chosenLine' | 'chosenCell' | 'chosenWord'>;

/** So much is shown round it, in heights of what it is. */
const ROUND_WORD = { across: 2, down: 0.5 };
const ROUND_LINE = { across: 0.5, down: 0.4 };

function withRound(
	rect: Rect | null | undefined,
	{ imageSize: page }: Page,
	{ across, down } = { across: 0, down: 0 },
): Rect | null {
	if (!rect || !page) return null;
	const [left, top] = [rect.x - across * rect.h, rect.y - down * rect.h].map((edge) =>
		Math.max(0, Math.floor(edge)),
	) as [number, number];
	const right = Math.min(page.width, Math.ceil(rect.x + rect.w + across * rect.h));
	const bottom = Math.min(page.height, Math.ceil(rect.y + rect.h + down * rect.h));
	return right > left && bottom > top
		? { x: left, y: top, w: right - left, h: bottom - top }
		: null;
}

/** A row of a table has bars between its cells, as in the text that the model has. */
const written = (line: Pick<Line, 'text' | 'words'>): string =>
	marked(line).replaceAll('\t', ' | ');

export function choiceOf(
	page: Page,
	{ chosenGroup, chosenLine, chosenCell, chosenWord }: Chosen,
	selected: Selected | null,
	words: Words,
): Choice | null {
	const lineOf = (id: number) => page.lines.find((line) => line.id === id);
	const groupWith = (id: number) => page.groups.find(({ lineIds }) => lineIds.includes(id));
	/** As near as it is known: the line, else the block that it is in. */
	const placeOf = (line: Line, group: LineGroup) => placeOfLine(line, group) ?? group.rect;

	if (selected) {
		const places = selected.lines.flatMap((id) => {
			const [line, group] = [lineOf(id), groupWith(id)];
			return (line && group && placeOf(line, group)) ?? [];
		});
		return {
			name: words.markedText,
			said: `this passage:\n\n${selected.text}`,
			area: withRound(boundsOf(places), page),
		};
	}

	const line = chosenLine === null ? undefined : lineOf(chosenLine);
	const group = line ? groupWith(line.id) : page.groups.find(({ id }) => id === chosenGroup);
	if (!group) return null;
	if (!line) {
		const at = page.groups.indexOf(group) + 1;
		const text = group.lineIds.flatMap((id) => lineOf(id) ?? []).map(written);
		return {
			name: words.region(at),
			said: `region ${at} (${kindName(classKey(group.blockClass), 'en')}):\n\n${text.join('\n')}`,
			area: withRound(group.rect, page),
		};
	}

	const itsOwn = placeOfLine(line, group);
	const ofLine = itsOwn ? withRound(itsOwn, page, ROUND_LINE) : withRound(group.rect, page);
	const isRow = isTable(group);
	const itself = isRow ? 'row of a table' : `line ${line.id + 1}`;
	const own = <Ref extends { line: number }>(ref: Ref | null) =>
		ref?.line === line.id ? ref : null;

	const word = line.words?.[own(chosenWord)?.word ?? -1];
	if (word) {
		const { text, bbox, certainty } = word;
		const sure =
			certainty === undefined
				? ''
				: `\n\nThe model that read the page was ${Math.round(certainty * 100)} % sure of the word.`;
		return {
			name: words.quoted(text),
			said: `the word “${text}” in this ${isRow ? itself : 'line'}:\n\n${written(line)}${sure}`,
			area: bbox.w > 0 ? withRound(bbox, page, ROUND_WORD) : ofLine,
		};
	}

	const cell = own(chosenCell)?.cell;
	const text = cell === undefined ? '' : (line.text.split('\t')[cell] ?? '').trim();
	if (cell !== undefined && text) {
		const cells = cellOfWords(line.text);
		const boxes = (line.words ?? []).flatMap(({ bbox }, i) =>
			cells[i] === cell && bbox.w > 0 ? bbox : [],
		);
		return {
			name: words.quoted(text),
			said: `the cell “${text}” in this row of a table:\n\n${written(line)}`,
			area: withRound(boundsOf(boxes), page, ROUND_WORD) ?? ofLine,
		};
	}
	return {
		name: isRow ? words.row : words.line(line.id + 1),
		said: `${isRow ? 'this row of a table' : itself}:\n\n${written(line)}`,
		area: ofLine,
	};
}
