/** A page as the formats write it: blocks in reading order, with only what was read and what was measured. */
import {
	boundsOf,
	isSeen,
	placeOfLine,
	type BBox,
	type Line,
	type LineGroup,
	type Page,
	type Point,
	type Rect,
	type Size,
} from './page.ts';
import type { Tag } from './tags.ts';
import { scanPoint, scanRect, type Turn } from './part.ts';

export interface WrittenLine {
	/** The line's own, by which the PDF finds where its words stand. No file has it. */
	id: number;
	/** A row of a table has a tab between its cells. */
	text: string;
	/**
	 * Null where nobody has found the line. A page reader gives no position for a single one: where it stands is then worked
	 * out from its words, and only said to a format that can call it an estimate.
	 */
	place: {
		rect: Rect;
		polygon: Point[] | null;
		/** The line that its letters stand on, where a file has said so. */
		baseline?: Point[] | undefined;
		isEstimate?: true;
	} | null;
	/** 0 to 1; null where the engine does not say, and where a person has seen to the text. */
	confidence: number | null;
	/** What a person has said of words in it. */
	tags?: readonly Tag[] | undefined;
}

export interface WrittenBlock {
	name: string;
	/** The class the page reader named; null for a region of the line pipeline. */
	cls: string | null;
	/** Null where the model does not say where it reads, and for a block that the read was cut off in. */
	rect: Rect | null;
	/** The model that read it. */
	model: string | null;
	/** None in a picture. */
	lines: WrittenLine[];
}

/** A block's class in one spelling: `section-header` for `Section_header`; '' for none. */
export const classKey = (cls: string | null | undefined): string =>
	cls?.toLowerCase().replaceAll('_', '-') ?? '';

export const isTable = ({ blockClass }: Pick<LineGroup, 'blockClass'>): boolean =>
	classKey(blockClass) === 'table';

/** A title or a heading: written larger, as it stands on the page. */
export const isHeading = ({ blockClass }: Pick<LineGroup, 'blockClass'>): boolean =>
	['title', 'section-header'].includes(classKey(blockClass));

/** A picture, and what it can be said to be. A chart is none: what stands in it is read. */
const PICTURES: ReadonlySet<string> = new Set([
	'picture',
	'photograph',
	'drawing',
	'map',
	'seal',
	'stamp',
]);

/** Whether a kind of block (`classKey`) is a picture's. */
export const isPictureKind = (kind: string): boolean => PICTURES.has(kind);

export const isPicture = (block: Pick<WrittenBlock, 'cls'>): boolean =>
	isPictureKind(classKey(block.cls));

/** What is shown as a picture, and cut out as one: a diagram, too, though there is text in it. */
export const isShownAsPicture = (cls: string | null | undefined): boolean =>
	isPictureKind(classKey(cls)) || classKey(cls) === 'chart';

/**
 * Where the caption of the picture at `at` is, of the kinds of a page's blocks in their order; -1 for none. It mostly
 * stands below its picture. One above it is another picture's where there is one right before it.
 */
export function captionAt(kinds: readonly (string | null | undefined)[], at: number): number {
	const isCaption = (i: number): boolean => classKey(kinds[i]) === 'caption';
	if (isCaption(at + 1)) return at + 1;
	return isCaption(at - 1) && !isShownAsPicture(kinds[at - 2]) ? at - 1 : -1;
}

/** Something was read there. A line that was cut off counts: a file has what the page shows. */
export const isRead = ({ text }: Pick<Line, 'text'>): boolean => text.trim() !== '';

/** Only a row of a table has a tab in it. */
export const isRow = ({ text }: Pick<Line, 'text'>): boolean => text.includes('\t');

/**
 * The lines of a block that a file has: those that were read. A table has its empty rows, too, or the rows after them
 * would have other numbers, and other places, than on the page.
 */
export function keptLines<L extends Pick<Line, 'text'>>(lines: readonly L[]): L[] {
	const isTable = lines.some((line) => isRead(line) && isRow(line));
	return lines.filter((line) => isRead(line) || (isTable && isRow(line)));
}

/** `rect` in whole pixels and inside the image: a detector's box may reach over the edge. */
function within(rect: Rect, size: Size | undefined): Rect {
	const clamp = (value: number, max: number | undefined) =>
		Math.round(Math.min(Math.max(value, 0), max ?? Number.POSITIVE_INFINITY));
	const x = clamp(rect.x, size?.width);
	const y = clamp(rect.y, size?.height);
	return {
		x,
		y,
		w: clamp(rect.x + rect.w, size?.width) - x,
		h: clamp(rect.y + rect.h, size?.height) - y,
	};
}

const confidenceOf = (line: Line): number | null =>
	isRead(line) && line.confidence > 0 && !isSeen(line) ? line.confidence : null;

/** What PAGE XML and ALTO say of a line whose place is an estimate, and how it is known again when they are read. */
export const ESTIMATED = 'estimated place';

export interface BlockOptions {
	/** Also where a page reader's lines are thought to stand, each said to be an estimate. */
	estimates?: boolean;
}

