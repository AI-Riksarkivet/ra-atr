/**
 * What the stage draws over a page, as plain data: its blocks, its lines, the words whose place is known, and the cells
 * that a table's words stand in.
 *
 * A line of a page-reader block has no place of its own (the model gives one box a block, `LineGroup.reader`), so it
 * gets no mark: its block stands for it, and its words do where the reader says where it looked.
 */
import {
	STYLE_DIMMED,
	STYLE_HIDDEN,
	STYLE_HOVERED,
	STYLE_PROPOSAL,
	STYLE_SELECTED,
} from '#lib/gpu/labels/style.ts';
import {
	boundsOf,
	cellOfWords,
	classKey,
	placeBetween,
	type Line,
	type LineGroup,
	type Looked,
	type Page,
	type Rect,
} from '@ra-atr/document';
import { HUES, type BlockColours } from './block-colours.ts';

export type MarkKind = 'region' | 'line' | 'cell' | 'word';

export interface Mark {
	readonly key: string;
	readonly kind: MarkKind;
	readonly box: Rect;
	/** The outline where the line detector gave one, flat `[x0, y0, x1, y1, …]`; null: the box is the shape. */
	readonly outline: readonly number[] | null;
	/** The block it is or lies in. */
	readonly group: string;
	/** What kind of block that is (`classKey`). */
	readonly block: string;
	/** The line it is or lies in; null for a block. */
	readonly line: number | null;
	/** The cell it is or lies in, by its place in the table's row; null for what is in no cell. */
	readonly cell: number | null;
	/** The word's place in its line; null for what is no word. */
	readonly word: number | null;
	/** The word is all that its cell holds, which stands for it. */
	readonly isAlone: boolean;
	/** Found on the page and not read yet. */
	readonly waiting: boolean;
	/** Nobody has said that the line stands there, only that it stands between those beside it. */
	readonly isThought: boolean;
	/** Where the model looked while it wrote the word; null for what is no word, and where it does not say. */
	readonly looked: Looked | null;
}

/** A word of a line, by its place in the line. */
export interface WordRef {
	readonly line: number;
	readonly word: number;
}

/** A cell of a table's row, by its place in the row. */
export interface CellRef {
	readonly line: number;
	readonly cell: number;
}

/** What the person points at and has chosen, on the page or in the text. */
export interface Focus {
	readonly hoveredGroup: string | null;
	readonly hoveredLine: number | null;
	readonly hoveredCell: CellRef | null;
	readonly hoveredWord: WordRef | null;
	readonly chosenGroup: string | null;
	readonly chosenLine: number | null;
	/** The cell of the chosen line that is chosen with it. */
	readonly chosenCell: CellRef | null;
	/** The word of the chosen line that is chosen with it. */
	readonly chosenWord: WordRef | null;
}

export const NO_FOCUS: Focus = {
	hoveredGroup: null,
	hoveredLine: null,
	hoveredCell: null,
	hoveredWord: null,
	chosenGroup: null,
	chosenLine: null,
	chosenCell: null,
	chosenWord: null,
};

/** Which kinds are drawn while nothing points at them. */
export interface Shown {
	readonly regions: boolean;
	readonly lines: boolean;
	readonly words: boolean;
	/** Where the model looked while it wrote the words. */
	readonly attention: boolean;
}

/** A place on the page of what is searched for: a word, or about where it stands when no more is known. */
export interface Found {
	readonly rect: Rect;
	readonly word: WordRef | null;
	/** It is a whole region, which is only faintly filled: it is to be read through it. */
	readonly isRegion?: boolean;
	/** It is chosen or pointed at, and the page has no mark of its own there that would say so. */
	readonly isLit?: boolean;
}

/** The part of the page that is asked for, while that is not all of it: the rest steps back. */
export interface Only {
	readonly groups: ReadonlySet<string>;
	readonly lines: ReadonlySet<number>;
	/** Its lines are asked for one by one: they are drawn even where lines are not. */
	readonly eachLine: boolean;
}

/** How opaque marks are, 0 to 1: their outlines, and what these go round. */
interface Opacity {
	readonly outline: number;
	readonly fill: number;
}

/** What the marks are drawn in. */
export interface MarkLook {
	/** Blocks and lines. `hidden`: the kinds of block that are drawn only where they are pointed at or chosen. */
	readonly areas: Opacity & BlockColours & { readonly hidden: readonly string[] };
	readonly words: Opacity & { readonly colour: string };
	/** Where the model looked while it wrote the words. `glow`: how strongly these places glow, 0 to 1. */
	readonly attention: { readonly colour: string; readonly glow: number };
	/** What is searched for, as with a highlighter: in the text it is marked in this colour too. */
	readonly found: Opacity & { readonly colour: string };
}

