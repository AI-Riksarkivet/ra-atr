/** Pages for the tests: words drawn on noisy paper as strokes a letter wide. */
import { expect } from 'vitest';
import type { Rect } from '@ra-atr/document';
import type { Gray } from './ink.ts';
import type { LineToPlace } from './page.ts';

export const TEXT = [
	'Protokoll hållet vid ordinarie sammanträde',
	'med Kongl. Maj:ts befallningshafvande i länet',
	'den 12 Januari 1882 närvarande ledamöter',
	'och uppå begäran af Lars Andersson i Berga',
	'beslöts att frågan till nästa möte bordlägges',
];
const [WIDTH, HEIGHT] = [1200, 700];
const LETTER = 20;

export interface Drawn {
	page: Gray;
	/** Each line's words and their boxes, and the line's outline. */
	lines: { words: string[]; boxes: Rect[]; outline: { x: number; y: number }[] }[];
}

interface Writing {
	readonly text?: readonly string[];
	/** Where its rows begin, each a little further on than the one before if that is not given. */
	readonly x?: number;
	/** The middle of its first row. */
	readonly y?: number;
	/** How much lower a line stands a pixel further on. */
	readonly slope?: number;
	/** A letter's width, which the rest of it goes by, and how far apart the rows are: 5 letters, as in a wide hand. */
	readonly letter?: number;
	readonly pitch?: number;
	/** Light, on a dark ground. */
	readonly light?: boolean;
	/** Every second letter reaches into the row under it, as in a hand. */
	readonly reaching?: boolean;
}

export function draw(...writings: Writing[]): Drawn {
	const data = new Uint8Array(WIDTH * HEIGHT);
	let seed = 7;
	for (let i = 0; i < data.length; i++) data[i] = 190 + ((seed = (seed * 16807) % 2147483647) % 25);
	for (const { text = TEXT, y = 80, letter = LETTER, pitch = 5 * letter, light } of writings) {
		if (!light) continue;
		const [from, to] = [y - pitch / 2, y + (text.length - 0.4) * pitch];
		for (let i = Math.round(from) * WIDTH; i < Math.round(to) * WIDTH; i++) data[i]! %= 160;
	}
	const lines = writings.flatMap(
		({
			text = TEXT,
			x: begin,
			y: first = 80,
			slope = 0,
			letter = LETTER,
			pitch = 5 * letter,
			light = false,
			reaching = false,
		}) => {
			const size = letter / LETTER;
			return text.map((line, n) => {
				const words = line.split(' ');
				const y = (x: number) => Math.round(first + n * pitch + slope * x);
				let x = begin ?? 60 + 15 * (n % 3);
				const boxes = words.map((word): Rect => {
					const from = x;
					for (const _ of word) {
						// Two uprights and the stroke that joins them: a small letter 34 pixels high.
						for (let i = 0; i < (LETTER - 3) * size; i++)
							for (let j = 0; j < 34 * size; j++) {
								const [a, b] = [i / size, j / size];
								if (a < 4 || (a > LETTER - 8 && a < LETTER - 4) || b > 29)
									data[(y(x) - Math.round(17 * size) + j) * WIDTH + x + i] = light ? 210 : 70;
							}
						x += letter;
					}
					for (let i = from; reaching && i < x; i += 2 * letter)
						for (let j = y(from); j < y(from) + pitch; j++)
							data.fill(70, j * WIDTH + i, j * WIDTH + i + 4 * size);
					const box = { x: from, y: y(from) - 20 * size, w: x - from - 3 * size, h: 40 * size };
					x += 1.2 * letter;
					return box;
				});
				const [left, right] = [40, x];
				const outline = [
					{ x: left, y: y(left) - 45 * size },
					{ x: right, y: y(right) - 45 * size },
					{ x: right, y: y(right) + 40 * size },
					{ x: left, y: y(left) + 40 * size },
				];
				return { words, boxes, outline };
			});
		},
	);
	return { page: { data, width: WIDTH, height: HEIGHT }, lines };
}

