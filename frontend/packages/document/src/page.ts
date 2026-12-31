/**
 * A page and what was read on it: its blocks in reading order, and their lines. All positions are in the pixels of the
 * page's picture: the scan, or the part of it that the page is.
 */
import type { Tag } from './tags.ts';
import type { Part } from './part.ts';

export interface Point {
	x: number;
	y: number;
}

export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface Size {
	width: number;
	height: number;
}

export interface BBox extends Rect {
	/** How sure the detector was that there is a line here, 0 to 1; 0 where none has found it. It says nothing about the text. */
	confidence: number;
	/** Its outline. A line that is put elsewhere gets another one. */
	polygon?: readonly Readonly<Point>[];
	/** The line that its letters stand on, from a file that said so. One that is put elsewhere has none any more. */
	baseline?: readonly Readonly<Point>[];
}

export interface Line {
	id: number;
	bbox: BBox;
	/** Its words as they stand on the page. A row of a table has a tab between its cells. */
	text: string;
	/**
	 * How sure the model was of the text, 0 to 1: the share of its words that it expects to be right, or a server's own
	 * figure. 0 where the engine does not say.
	 */
	confidence: number;
	complete: boolean;
	/** Why the line could not be read to its end; `text` is what was read before, and `complete` stays false. */
	failed?: string | undefined;
	/** A person has written the text, or changed what the model read; in a table's row at least a cell of it. */
	edited?: boolean | undefined;
	/**
	 * What the model had read, where a person has changed it. In a table's row that they made of two there are both, each in
	 * a line of its own; in one that they began in the middle of another it is '', for that one has all of it.
	 */
	read?: string | undefined;
	/**
	 * A word of it was replaced in the whole volume, and nobody has read the rest of the line: what the model doubted there
	 * is in doubt still.
	 */
	partly?: boolean | 'listed' | undefined;
	/** Another text of the page that a person has taken this one from: the name of what has read it, or of its file. */
	takenFrom?: string | undefined;
	/** A person has looked at what the model read and left it as it is; of a table's row what they have not corrected. */
	checked?: boolean | undefined;
	/** A person changed its box since it was read: its text is that of the box before. */
	reshaped?: boolean | undefined;
	/**
	 * The line's words in their order, and where each stands in page pixels. A word whose place is not known has an
	 * empty box. They are estimates, for pointing at a word on the screen, and in a PDF for what a search marks: no other
	 * export and no saved transcription may carry them.
	 */
	words?: readonly LineWord[];
	/**
	 * The words stand where the page's ink says. Until then their boxes are at most where a model looked, or where the
	 * words stood that these were written for, and nothing shows them.
	 */
	placed?: boolean;
	/** The text was corrected since: till they are laid on the ink again, its words stand where those before them stood. */
	stale?: boolean | undefined;
	/** What a person has said of words in it: whom they name, or what. In their order, and none lies over another. */
	tags?: readonly Tag[] | undefined;
}

/**
 * There is a person's work in the line: they have written in it, or found it right, or said what a word of it names. One
 * where only words of their list were replaced (`listed`) nobody has looked at.
 */
export const isWorkedOn = ({
	edited,
	partly,
	checked,
	tags,
}: Pick<Line, 'edited' | 'partly' | 'checked' | 'tags'>): boolean =>
	(!!edited && partly !== 'listed') || !!checked || !!tags?.length;

/** It is a row of a table, or what is left of one, or a part of one. */
const isOfRow = ({ text, read }: Pick<Line, 'text' | 'read'>): boolean =>
	text.includes('\t') || read === '' || /[\t\n]/.test(read ?? '');

/**
 * A person has written what stands there, or found it right: what the model was sure of says nothing of it any more. In
 * a table's row they correct one cell, or put cells elsewhere, and have seen to the row once the model has said nothing
 * more of any of them. Where they replaced a word in the whole volume, they have seen that word (`partly`).
 */
export const isSeen = ({
	text,
	read,
	words = [],
	edited,
	partly,
	checked,
}: Pick<Line, 'text' | 'read' | 'words' | 'edited' | 'partly' | 'checked'>): boolean =>
	!!checked ||
	(!!edited &&
		!partly &&
		!(isOfRow({ text, read }) && words.some(({ certainty }) => certainty !== undefined)));

/** They have seen to all that is written in these lines. */
export function areSeen(lines: readonly Line[]): boolean {
	const written = lines.filter(({ text }) => text.trim() !== '');
	return written.length > 0 && written.every(isSeen);
}

/** What the model read there, before a person changed it: '' for a line that only a person has seen. */
export const asRead = ({ text, read, edited }: Pick<Line, 'text' | 'read' | 'edited'>): string =>
	edited ? (read ?? '') : text;