export const AS_DESIGNED: MarkLook = {
	areas: { colour: null, kinds: {}, hidden: [], outline: 0.8, fill: 0.08 },
	// Both can be shown at once: in one colour they could not be told apart.
	words: { colour: HUES.violet, outline: 0.9, fill: 0.12 },
	attention: { colour: HUES.amber, glow: 0.55 },
	found: { colour: HUES.amber, outline: 1, fill: 0.3 },
};

const drawable = (rect: Rect | undefined): rect is Rect =>
	rect !== undefined && rect.w > 0 && rect.h > 0;

/** The box round every box that has a place, or null for none. */
const around = (boxes: readonly Rect[]): Rect | null => boundsOf(boxes.filter(drawable));

const outlineOf = (line: Line): readonly number[] | null =>
	line.bbox.polygon && line.bbox.polygon.length >= 3
		? line.bbox.polygon.flatMap(({ x, y }) => [x, y])
		: null;

/** How far a cell's mark stands off from its words, of their height. */
const CELL_ROOM = 0.2;

const PLAIN = {
	outline: null,
	line: null,
	cell: null,
	word: null,
	isAlone: false,
	waiting: false,
	isThought: false,
	looked: null,
} as const satisfies Partial<Mark>;

/** The words of a line that have a place, after the cells that they stand in where it is a table's row. */
function wordMarks({ text, words = [] }: Line, about: Omit<Mark, 'key' | 'kind' | 'box'>): Mark[] {
	const cells = text.includes('\t') ? cellOfWords(text) : [];
	// A text with other words than those that are known does not say which cell these stand in.
	const cellOf = (word: number): number | null =>
		cells.length === words.length ? cells[word]! : null;
	const marks = words.flatMap(({ bbox, looked = null }, word): Mark[] => {
		if (!drawable(bbox)) return [];
		const cell = cellOf(word);
		const isAlone = cell !== null && cells.filter((other) => other === cell).length === 1;
		const key = `word:${about.line}:${word}`;
		return [{ ...about, key, kind: 'word', box: bbox, cell, word, isAlone, looked }];
	});
	const inCells = [...Map.groupBy(marks, ({ cell }) => cell)].flatMap(([cell, own]): Mark[] => {
		if (cell === null) return [];
		const { x, y, w, h } = around(own.map(({ box }) => box))!;
		const room = CELL_ROOM * Math.max(...own.map(({ box }) => box.h));
		const box = { x: x - room, y: y - room, w: w + 2 * room, h: h + 2 * room };
		return [{ ...about, key: `cell:${about.line}:${cell}`, kind: 'cell', box, cell }];
	});
	return [...inCells, ...marks];
}

/** What the marks are made of. */
type Marked = Pick<Page, 'groups' | 'lines' | 'imageSize'>;

/** About where a line stands that a person has written, while no word of it has a place; null for any other line. */
function thoughtPlace(doc: Marked, group: LineGroup, line: Line): Rect | null {
	const isPersons = line.complete && (line.edited === true || line.text === '');
	if (!isPersons || line.words?.some(({ bbox }) => drawable(bbox))) return null;
	return placeBetween(doc, group, line.id);
}

/** Every mark of a page, blocks in their order, each followed by its lines with their cells and words. */
export function pageMarks(doc: Marked): Mark[] {
	const marks: Mark[] = [];
	const lines = new Map(doc.lines.map((line) => [line.id, line]));
	for (const group of doc.groups) {
		const inGroup = { ...PLAIN, group: group.id, block: classKey(group.blockClass) };
		const own = group.lineIds.flatMap((id) => lines.get(id) ?? []);
		// Transcriptions saved without a region come back with an empty rectangle: their lines say where it is.
		const box = drawable(group.rect)
			? group.rect
			: group.reader
				? null
				: around(own.map((line) => line.bbox));
		if (box) marks.push({ ...inGroup, key: `region:${group.id}`, kind: 'region', box });
		for (const line of own) {
			const about = { ...inGroup, line: line.id };
			const place = group.reader ? thoughtPlace(doc, group, line) : line.bbox;
			if (place && drawable(place))
				marks.push({
					...about,
					key: `line:${line.id}`,
					kind: 'line',
					box: place,
					outline: outlineOf(line),
					waiting: !line.complete && line.text === '',
					isThought: group.reader || (line.text === '' && line.bbox.confidence === 0),
				});
			if (line.placed) marks.push(...wordMarks(line, about));
		}
	}
	return marks;
}

/** How large text is on a page, in its pixels: as high as a middling word, and as wide as nearly every line. */
export interface TextSize {
	readonly high: number;
	readonly wide: number;
}

