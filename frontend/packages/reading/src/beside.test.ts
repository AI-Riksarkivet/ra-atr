import { describe, expect, it } from 'vitest';
import type { Rect } from '@ra-atr/document';
import { leftBeside, type ReadLine } from './beside.ts';
import { draw, type Drawn } from './word-places/fixtures.ts';

const LETTER = [
	'denna man reste',
	'till sin broder',
	'uti staden der',
	'han hade varit',
	'hela sommaren',
];
const NOTE = [
	'besvarat den femte',
	'uti samma manad och',
	'lagd till de andra',
	'breven som han hade',
];
/** A letter, and a note beside it at the same height. */
const page = draw({ text: LETTER, x: 60 }, { text: NOTE, x: 620, pitch: 50 });
const [letter, note] = [page.lines.slice(0, LETTER.length), page.lines.slice(LETTER.length)];

function linesOf(lines: Drawn['lines'], { width, height } = page.page): ReadLine[] {
	return lines.map(({ boxes }) => {
		const [x, y] = [Math.min(...boxes.map(({ x }) => x)), Math.min(...boxes.map(({ y }) => y))];
		const right = Math.max(...boxes.map(({ x, w }) => x + w));
		const bottom = Math.max(...boxes.map(({ y, h }) => y + h));
		const text = 'a'.repeat(Math.round((right - x) / 22));
		return { text, x: x / width, y: y / height, w: (right - x) / width, h: (bottom - y) / height };
	});
}
const holds = (part: Rect, { x, y, w, h }: Rect) =>
	part.x <= x && part.y <= y && part.x + part.w >= x + w && part.y + part.h >= y + h;

describe('writing beside the text that was read', () => {
	it('is nothing where each line was read', () => {
		expect(leftBeside(page.page, linesOf([...letter, ...note]))).toEqual([]);
	});

	it('is found at the height of lines that were read, as one part with all its lines', () => {
		const parts = leftBeside(page.page, linesOf(letter));
		expect(parts).toHaveLength(1);
		for (const line of linesOf(note)) expect(holds(parts[0]!, line)).toBe(true);
		expect(parts[0]!.x).toBeGreaterThan(0.45);
	});

	it('is none where it is much paler than what was read: it shines through from the back', () => {
		const { data, width } = page.page;
		const pale = data.map((value, i) => (i % width > 600 && value < 180 ? 165 : value));
		expect(leftBeside({ ...page.page, data: pale }, linesOf(letter))).toEqual([]);
	});

	it('is none on the black border of a film, nor on ruled lines', () => {
		const { page: plain, lines } = draw({ text: LETTER, x: 60 });
		const data = plain.data.slice();
		for (let y = 0; y < plain.height; y++) {
			data.fill(20, y * plain.width + plain.width - 60, (y + 1) * plain.width);
			if (y % 40 < 3) data.fill(60, y * plain.width + 600, y * plain.width + plain.width - 80);
		}
		expect(leftBeside({ ...plain, data }, linesOf(lines, plain))).toEqual([]);
	});
});
