/**
 * Where each word of a page stands, taken from the page's ink. A model says at most about where it looked for a word,
 * and a line detector only where the line is; the ink says where the words begin and end.
 */
import { boundsOf, shareOf } from '@ra-atr/document';
import type { Point, Rect, Room } from '@ra-atr/document';
import { lettersOf } from './align.ts';
import { divide, type Part } from './divide.ts';
import { placeRows, type Block, type Row } from './hand.ts';
import { groundsIn, inkOf, isLight, PITCH_PX, type Gray, type Ink, type Table } from './ink.ts';
import { rowsByLooks } from './looks.ts';
import { pitchOfBlock, pitchOfRow, rowsIn, slopeOfRows } from './rows.ts';
import { allOf, inTurn, type Steps } from './steps.ts';
import { median, type Strip } from './strip.ts';
import { rowsOfTable, type CellWord } from './table.ts';

/** A line whose words are to be placed, in pixels of the page. */
export interface LineToPlace {
	readonly words: readonly string[];
	/** Round the line, as a detector drew it. */
	readonly outline?: readonly Point[];
	/** For a line without an outline: about where each word is; null for one that nothing is known of. */
	readonly near?: readonly (Rect | null)[];
	/** For a line of whose words nothing is known: the room that it stands in. */
	readonly about?: Room;
	/** The block it lies in. */
	readonly block?: Block;
	/** In a table: the column that each word stands in. */
	readonly columns?: readonly number[];
}

/** Each word's box; null for a word that has no place. */
export const placeOnPage = (page: Gray, lines: readonly LineToPlace[]): (Rect | null)[][] =>
	allOf(placing(page, lines));

/** The same with pauses in between, for whoever has no worker for it: on a full page it takes a second or two. */
export const placeInTurn = (
	page: Gray,
	lines: readonly LineToPlace[],
	pause: () => Promise<unknown>,
): Promise<(Rect | null)[][]> => inTurn(placing(page, lines), pause);

/** Rows whose distances differ by less than this factor share an ink: it takes long to work out. */
const SHARED = 1.15;

function* placing(page: Gray, lines: readonly LineToPlace[]): Steps<(Rect | null)[][]> {
	const known = lines.map(withinBlock);
	const light = groundsOf(page, known).filter((rect) => isLight(page, rect));
	const tables = tablesOf(known);
	yield;
	const inks = new Map<number, Ink>();
	const inkAt = (pitch: number) => {
		// Under the first the page is at its own size.
		const step = Math.max(0, Math.round(Math.log(pitch / PITCH_PX) / Math.log(SHARED)));
		const ink = inks.get(step) ?? inkOf(page, PITCH_PX * SHARED ** step, light, tables);
		inks.set(step, ink);
		return ink;
	};
	const out = lines.map(({ words }): (Rect | null)[] => words.map(() => null));
	/** How much of a word stands in its box: one that goes on in the next row is shown where most of it is. */
	const held = lines.map(({ words }) => words.map(() => 0));
	for (const rows of bySize(yield* rowsOf(known, inkAt))) {
		const placed = yield* placeRows(rows, inkAt);
		placed.forEach((boxes, i) =>
			boxes.forEach((box, k) => {
				const { line, word, share } = rows[i]!.words[k]!;
				if (box && share > held[line]![word]!) [out[line]![word], held[line]![word]] = [box, share];
			}),
		);
	}
	return out;
}

/** For names and numbers a reader of print often looks somewhere else altogether: that says nothing of their place. */
function withinBlock(line: LineToPlace): LineToPlace {
	if (!line.block) return line;
	const { x, y, w, h } = line.block.rect;
	const near = line.near?.map((rect) => {
		if (!rect) return null;
		const [across, down] = [rect.x + rect.h, rect.y + rect.h / 2];
		const isIn =
			across >= x - 2 * rect.h &&
			across <= x + w + 2 * rect.h &&
			down >= y - rect.h &&
			down <= y + h + rect.h;
		return isIn ? rect : null;
	});
	return near?.some(Boolean) ? { ...line, near } : line;
}

/** What the lines are written on: each block, and each line outside of one. */
function groundsOf(page: Gray, lines: readonly LineToPlace[]): Rect[] {
	const blocks = new Map(lines.flatMap(({ block }) => (block ? [[block.id, block]] : [])));
	const others = lines.flatMap(({ block, outline = [] }) => {
		const bounds = block ? null : boundsOf(outline.map(({ x, y }) => ({ x, y, w: 0, h: 0 })));
		return bounds ? [bounds] : [];
	});
	const inBlocks = [...blocks.values()].flatMap(({ rect, table }) =>
		table ? groundsIn(page, rect) : [rect],
	);
	return [...inBlocks, ...others];
}