function placeIn(
	line: Line,
	group: Pick<LineGroup, 'reader'>,
	size: Size | undefined,
	{ estimates = false }: BlockOptions,
): WrittenLine['place'] {
	if (group.reader) {
		// Before its words are found on the ink they have at most the places where the model looked.
		const isFound = estimates && line.placed && !line.stale;
		const rect = isFound ? placeOfLine(line, group) : null;
		return rect && { rect: within(rect, size), polygon: null, isEstimate: true };
	}
	const rect = placeOfLine(line, group);
	if (!rect) return null;
	const pointsOf = (points: BBox['polygon'] = []): Point[] =>
		points.map(({ x, y }) => {
			const point = within({ x, y, w: 0, h: 0 }, size);
			return { x: point.x, y: point.y };
		});
	const [polygon, baseline] = [pointsOf(line.bbox.polygon), pointsOf(line.bbox.baseline)];
	return {
		rect: within(rect, size),
		polygon: polygon.length > 2 ? polygon : null,
		...(baseline.length > 1 && { baseline }),
	};
}

const byPosition = (a: Line, b: Line) => a.bbox.y - b.bbox.y || a.bbox.x - b.bbox.x;

/** The page's blocks, in the page's own pixels, with the lines that are to be written. */
export function writtenBlocks(page: Page, options: BlockOptions = {}): WrittenBlock[] {
	const size = page.imageSize;
	const byId = new Map(page.lines.map((line) => [line.id, line]));
	const blockOf = (group: Omit<LineGroup, 'id' | 'collapsed'>): WrittenBlock => {
		const lines = keptLines(group.lineIds.flatMap((id) => byId.get(id) ?? []));
		for (const id of group.lineIds) byId.delete(id);
		return {
			name: group.name,
			cls: group.blockClass ?? null,
			rect: group.rect ? within(group.rect, size) : null,
			model: group.model ?? null,
			lines: lines.map((line) => ({
				id: line.id,
				text: line.text,
				place: placeIn(line, group, size, options),
				confidence: confidenceOf(line),
				...(line.tags?.length && { tags: line.tags }),
			})),
		};
	};
	const blocks = page.groups.map(blockOf);
	// Lines of no block, as an older saved page can hold them: only these have no order of their own.
	const loose = [...byId.values()].sort(byPosition).map(({ id }) => id);
	if (loose.length > 0) blocks.push(blockOf({ name: page.name, lineIds: loose }));
	return blocks.filter((block) => block.lines.length > 0 || (isPicture(block) && block.rect));
}

/** Where a block is: its own rectangle, or the one around its lines; null when neither is known. */
export function blockRect(block: WrittenBlock): Rect | null {
	return block.rect ?? boundsOf(block.lines.flatMap(({ place }) => (place ? [place.rect] : [])));
}

/** A scan with the page on it, for the formats that say where on the picture the text stands. */
export interface OnScan {
	/** The scan's size. */
	size: Size;
	/** Where the page lies on it. */
	area: Rect;
	/** How far the page has to be turned clockwise to stand upright. */
	turn: Turn;
	blocks: WrittenBlock[];
}

export function onScan(page: Page, options?: BlockOptions): OnScan {
	const blocks = writtenBlocks(page, options);
	const { part } = page;
	if (!part) {
		const size = pageSize(page, blocks);
		return { size, area: { x: 0, y: 0, w: size.width, h: size.height }, turn: 0, blocks };
	}
	const rounded = (rect: Rect): Rect => within(scanRect(part, rect), part.scan);
	return {
		size: part.scan,
		area: within(part.rect, part.scan),
		turn: part.turn,
		blocks: blocks.map((block) => ({
			...block,
			rect: block.rect && rounded(block.rect),
			lines: block.lines.map((line) => ({
				...line,
				place: line.place && {
					...line.place,
					rect: rounded(line.place.rect),
					polygon: line.place.polygon?.map((at) => scanPoint(part, at)) ?? null,
					baseline: line.place.baseline?.map((at) => scanPoint(part, at)),
				},
			})),
		})),
	};
}

/** The page's size, or where it is not known the smallest one that holds everything on it. */
export function pageSize(page: Page, blocks: readonly WrittenBlock[]): Size {
	if (page.imageSize) return page.imageSize;
	const all = boundsOf(
		blocks.flatMap((block) => [
			...(block.rect ? [block.rect] : []),
			...block.lines.flatMap(({ place }) => (place ? [place.rect] : [])),
		]),
	);
	return all ? { width: all.x + all.w, height: all.y + all.h } : { width: 0, height: 0 };
}

/** The models that read the blocks, each once. */
export const modelsOf = (blocks: readonly WrittenBlock[]): string[] => [
	...new Set(blocks.flatMap(({ model }) => (model ? [model] : []))),
];

export const blockText = (block: WrittenBlock): string =>
	block.lines.map(({ text }) => text).join('\n');

/** A table's rows with their cells, every row as long as the longest; null for a block that is none. */
export function tableRows(texts: readonly string[]): string[][] | null {
	const rows = texts.map((text) => text.split('\t'));
	const columns = Math.max(0, ...rows.map((row) => row.length));
	if (columns < 2) return null;
	return rows.map((row) => [...row, ...Array<string>(columns - row.length).fill('')]);
}

/** Which cell of its row each word stands in, for a line that is a row of a table; words are what white space divides. */
export const cellOfWords = (text: string): number[] =>
	text.split('\t').flatMap((cell, i) => (cell.match(/\S+/g) ?? []).map(() => i));

/** The table a block is, or null. */
export const blockRows = (block: WrittenBlock): string[][] | null =>
	tableRows(block.lines.map(({ text }) => text));