/** Of the words that have a place, or the lines where none has. */
export function textSize(marks: readonly Mark[]): TextSize | null {
	const words = marks.filter(({ kind }) => kind === 'word');
	const lines =
		words.length > 0
			? [...Map.groupBy(words, ({ line }) => line).values()].map((own) =>
					around(own.map(({ box }) => box))!,
				)
			: marks.flatMap(({ kind, box }) => (kind === 'line' ? box : []));
	if (lines.length === 0) return null;
	const among = (sizes: number[], share: number): number =>
		sizes.sort((a, b) => a - b)[Math.floor(share * (sizes.length - 1))]!;
	return {
		high: among(words.length > 0 ? words.map(({ box }) => box.h) : lines.map(({ h }) => h), 0.5),
		wide: among(
			lines.map(({ w }) => w),
			0.9,
		),
	};
}

/** Whether two marks are drawn from the same geometry, so that a change of the page's text packs nothing again. */
export function samePlace(a: Mark, b: Mark): boolean {
	return (
		a.key === b.key &&
		a.box.x === b.box.x &&
		a.box.y === b.box.y &&
		a.box.w === b.box.w &&
		a.box.h === b.box.h &&
		a.outline?.length === b.outline?.length
	);
}

/** Whether a mark is the word that `word` names. */
const isWord = (mark: Mark, word: WordRef | null): boolean =>
	word !== null && word.line === mark.line && word.word === mark.word;

/** Whether a mark is the cell that `cell` names, or a word in it. */
const isInCell = (mark: Mark, cell: CellRef | null): boolean =>
	cell !== null && cell.line === mark.line && cell.cell === mark.cell;

/** Whether a mark lies in the line that the person has chosen, and not in one cell or word of it alone. */
const inChosenLine = ({ line }: Mark, focus: Focus): boolean =>
	line !== null && line === focus.chosenLine && !focus.chosenCell && !focus.chosenWord;

/** The same for the line that is pointed at. */
const inHoveredLine = ({ line }: Mark, focus: Focus): boolean =>
	line !== null && line === focus.hoveredLine && !focus.hoveredCell && !focus.hoveredWord;

/** Whether a word is what the person points at or has chosen, or lies in it. */
export const inFocus = (mark: Mark, focus: Focus): boolean =>
	isWord(mark, focus.hoveredWord) ||
	isWord(mark, focus.chosenWord) ||
	(isInCell(mark, focus.hoveredCell) && !focus.hoveredWord) ||
	(isInCell(mark, focus.chosenCell) && !focus.chosenWord) ||
	inChosenLine(mark, focus) ||
	inHoveredLine(mark, focus) ||
	mark.group === focus.hoveredGroup ||
	mark.group === focus.chosenGroup;

/**
 * Whether a word's glow stands out. What the pointer only passes over, a region or the gap between two words, lights
 * nothing up: the page would flicker under it.
 */
export const standsOut = (mark: Mark, focus: Focus): boolean =>
	inFocus(mark, { ...focus, hoveredGroup: null, hoveredLine: null });

/** The marks of the words that were found, by their keys. */
export const foundWords = (found: readonly Found[]): Set<string> =>
	new Set(found.flatMap(({ word }) => (word ? `word:${word.line}:${word.word}` : [])));

/** Whether a mark is a line that is asked for by itself, or a word of one. */
export const isAskedFor = ({ line }: Mark, only: Only | null): boolean =>
	only !== null && only.eachLine && line !== null && only.lines.has(line);

/** What decides how the marks of a page are drawn. */
export interface Showing {
	readonly focus: Focus;
	readonly shown: Shown;
	readonly placed: Placed;
	readonly only: Only | null;
	/** The kinds of block that are not drawn, nor what lies in them. */
	readonly hidden: ReadonlySet<string>;
	/** While something is searched for: the words that it was found in, by their marks' keys. The others step back. */
	readonly found: ReadonlySet<string>;
	/** The mark that is being pulled at, by its key: it is drawn elsewhere as it is now. */
	readonly pulled: string | null;
}