/** The tables among the blocks. */
function tablesOf(lines: readonly LineToPlace[]): Table[] {
	const tables = new Map<string, { block: Block; words: string[] }>();
	for (const { block, words } of lines) {
		if (!block?.table) continue;
		const before = tables.get(block.id)?.words ?? [];
		tables.set(block.id, { block, words: [...before, ...words] });
	}
	return [...tables.values()].map(({ block, words }) => {
		return { rect: block.rect, pitch: pitchOfTable(block, words) };
	});
}

/** The most that a table's rows of writing are thought to be apart: a cell may run over several of them. */
const pitchOfTable = ({ rect, lines }: Block, words: readonly string[]) =>
	Math.min(rect.h / lines, pitchOfBlock(rect, lettersIn(words)));

/** The rows of writing that the lines stand on; none for a line that nothing is known of. */
function* rowsOf(lines: readonly LineToPlace[], inkAt: (pitch: number) => Ink): Steps<Row[]> {
	const found = yield* rowsOfBlocks(lines, inkAt);
	const done = lines.map(() => new Set<number>());
	for (const { words } of found) for (const { line, word } of words) done[line]!.add(word);
	const thought = lines.flatMap(({ words, near, ...line }, i): Row[] => {
		const left = [...words.keys()].filter((word) => !done[i]!.has(word));
		const place = placeOf({
			...line,
			words: left.map((k) => words[k]!),
			near: near && left.map((k) => near[k]!),
		});
		if (left.length === 0 || !place) return [];
		return [
			{
				words: left.map((word) => {
					return { text: words[word]!, near: near?.[word] ?? null, line: i, word, share: 1 };
				}),
				outline: line.outline,
				about: line.about,
				block: line.block,
				...place,
			},
		];
	});
	return [...found, ...thought];
}

/** An outline is higher than the line's share of the page. */
const OF_OUTLINE = 0.8;

/** What is known of where a line runs; null for nothing. */
function placeOf({
	words,
	outline,
	near = [],
	about,
	block,
}: LineToPlace): Pick<Row, 'y' | 'from' | 'to' | 'high'> | null {
	const known = outline
		? outline.map(({ x, y }) => ({ x, y, w: 0, h: 0 }))
		: [about && shareOf(about), ...near].filter((rect) => !!rect);
	const bounds = boundsOf(known);
	if (!bounds) return null;
	if (outline) {
		const [from, to] = [bounds.x, bounds.x + bounds.w];
		const high = Math.max(1, bounds.h * OF_OUTLINE);
		return { y: bounds.y + bounds.h / 2, from, to, high };
	}
	const isAlone = block?.lines === 1 && !block.table;
	const high = isAlone
		? pitchOfRow(block.rect, lettersIn(words))
		: block
			? block.rect.h / block.lines
			: (about?.high ?? median(known.map(({ h }) => h)));
	return { ...runOf(known), high };
}

/** Where a row runs whose words were looked for there. */
function runOf(near: readonly Rect[]): Pick<Row, 'y' | 'from' | 'to'> {
	const { x, w } = boundsOf(near)!;
	return { y: median(near.map(({ y, h }) => y + h / 2)), from: x, to: x + w };
}

/** The letters of words, the space after each counted as one. */
const lettersIn = (words: readonly string[]) =>
	words.reduce((sum, word) => sum + lettersOf(word) + 1, 0);

/** A block has more rows than lines of text where it is so much higher than that many rows of its letters. */
const HIGHER = 1.4;

/**
 * The rows that were found on the ink of blocks, with the words divided among them: where a model wrote several rows as
 * one line, and wherever it is clearer from the ink than from the model where a row runs.
 */