/** Where a model looks for a word: at the cell of its grid that the word begins in. */
const looked = ({ x, y, h }: Rect): Rect => {
	return { x: Math.floor(x / 80) * 80, y: Math.floor((y + h / 2) / 40) * 40, w: 80, h: 40 };
};

/** A table, `cells` by its rows; the text of a cell that is written in several has line ends. */
export function drawTable({
	cells,
	columns,
	letter = 10,
	gap = 6,
	ruled = false,
	light = false,
	reaching = false,
}: {
	readonly cells: readonly (readonly string[])[];
	/** Where the text of each begins. */
	readonly columns: readonly number[];
	/** A letter's width: they are small if nothing else is said. */
	readonly letter?: number;
	/** Between two of its rows, beside what is between the rows of writing. */
	readonly gap?: number;
	/** With a line between all cells. */
	readonly ruled?: boolean;
	/** With its first row light on a dark ground. */
	readonly light?: boolean;
	/** Without white between its rows of writing. */
	readonly reaching?: boolean;
}): Drawn & { given: LineToPlace[] } {
	const pitch = 2.4 * letter;
	const tops: number[] = [60];
	const written = cells.map((row, line) => {
		const texts = row.map((cell) => (cell === '' ? [] : cell.split('\n')));
		const y = tops[line]! + pitch / 2;
		tops.push(tops[line]! + Math.max(...texts.map(({ length }) => length)) * pitch + gap);
		return texts.flatMap((text, column) => {
			const at = { x: columns[column]!, y, letter, pitch };
			const writing = { text, ...at, light: light && line === 0, reaching };
			return text.length === 0 ? [] : [{ writing, column }];
		});
	});
	const { page, lines } = draw(...written.flat().map(({ writing }) => writing));
	const rect = {
		x: columns[0]! - 20,
		y: tops[0]!,
		w: WIDTH - columns[0]!,
		h: tops.at(-1)! - tops[0]!,
	};
	if (ruled) {
		const line = (x: number, y: number, w: number, h: number) => {
			for (let row = Math.round(y); row < y + h; row++)
				page.data.fill(60, row * WIDTH + x, row * WIDTH + x + w);
		};
		for (const y of tops) line(rect.x, y - gap / 2 - 1, rect.w, 2);
		for (const x of columns) line(x - 12, rect.y, 2, rect.h);
	}
	const block = { id: 'table', rect, lines: cells.length, table: true };
	const inRows = written.map((row) => {
		const parts = row.flatMap(({ writing, column }) =>
			lines.splice(0, writing.text.length).map((part) => ({ ...part, column })),
		);
		return {
			words: parts.flatMap(({ words }) => words),
			boxes: parts.flatMap(({ boxes }) => boxes),
			columns: parts.flatMap(({ words, column }) => words.map(() => column)),
		};
	});
	return {
		page,
		lines: inRows.map(({ words, boxes }) => ({ words, boxes, outline: [] })),
		given: inRows.map(({ words, boxes, columns }) => {
			return { words, near: boxes.map(looked), columns, block };
		}),
	};
}

/** The least share of a drawn word and its found box that both have, along the line; and whether each is on its row. */
export function check({ lines }: Drawn, got: (Rect | null)[][]) {
	let least = 1;
	lines.forEach(({ boxes }, i) =>
		boxes.forEach((box, k) => {
			const found = got[i]![k]!;
			const shared = Math.min(box.x + box.w, found.x + found.w) - Math.max(box.x, found.x);
			const both = Math.max(box.x + box.w, found.x + found.w) - Math.min(box.x, found.x);
			least = Math.min(least, shared / both);
			const middle = box.y + box.h / 2;
			expect(found.y).toBeLessThan(middle);
			expect(found.y + found.h).toBeGreaterThan(middle);
			expect(Math.abs(found.y + found.h / 2 - middle), `line ${i}, word ${k}`).toBeLessThan(25);
			// As high as the strokes of its letters.
			expect(found.h / box.h).toBeGreaterThan(0.85);
			expect(found.h / box.h).toBeLessThan(2.5);
		}),
	);
	return least;
}
