/**
 * Where the unseen text of a searchable PDF lies on its page.
 *
 * A line with a place of its own stands there. A page reader gives a rectangle for a whole block only, so the block's
 * text is laid over it the way writing fills one: what a search marks is about the right row, not the exact one.
 * Text that nobody knows the place of is laid over the whole page, in its order, to be found and copied all the same.
 */
import { blockRect, blockRows, writtenBlocks, type WrittenBlock } from './blocks.ts';
import type { Page, Rect, Size } from './page.ts';

export interface LaidText {
	text: string;
	box: Rect;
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
 * Lines one below the other, together as high as their box. Many models write a paragraph as one line: it takes as
 * many rows as letters of a usual shape would fill.
 */
function inRows(lines: readonly string[], box: Rect): LaidText[] {
	let rows: string[];
	let count = lines.length;
	do {
		// The letters that fit a row when so many share the box.
		const most = (box.w * count) / (LETTER * box.h);
		rows = lines.flatMap((line) => (line.length > DENSE * most ? broken(line, most) : line));
	} while (rows.length > count++);
	const fullest = Math.max(...rows.map((row) => row.length));
	const h = box.h / rows.length;
	return rows.map((text, i) => {
		const share = text.length / fullest;
		const w = share < SHORT ? box.w * share : box.w;
		return { text, box: { x: box.x, y: box.y + i * h, w, h } };
	});
}

/** The cells of a table, each column as wide as its longest text asks for. */
function inColumns(rows: readonly (readonly string[])[], box: Rect): LaidText[] {
	const letters = (rows[0] ?? []).map(
		(_, c) => GAP + Math.max(...rows.map((row) => row[c]?.length ?? 0)),
	);
	const letter = box.w / letters.reduce((sum, n) => sum + n, 0);
	const h = box.h / rows.length;
	return rows.flatMap((row, r) => {
		let x = box.x;
		return row.flatMap((text, c) => {
			const cell = { x, y: box.y + r * h, w: ((letters[c] ?? GAP) - GAP) * letter, h };
			x += (letters[c] ?? GAP) * letter;
			return text.trim() === '' ? [] : inRows([text], cell);
		});
	});
}

const textsOf = ({ lines }: WrittenBlock) => lines.map(({ text }) => text.replaceAll('\t', ' '));

export function hiddenText(page: Page, { width, height }: Size): LaidText[] {
	const blocks = writtenBlocks(page);
	const unplaced = blocks.filter((block) => !blockRect(block));
	return blocks.flatMap((block) => {
		const rect = blockRect(block);
		if (!rect) {
			// Those without a place share the page. They come where the first of them does.
			if (block !== unplaced[0]) return [];
			return inRows(unplaced.flatMap(textsOf), { x: 0, y: 0, w: width, h: height });
		}
		const own = block.lines.flatMap(({ text, place }) => (place ? { text, box: place.rect } : []));
		if (own.length === block.lines.length) return own;
		const cells = blockRows(block);
		return cells ? inColumns(cells, rect) : inRows(textsOf(block), rect);
	});
}
