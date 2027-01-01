/**
 * Notes in the margin whose lines the page reader wrote in between those of the text, set apart by where their words
 * stand. A heading, or the name of the one who speaks, comes before the paragraph it stands beside; words that were added
 * to the text come after it. No word is changed and none is lost.
 *
 * The rule is that of the model's authors (`serving/margin_notes.py` and `paragraphs.py` in its repository). It is made
 * for running text: in a table everything stands beside something, so a page with many figures is left as it is.
 */
import { classKey, isPictureKind } from './blocks.ts';
import { boundsOf, type Line, type LineGroup, type Page, type Rect } from './page.ts';

/** Kinds of region, beside a picture, whose lines are neither the text nor a note beside it. */
const NO_TEXT = ['table', 'page-header', 'page-footer'];
/** A page with fewer lines has no column to stand beside. */
const FEWEST_LINES = 8;
/** A line of the column is at least so wide, of the width that nine lines in ten keep under. */
const LONG = 0.6;
/** So many of a line's letters stand beside the column. */
const BESIDE = 0.5;
/** Distances from line to line: at most so far apart are two lines of one note, and a line and the one beside it. */
const GAP = 1.5;
/** A line beside another shares less of its own width with it. */
const OVER = 0.75;
/** Distances from line to line: so far below the line that it belongs to is a note seen. */
const LOWER = 0.25;
/** With more figures among a page's letters it is a list of amounts or of dates. */
const MOST_FIGURES = 0.03;
/** With more of a page's lines in its notes it is no column with a margin: two texts stand side by side. */
const MOST_NOTED = 0.25;
/** A note with fewer letters is a sign, or the beginning of a line that was taken for one. */
const FEWEST_LETTERS = 8;

/** Shares of the column's width: free space that ends a paragraph, how near the edge its last line begins, an indent. */
const FREE = 0.1;
const EDGE = 0.2;
const INDENT = 0.06;
/** Distances from line to line: a line less far below another stands beside it. */
const LEVEL = 0.5;
const STOPS = /\.[^\p{L}\p{N}]*$/u;
const GOES_ON = /^[^\p{L}\p{N}]*[a-zåäö]/u;
const IS_BROKEN = /[¬=-]\s*$/;
/** "S. D.", "§ 4" and the like begin a matter. "§ 4" is read as "SS 4" at times. */
const MATTER = /^[^\p{L}\p{N}]*(?:[Ss][.:;] ?[Dd][.:;]|§|SS[.:]? ?\d|[Ss]amma [Dd]ag|Dito dag)/u;
const NUMBER = /^[^\p{L}\p{N}]*\d[\d\s.:/]*[\p{L}\p{N}]?[^\p{L}\p{N}]*$/u;
/** Herr, Greve, Baron, Riks-: the names in the margin of minutes begin so. */
const TITLE = /^[^\p{L}\p{N}]*(?:[Hh]r?|Herr?|Gh?r|Greff?|Gre|Ger|Eh?r|[BGR])(?:[.:] ?| )[A-ZÅÄÖ]/u;
const SMALL_LETTERS = /^[^\p{L}\p{N}]*[a-zåäö]{2}/u;
const WORDS_ONLY = /^\P{N}*\p{L}{3}\P{N}*$/u;
/** Letters: a longer note is an addition to the text. */
const LONGEST_HEADING = 65;

/** How far below a line a note may begin and still belong to it, in distances from line to line; less than 0: above it. */
type Reach = readonly [number, number];
const BESIDE_LINE: Reach = [-0.9, 0.9];
const BESIDE_FIRST_LINE: Reach = [-1.3, 0.9];
const BESIDE_MATTER: Reach = [-1.3, 3.3];
const BESIDE_SENTENCE: Reach = [0, 2.5];
const BESIDE_SPEECH: Reach = [-0.7, 1.4];

/** A line with a word whose place is known. */
interface Placed {
	line: Line;
	group: LineGroup;
	/** The middle of each word, and how many letters it has. */
	words: { middle: number; letters: number }[];
	left: number;
	right: number;
	top: number;
	bottom: number;
	/** How far down the page it stands. */
	height: number;
}
interface Column {
	left: number;
	right: number;
	width: number;
	/** How far it is from line to line. */
	step: number;
	lines: Placed[];
}
type Side = 'left' | 'right';
interface Note {
	side: Side;
	/** In the order in which they were written. */
	lines: Placed[];
}