/** How a mark is drawn now, as the bits of its row in the style table (`#lib/gpu/labels/style.ts`). */
export function markFlags(mark: Mark, showing: Showing): number {
	const { focus, shown, placed, only, found } = showing;
	if (mark.key === showing.pulled) return STYLE_HIDDEN;
	const isHidden = showing.hidden.has(mark.block);
	const isLeftOut =
		only !== null &&
		!(mark.line === null ? only.groups.has(mark.group) : only.lines.has(mark.line));
	// What a person asks for stands out: a part of the page, or on all of it what was found.
	const stepsBack = isLeftOut || (only === null && found.size > 0 && !found.has(mark.key));
	const rest = stepsBack ? STYLE_DIMMED : 0;
	const lit = (isChosen: boolean, isPointedAt: boolean): number =>
		(isChosen ? STYLE_SELECTED : 0) | (isPointedAt ? STYLE_HOVERED : 0);
	// Nobody asks for all the cells at once: they are drawn where the person is.
	if (mark.kind === 'cell')
		return lit(isInCell(mark, focus.chosenCell), isInCell(mark, focus.hoveredCell)) || STYLE_HIDDEN;
	if (mark.kind === 'word') {
		const flags = lit(isWord(mark, focus.chosenWord), isWord(mark, focus.hoveredWord));
		if (flags !== 0 && !mark.isAlone) return flags;
		// The words stand for a line that has no mark of its own: by their glow where that is what is shown, and those that
		// were found by what is drawn over them.
		const isFound = found.has(mark.key);
		const glows = shown.attention && mark.looked;
		const stands = !placed.hasOwn(mark.line!) && !glows && !isFound;
		const ofLine = lit(inChosenLine(mark, focus), inHoveredLine(mark, focus));
		if (stands && ofLine !== 0) return ofLine;
		if (shown.words && !isHidden) return found.size > 0 && !isFound ? STYLE_DIMMED : rest;
		return stands && isAskedFor(mark, only) ? 0 : STYLE_HIDDEN;
	}
	if (mark.kind === 'line') {
		const flags = lit(mark.line === focus.chosenLine, mark.line === focus.hoveredLine);
		if (flags !== 0) return flags;
		if ((!shown.lines || isHidden) && !isAskedFor(mark, only)) return STYLE_HIDDEN;
		return rest | (mark.waiting ? STYLE_PROPOSAL : 0);
	}
	// A line with no place of its own points at its block.
	const stands = (line: number | null): boolean =>
		line !== null && !placed.has(line) && placed.groupOf(line) === mark.group;
	const flags = lit(
		focus.chosenGroup === mark.group || stands(focus.chosenLine),
		focus.hoveredGroup === mark.group || stands(focus.hoveredLine),
	);
	if (flags !== 0) return flags;
	return shown.regions && !isHidden ? rest : STYLE_HIDDEN;
}

/** Which lines are drawn by a mark of their own or by their words, which cells are, and the block each line lies in. */
export class Placed {
	readonly #lines = new Set<number>();
	readonly #own = new Set<number>();
	readonly #cells: readonly Mark[];
	readonly #groups = new Map<number, string>();

	constructor(doc: Pick<Page, 'groups'>, marks: readonly Mark[]) {
		for (const group of doc.groups)
			for (const line of group.lineIds) this.#groups.set(line, group.id);
		this.#cells = marks.filter(({ kind }) => kind === 'cell');
		for (const { kind, line } of marks) {
			if (line === null) continue;
			this.#lines.add(line);
			if (kind === 'line') this.#own.add(line);
		}
	}

	has(line: number): boolean {
		return this.#lines.has(line);
	}

	/** Whether the line is drawn by a mark of its own. */
	hasOwn(line: number): boolean {
		return this.#own.has(line);
	}

	groupOf(line: number): string | null {
		return this.#groups.get(line) ?? null;
	}

	/** Where a cell is on the page; null for one that nothing stands in, or whose words have no place. */
	cellArea(ref: CellRef | null): Rect | null {
		return this.#cells.find((mark) => isInCell(mark, ref))?.box ?? null;
	}

	/** The focus as far as it can be drawn: for a cell that is nowhere on the page its row is lit. */
	onPage(focus: Focus): Focus {
		const { hoveredCell, chosenCell } = focus;
		return {
			...focus,
			hoveredCell: this.cellArea(hoveredCell) && hoveredCell,
			chosenCell: this.cellArea(chosenCell) && chosenCell,
		};
	}
}

/** Where a line is on the page: its own box, the box round its words, or the block it lies in; null for none yet. */
export function lineArea(marks: readonly Mark[], placed: Placed, line: number): Rect | null {
	const own = marks.find((mark) => mark.kind === 'line' && mark.line === line);
	if (own) return own.box;
	const words = marks.filter((mark) => mark.kind === 'word' && mark.line === line);
	return around(words.map((mark) => mark.box)) ?? groupArea(marks, placed.groupOf(line));
}

/** Where a word is on the page; null where that is not known. */
export const wordArea = (marks: readonly Mark[], { line, word }: WordRef): Rect | null =>
	marks.find((mark) => mark.kind === 'word' && mark.line === line && mark.word === word)?.box ??
	null;

/** Where a block is on the page; null for one still being written. */
export const groupArea = (marks: readonly Mark[], group: string | null): Rect | null =>
	marks.find((mark) => mark.kind === 'region' && mark.group === group)?.box ?? null;
