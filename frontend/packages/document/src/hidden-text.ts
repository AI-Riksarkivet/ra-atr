/**
 * Where the unseen text of a searchable PDF lies on its page.
 *
 * Words whose places are known lie there, and a search marks the word itself. Of other lines the place is known, or only
 * that of their block: a page reader gives one rectangle for all of it. Its text is laid over that the way writing fills
 * it, and a search marks about the right row. Text that nobody knows the place of is laid over the whole page, in its
 * order, to be found and copied all the same.
 */
import {
	blockRect,
	blockRows,
	isRead,
	writtenBlocks,
	type WrittenBlock,
	type WrittenLine,
} from './blocks.ts';
import { boundsOf, type Line, type Page, type Rect, type Size } from './page.ts';
import { wordRanges } from './search.ts';

export interface LaidText {
	text: string;
	box: Rect;
}

/*
 * What the programs that show a PDF need to tell letters and words apart, beside the height of the writing. On 142
 * printed pages half as much and twice as much do as well.
 */
/** Letters that stand closer may be taken for one. */
const NARROWEST = 0.15;
/** A blank that is narrower may be taken for none. */
const BLANK = 0.1;

const middle = ({ y, h }: Rect): number => y + h / 2;
const isOnRow = (a: Rect, b: Rect): boolean =>
	Math.abs(middle(a) - middle(b)) < Math.min(a.h, b.h) / 2;

/** The least width that the text can be written in. */
const least = ({ text, box }: LaidText): number => NARROWEST * text.length * box.h;
/** Where a word has to end for a blank before the next one on its row. */
const endBefore = (next: Rect, { h }: Rect): number => next.x - BLANK * h;

/**
 * The words of a line where they stand; none where that is not known of most of them. A word without a place is written
 * together with the one before it, and so is one that stands too near to it.
 */
function inPlace(line: Line, width: number): LaidText[] {
	const { text, words = [], placed } = line;
	const boxes = words.map(({ bbox }) => (bbox.w > 0 ? bbox : null));
	if (!placed || boxes.filter(Boolean).length < words.length / 2) return [];

	const laid: LaidText[] = [];
	let first = '';
	for (const [i, range] of wordRanges(line).entries()) {
		const word = text.slice(...range);
		const box = boxes[i];
		const last = laid.at(-1);
		if (!last) {
			first += first ? ` ${word}` : word;
			if (box) laid.push({ text: first, box });
		} else if (!box) last.text += ` ${word}`;
		else if (isOnRow(last.box, box) && last.box.x + least(last) > endBefore(box, last.box)) {
			last.text += ` ${word}`;
			last.box = boundsOf([last.box, box]) ?? box;
		} else laid.push({ text: word, box });
	}
	// None reaches into the next one on its row, nor over the edge of the page.
	return laid.map((one, i) => {
		const { box } = one;
		const next = laid[i + 1]?.box;
		const end = next && isOnRow(box, next) ? endBefore(next, box) : width;
		const x = Math.min(box.x, end - least(one));
		return { ...one, box: { ...box, x, w: Math.min(Math.max(box.w, least(one)), end - x) } };
	});
}

/*
 * The three were measured on 142 printed pages whose words have a known place, and on 2,810 handwritten lines, which
 * are not to be broken.
 */
/** How wide a letter is, beside the distance from one row of writing to the next. */
const LETTER = 0.36;
/** A line with up to this many times the letters that fit its row is one that is written densely. */
const DENSE = 1.8;
/** A row with less than this share of the letters in the fullest one ends before the edge. */
const SHORT = 0.7;
/** Letters that would fit between two columns of a table. */
const GAP = 2;

/** The words of a line in rows of at most `most` letters. */
function broken(line: string, most: number): string[] {
	const rows: string[] = [];
	for (const word of line.split(' ')) {
		const row = rows.at(-1);
		if (row !== undefined && row.length + 1 + word.length <= most)
			rows[rows.length - 1] = `${row} ${word}`;
		else rows.push(word);
	}
	return rows;
}

/**
 * Lines one below the other, together as high as their box: the rows of each. Many models write a paragraph as one line:
 * it takes as many rows as letters of a usual shape would fill.
 */
function inRows(lines: readonly string[], box: Rect): LaidText[][] {
	let rows: string[][];
	let count = lines.length;
	do {
		// The letters that fit a row when so many share the box.
		const most = (box.w * count) / (LETTER * box.h);
		rows = lines.map((line) => (line.length > DENSE * most ? broken(line, most) : [line]));
	} while (rows.flat().length > count++);
	const all = rows.flat();
	const fullest = Math.max(...all.map((row) => row.length));
	const h = box.h / all.length;
	let at = 0;
	return rows.map((own) =>
		own.map((text) => {
			const share = text.length / fullest;
			const w = share < SHORT ? box.w * share : box.w;
			return { text, box: { x: box.x, y: box.y + at++ * h, w, h } };
		}),
	);
}

/** The cells of each row of a table, each column as wide as its longest text asks for. */
function inColumns(rows: readonly (readonly string[])[], box: Rect): LaidText[][] {
	const letters = (rows[0] ?? []).map(
		(_, c) => GAP + Math.max(...rows.map((row) => row[c]?.length ?? 0)),
	);
	const letter = box.w / letters.reduce((sum, n) => sum + n, 0);
	const h = box.h / rows.length;
	return rows.map((row, r) => {
		let x = box.x;
		return row.flatMap((text, c) => {
			const cell = { x, y: box.y + r * h, w: ((letters[c] ?? GAP) - GAP) * letter, h };
			x += (letters[c] ?? GAP) * letter;
			return text.trim() === '' ? [] : inRows([text], cell).flat();
		});
	});
}

const textOf = ({ text }: WrittenLine): string => text.replaceAll('\t', ' ');

/** Where the lines of a block would stand in its rectangle. */
function estimated(block: WrittenBlock, rect: Rect): LaidText[][] {
	const cells = blockRows(block);
	return cells ? inColumns(cells, rect) : inRows(block.lines.map(textOf), rect);
}

export function hiddenText(page: Page, { width, height }: Size): LaidText[] {
	const laid = new Map(page.lines.map((line) => [line.id, inPlace(line, width)]));
	/** For those of the lines that have no place yet. */
	const lay = (lines: readonly WrittenLine[], rows: readonly LaidText[][]) => {
		for (const [i, { id }] of lines.entries())
			if (laid.get(id)?.length === 0) laid.set(id, rows[i] ?? []);
	};

	const blocks = writtenBlocks(page);
	for (const block of blocks) {
		const { lines } = block;
		lay(
			lines,
			lines.map((line) => (line.place ? [{ text: textOf(line), box: line.place.rect }] : [])),
		);
		const rect = blockRect(block);
		if (rect) lay(lines, estimated(block, rect));
	}
	const lost = blocks.flatMap(({ lines }) =>
		lines.filter((line) => isRead(line) && laid.get(line.id)?.length === 0),
	);
	lay(lost, inRows(lost.map(textOf), { x: 0, y: 0, w: width, h: height }));
	return blocks.flatMap(({ lines }) => lines.flatMap(({ id }) => laid.get(id) ?? []));
}