/** A region as it is afterwards: one that was there, a part of it, or a note that was taken out of it. */
export interface RegionPart {
	from: LineGroup;
	lineIds: number[];
	rect: Rect | undefined;
	isNote: boolean;
}

const quantile = (values: readonly number[], share: number): number => {
	const sorted = values.toSorted((a, b) => a - b);
	const at = share * (sorted.length - 1);
	const below = sorted[Math.floor(at)]!;
	return below + (sorted[Math.ceil(at)]! - below) * (at % 1);
};
const median = (values: readonly number[]): number => quantile(values, 0.5);
const count = (text: string, what: RegExp): number => text.match(what)?.length ?? 0;
const lettersOf = (lines: readonly Placed[]): number =>
	lines.reduce((sum, { line }) => sum + count(line.text, /\p{L}/gu), 0);

function placedLines({ groups, lines }: Pick<Page, 'groups' | 'lines'>): Placed[] {
	const byId = new Map(lines.map((line) => [line.id, line]));
	return groups.flatMap((group) => {
		const kind = classKey(group.blockClass);
		if (NO_TEXT.includes(kind) || isPictureKind(kind)) return [];
		return group.lineIds.flatMap((id): Placed[] => {
			const line = byId.get(id);
			const words = line?.words?.filter(({ bbox }) => bbox.w > 0) ?? [];
			if (!line || words.length === 0) return [];
			const top = median(words.map(({ bbox }) => bbox.y));
			const bottom = median(words.map(({ bbox }) => bbox.y + bbox.h));
			return [
				{
					line,
					group,
					words: words.map(({ text, bbox }) => ({
						middle: bbox.x + bbox.w / 2,
						letters: text.length,
					})),
					left: Math.min(...words.map(({ bbox }) => bbox.x)),
					right: Math.max(...words.map(({ bbox }) => bbox.x + bbox.w)),
					top,
					bottom,
					height: (top + bottom) / 2,
				},
			];
		});
	});
}

/** The column that the long lines stand in: it reaches as far as most of them do. */
function columnOf(placed: readonly Placed[]): Column | null {
	if (placed.length < FEWEST_LINES) return null;
	const long =
		LONG *
		quantile(
			placed.map(({ left, right }) => right - left),
			0.9,
		);
	const lines = placed.filter(({ left, right }) => right - left >= long);
	const left = median(lines.map((line) => line.left));
	const right = median(lines.map((line) => line.right));
	const heights = [...new Set(lines.map(({ height }) => height))].sort((a, b) => a - b);
	const steps = heights.slice(1).map((height, i) => height - heights[i]!);
	const step = median(steps.length > 0 ? steps : lines.map(({ top, bottom }) => bottom - top));
	return right > left && step > 0 ? { left, right, width: right - left, step, lines } : null;
}

/** The side of the column on which most letters of a line stand. The box of a word may be elsewhere on the page. */
function sideOf({ words }: Placed, { left, right }: Column): Side | null {
	const lettersWhere = (is: (middle: number) => boolean) =>
		words.reduce((sum, { middle, letters }) => sum + (is(middle) ? letters : 0), 0);
	const half = BESIDE * lettersWhere(() => true);
	if (lettersWhere((middle) => middle < left) >= half) return 'left';
	return lettersWhere((middle) => middle > right) >= half ? 'right' : null;
}

/** Whether a long line of the column stands at this one's height, and not over it: a signature has none beside it. */
const isBeside = (line: Placed, { lines, step }: Column): boolean =>
	lines.some((long) => {
		const shared = Math.min(line.right, long.right) - Math.max(line.left, long.left);
		const isNear = Math.abs(long.height - line.height) <= GAP * step;
		return isNear && shared < OVER * (line.right - line.left);
	});

/** The lines in runs: each begins where `isApart` says so of a line and the one before it. */
function runsOf<T>(lines: readonly T[], isApart: (line: T, before: T) => boolean): T[][] {
	const runs: T[][] = [];
	lines.forEach((line, i) => {
		if (i === 0 || isApart(line, lines[i - 1]!)) runs.push([]);
		runs.at(-1)!.push(line);
	});
	return runs;
}

/**
 * The notes, from top to bottom. A number alone belongs to the line it stands before, and a single line in small letters,
 * or with half a word at its end, may as well be the end of a line that ran into the margin.
 */