/** A word never changes: a line that has others gets them all in a new list. */
export interface LineWord {
	readonly text: string;
	readonly bbox: Readonly<Rect>;
	/**
	 * How sure the model was of it, 0 to 1; unset where it does not say, and for a word that a person has written, or found
	 * right by itself.
	 */
	readonly certainty?: number | undefined;
	/** Where the model looked while it wrote it; unset where it does not say. */
	readonly looked?: Looked | undefined;
	/** What else it may be, as the model has it, the likeliest first; unset like `certainty`, and where it had nothing else in mind. */
	readonly others?: readonly string[] | undefined;
}

/** Spots of the page that a model looked at while it wrote something, each with its share of the model's attention. */
export interface Looked {
	/** The size of a spot, in page pixels. */
	spot: [width: number, height: number];
	/** The middle of each spot and its share, 0 to 1: x, y, share, x, y, share, … */
	at: Float32Array;
}

/** A block of the page: a region with its lines in reading order. */
export interface LineGroup {
	id: string;
	name: string;
	lineIds: number[];
	collapsed: boolean;
	/** Links to in-flight region detection for cancellation */
	regionId?: string;
	/** Region bounds in image coordinates (persists until group deleted) */
	rect?: Rect;
	/**
	 * A block written by the page reader. The model gives one rectangle a block (`rect`, once the block is
	 * closed) and no line positions: the group's lines carry the block's rectangle in `bbox`, and nothing
	 * may draw or export it as the place of a single line.
	 */
	reader?: boolean;
	/** A block's class as the page reader named it (Text, Title, Table, ...), once the block is closed; or a person. */
	blockClass?: string | undefined;
	/** A person has said of what class it is. A model that reads it again does not know that. */
	kindByHand?: boolean | undefined;
	/** The read that wrote this group (`PageRead.id`). */
	readId?: string;
	/** The model that read it, by the name people know it by. */
	model?: string;
	/** A person drew it to have it read. For a reader block this stands with its read (`PageRead.whole`). */
	drawn?: boolean;
	/** A person changed its box since it was read: its text is that of the box before. */
	reshaped?: boolean | undefined;
}

/** What a list beside the pictures says that one of them is. */
export interface About {
	title?: string;
	/** As it is written there, which may be `omkring 1700`. */
	date?: string;
	/** What the archive calls it: `SE/RA/310187/1`. */
	reference?: string;
}

export interface Page {
	/** The scan's file name, or the archive's name for it. */
	name: string;
	/** In reading order. */
	groups: LineGroup[];
	/** Every line of every group, found by its id. */
	lines: Line[];
	/** The scan's place in its volume, from 1. */
	pageNumber?: number;
	/** Where the scan is published. */
	source?: string;
	/** What its picture is; unset where nobody has said it. */
	about?: About | undefined;
	/** The page's size in pixels, where it is known. */
	imageSize?: Size;
	/** The part of the scan that the page is; unset: all of it, as it is. */
	part?: Part | undefined;
}

/** A picture's file name, and what follows its last dot. A scan can be a page of a PDF, too. */
const PICTURE_NAME = /^(.*?)(\.(?:jpe?g|png|tiff?|webp|gif|bmp|avif|jp2|pdf))?$/is;

/** The scan's name, without what says that it is a picture. */
export const plainName = (name: string): string => PICTURE_NAME.exec(name)?.[1] ?? name;

/** The page's own name: its scan's, and which page of an opening it is, `sida_left.jpg`. */
export function pageName({ name, part }: Page): string {
	if (!part?.side) return name;
	const [, plain = name, ending = ''] = PICTURE_NAME.exec(name) ?? [];
	return `${plain}_${part.side}${ending}`;
}

/**
 * Where a line stands; null where nobody knows. A page reader says only where its block is, and of a line that a person
 * has written no model has said it: at most its words have places.
 */
export function placeOfLine(
	{ bbox, words = [] }: Line,
	{ reader }: Pick<LineGroup, 'reader'>,
): Rect | null {
	return reader || bbox.confidence === 0
		? boundsOf(words.flatMap(({ bbox }) => (bbox.w > 0 ? [bbox] : [])))
		: bbox;
}

/** The ids of the lines that belong to reader blocks: lines without a position of their own. */
export function readerLineIds(groups: readonly LineGroup[]): Set<number> {
	return new Set(groups.filter((g) => g.reader).flatMap((g) => g.lineIds));
}

/** Whether `inner` belongs to `outer`: its centre lies there. */
export function centredIn(inner: Rect, outer: Rect): boolean {
	const x = inner.x + inner.w / 2;
	const y = inner.y + inner.h / 2;
	return x >= outer.x && x <= outer.x + outer.w && y >= outer.y && y <= outer.y + outer.h;
}

/** The smallest rectangle around `rects`; null for none. */
export function boundsOf(rects: readonly Rect[]): Rect | null {
	if (rects.length === 0) return null;
	const x = Math.min(...rects.map((r) => r.x));
	const y = Math.min(...rects.map((r) => r.y));
	return {
		x,
		y,
		w: Math.max(...rects.map((r) => r.x + r.w)) - x,
		h: Math.max(...rects.map((r) => r.y + r.h)) - y,
	};
}