function* rowsOfBlocks(lines: readonly LineToPlace[], inkAt: (pitch: number) => Ink): Steps<Row[]> {
	const asked = blocksOf(lines).flatMap(({ block, words }) => {
		const texts = words.map(({ text }) => text);
		if (block.table) return [{ block, words, wraps: false, pitch: pitchOfTable(block, texts) }];
		const pitch = pitchOfBlock(block.rect, lettersIn(texts));
		const wraps = block.rect.h > HIGHER * block.lines * pitch;
		if (!wraps && block.lines < 2) return [];
		return [{ block, words, wraps, pitch: wraps ? pitch : block.rect.h / block.lines }];
	});
	if (asked.length === 0) return [];

	const ink = inkAt(median(asked.map(({ pitch }) => pitch)));
	const { scale } = ink;
	const onInk = ({ x, y, w, h }: Rect) => {
		return { x: x * scale, y: y * scale, w: w * scale, h: h * scale };
	};
	const slope = yield* slopeOfRows(
		ink,
		asked.map(({ block }) => onInk(block.rect)),
	);
	const found: Row[] = [];
	for (const { block, words, wraps, pitch } of asked) {
		yield;
		const rowOf = (parts: readonly Part[], strip: Strip, high: number): Row => {
			return {
				words: parts.map(({ word, text, share, first }) => {
					return { ...words[word]!, text, share, near: first ? words[word]!.near : null };
				}),
				block,
				strip,
				y: strip.mid,
				from: strip.from,
				to: strip.to,
				high,
			};
		};
		if (block.table) {
			const { rows, clear } = yield* rowsOfTable(block.rect, words, pitch, inkAt, slope);
			if (clear) found.push(...rows.map(({ parts, strip, size }) => rowOf(parts, strip, size)));
			else found.push(...rowsOfCells(block, words, pitch));
			continue;
		}
		const { strips, apart, clear } = rowsIn(ink, onInk(block.rect), pitch * scale, slope);
		if (!wraps && (!clear || strips.length < block.lines)) continue;
		const divided = divide(
			words.map(({ text, near, word }) => {
				return { text, near: near && onInk(near), begins: word === 0 };
			}),
			strips,
			apart,
		);
		strips.forEach(({ from, to, mid, slope }, r) => {
			const strip = { from: from / scale, to: to / scale, mid: mid / scale, slope };
			if (divided?.rows[r]!.length) found.push(rowOf(divided.rows[r], strip, apart / scale));
		});
	}
	return found;
}

/** A word of a block: which word of which line it is, and its column if the block is a table. */
interface BlockWord extends CellWord {
	readonly word: number;
}

/** The rows of a table that has no white between them. */
function rowsOfCells(block: Block, words: readonly BlockWord[], pitch: number): Row[] {
	const cells = Map.groupBy(words, ({ line, column }) => `${line} ${column}`);
	const rows = [...cells.values()].flatMap((cell) => rowsByLooks(cell, pitch));
	return rows.flatMap((of) => {
		const near = of.flatMap(({ near }) => near ?? []);
		if (near.length === 0) return [];
		return [
			{ words: of.map((word) => ({ ...word, share: 1 })), block, ...runOf(near), high: pitch },
		];
	});
}

/** The blocks with the words of those of their lines that something is known of. */
function blocksOf(lines: readonly LineToPlace[]) {
	const blocks = new Map<string, { block: Block; of: number[] }>();
	lines.forEach(({ block, words }, i) => {
		if (!block || words.length === 0) return;
		const { of } = blocks.get(block.id) ?? { of: [] };
		blocks.set(block.id, { block, of: [...of, i] });
	});
	return [...blocks.values()].map(({ block, of }) => ({
		block,
		words: of.flatMap((line): BlockWord[] => {
			const { words, near, columns } = lines[line]!;
			return words.map((text, word) => {
				return { text, near: near?.[word] ?? null, line, word, column: columns?.[word] ?? 0 };
			});
		}),
	}));
}

/** Rows whose heights differ by less than this factor are one hand's, in one size. */
const LIKE = 1.4;

/** The rows by the size they are written in, the one of most words first. */
function bySize(rows: readonly Row[]): Row[][] {
	// How high an outline is says more of its line's long letters than of the size.
	const isLike = (a: Row, b: Row) =>
		a === b || (a.outline && b.outline) || Math.abs(Math.log(a.high / b.high)) < Math.log(LIKE);
	const wordsIn = (of: readonly Row[]) => of.reduce((sum, { words }) => sum + words.length, 0);
	const out: Row[][] = [];
	for (let left = rows; left.length > 0;) {
		const most = left
			.map((row) => left.filter((other) => isLike(row, other)))
			.reduce((best, of) => (wordsIn(of) > wordsIn(best) ? of : best));
		out.push(most);
		const taken = new Set(most);
		left = left.filter((row) => !taken.has(row));
	}
	return out;
}