function notesOf(placed: readonly Placed[], column: Column): Note[] {
	const sides = new Map(placed.map((line) => [line, sideOf(line, column)]));
	const inText = new Set(placed.filter((line) => !sides.get(line)).map(({ group }) => group));
	const notes = (['left', 'right'] as const).flatMap((side) => {
		const beside = placed.filter((line) => sides.get(line) === side);
		beside.sort((a, b) => a.height - b.height);
		return runsOf(beside, (line, { height }) => line.height - height > GAP * column.step)
			.filter((run) => {
				const [{ line, group }] = run as [Placed];
				const mayGoOn = GOES_ON.test(line.text) || IS_BROKEN.test(line.text);
				const isLooseEnd = run.length === 1 && inText.has(group) && mayGoOn;
				const hasWords = run.some((one) => WORDS_ONLY.test(one.line.text));
				return hasWords && !isLooseEnd && run.some((one) => isBeside(one, column));
			})
			.flatMap((run) =>
				// Where the name of the next who speaks begins, another note does.
				runsOf(
					run,
					({ line }, before) => TITLE.test(line.text) && !IS_BROKEN.test(before.line.text),
				),
			)
			.map((lines) => ({ side, lines }));
	});
	const order = new Map(placed.map((line, i) => [line, i]));
	for (const { lines } of notes) lines.sort((a, b) => order.get(a)! - order.get(b)!);
	return notes.sort((a, b) => topOf(a) - topOf(b));
}
const topOf = ({ lines }: Note): number => Math.min(...lines.map(({ height }) => height));

/** A number alone beside the column, a page's or a reference: no line of any paragraph. */
function isMarginNumber({ line, left, right }: Placed, column: Column): boolean {
	const reach = INDENT * column.width;
	const isOutside = right < column.left + reach || left > column.right - reach;
	return isOutside && NUMBER.test(line.text);
}

/** Whether a paragraph ends between two lines of the text. */
function endsBetween(line: Placed, next: Placed, { left, right, width, step }: Column): boolean {
	const distance = next.height - line.height;
	if (line.group !== next.group) return true;
	if (distance < LEVEL * step) return false;
	if (MATTER.test(next.line.text)) return true;
	if (!STOPS.test(line.line.text) || NUMBER.test(line.line.text)) return false;
	const hasFreeSpace =
		Math.abs(line.left - left) < EDGE * width && line.right < right - FREE * width;
	return hasFreeSpace || distance > GAP * step || next.left > left + INDENT * width;
}

/** For each note the place in the text of the line that it is read before; as many as there are lines for its end. */
function placesOf(notes: readonly Note[], text: readonly Placed[], column: Column): number[] {
	const all = text.map((_, at) => at);
	const firsts = all.filter((at) => at === 0 || endsBetween(text[at - 1]!, text[at]!, column));
	const textAt = (at: number): string => text[at]!.line.text;
	/** The line before it ends early, as the last one of a speech does. */
	const isAfterShortLine = (at: number): boolean => {
		const before = text[at - 1];
		return (
			!!before &&
			before.left < column.left + column.width / 2 &&
			before.right < column.right - FREE * column.width
		);
	};

	const beside = notes.map((note): number | null => {
		const top = topOf(note) - LOWER * column.step;
		const below = text.map(({ height }) => (top - height) / column.step);
		const within = ([from, to]: Reach, places: readonly number[] = all) =>
			places.filter((at) => from < below[at]! && below[at]! < to);
		const nearest = (...choices: number[][]): number =>
			(choices.find(({ length }) => length > 0) ?? all).reduce((best, at) =>
				Math.abs(below[at]!) < Math.abs(below[best]!) ? at : best,
			);

		const [{ line }] = note.lines as [Placed];
		if (TITLE.test(line.text)) return nearest(within(BESIDE_SPEECH).filter(isAfterShortLine));
		const matters = within(BESIDE_MATTER).filter((at) => MATTER.test(textAt(at)));
		const begins = [...within(BESIDE_FIRST_LINE, firsts), ...matters];
		if (begins.length > 0) return nearest(begins);
		const length = note.lines.reduce((sum, one) => sum + one.line.text.length, 0);
		if (SMALL_LETTERS.test(line.text) || length > LONGEST_HEADING) return null;
		const starts = all.filter((at) => at === 0 || !GOES_ON.test(textAt(at)));
		return nearest(
			within(BESIDE_LINE, starts).filter((at) => at === 0 || !IS_BROKEN.test(textAt(at - 1))),
			within(BESIDE_SENTENCE, starts).filter((at) => at > 0 && STOPS.test(textAt(at - 1))),
		);
	});

	const begins = [...firsts, ...beside.filter((at) => at !== null)];
	return beside.map((at, i) => {
		if (at !== null) return at;
		const top = topOf(notes[i]!);
		const away = (place: number) => Math.abs(text[place]!.height - top);
		const nearest = all.reduce((best, place) => (away(place) < away(best) ? place : best));
		return Math.min(text.length, ...begins.filter((begin) => begin > nearest));
	});
}

const edges = (lines: readonly Placed[]): Rect =>
	boundsOf(
		lines.map(({ left: x, right, top: y, bottom }) => ({ x, y, w: right - x, h: bottom - y })),
	)!;

/** As much of a box as lies between two edges, or on one of them. */
function between(rect: Rect, from: number, to: number): Rect {
	const x = Math.min(Math.max(rect.x, from), to);
	return { ...rect, x, w: Math.max(1, Math.min(rect.x + rect.w, to) - x) };
}

/**
 * The page's regions with the notes in its margin apart, or null where all can stay as it is. A region in which a note
 * belongs between two paragraphs becomes two. A note that the model gave as a region of its own is none of these.
 */
export function notesApart(page: Pick<Page, 'groups' | 'lines'>): RegionPart[] | null {
	const placed = placedLines(page);
	const all = placed.map(({ line }) => line.text).join('\n');
	const [figures, letters] = [count(all, /\p{N}/gu), count(all, /\p{L}/gu)];
	if (figures > MOST_FIGURES * (figures + letters)) return null;
	const column = columnOf(placed);
	if (!column) return null;

	const found = notesOf(placed, column);
	const inNotes = new Set(found.flatMap(({ lines }) => lines));
	if (inNotes.size > MOST_NOTED * placed.length) return null;
	const text = placed.filter((line) => !inNotes.has(line) && !isMarginNumber(line, column));
	const inText = new Set(text.map(({ group }) => group));
	const notes = found.filter(
		({ lines }) =>
			lettersOf(lines) >= FEWEST_LETTERS && lines.some(({ group }) => inText.has(group)),
	);
	if (notes.length === 0) return null;

	const places = placesOf(notes, text, column);
	const taken = new Map(
		notes.flatMap(({ side, lines }) => lines.map(({ line }) => [line.id, side])),
	);
	const placedById = new Map(placed.map((line) => [line.line.id, line]));
	/** The notes that are read before a line, by its id, and those after the last line of the text. */
	const before = Map.groupBy(
		notes.map((note, i) => ({ note, id: text.at(places[i]!)?.line.id })),
		({ id }) => id,
	);
	const partsOf = (id?: number): RegionPart[] =>
		(before.get(id) ?? []).map(({ note: { side, lines } }) => {
			const rect = edges(lines);
			return {
				from: lines[0]!.group,
				lineIds: lines.map(({ line }) => line.id),
				// The box of a word may reach into the column.
				rect:
					side === 'left'
						? between(rect, -Infinity, Math.max(column.left, rect.x + 1))
						: between(rect, Math.min(column.right, rect.x + rect.w - 1), Infinity),
				isNote: true,
			};
		});

	const last = text.at(-1)!.group;
	return page.groups.flatMap((group): RegionPart[] => {
		const kept = group.lineIds.filter((id) => !taken.has(id));
		const isCut = kept.length < group.lineIds.length;
		const pieces = runsOf(kept, (id) => before.has(id));
		const parts = pieces.flatMap((lineIds, i): RegionPart[] => {
			const lines = lineIds.flatMap((id) => placedById.get(id) ?? []);
			let rect = group.rect;
			if (rect && isCut && lines.length > 0) {
				const sides = new Set(group.lineIds.map((id) => taken.get(id)));
				rect = between(
					rect,
					sides.has('left') ? column.left : -Infinity,
					sides.has('right') ? column.right : Infinity,
				);
			}
			if (rect && pieces.length > 1 && lines.length > 0) {
				const { y, h } = edges(lines);
				const top = i === 0 ? rect.y : Math.max(rect.y, y);
				const bottom = i === pieces.length - 1 ? rect.y + rect.h : Math.min(rect.y + rect.h, y + h);
				rect = { ...rect, y: top, h: Math.max(1, bottom - top) };
			}
			return [...partsOf(lineIds[0]), { from: group, lineIds, rect, isNote: false }];
		});
		// A region without lines, such as a picture, stays; one whose lines are all in notes goes.
		if (group.lineIds.length === 0)
			parts.push({ from: group, lineIds: [], rect: group.rect, isNote: false });
		return group === last ? [...parts, ...partsOf()] : parts;
	});
}
