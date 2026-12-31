/** The text that a PDF holds, from the pieces that pdf.js gives, as lines and regions at their places. */
import { describe, expect, it } from 'vitest';
import { readPdfText, type PdfPiece } from './pdf-text.ts';
import type { Transcription } from './blocks.ts';

const SIZE = { width: 1000, height: 1400 };
/** Long enough for a page to have a text at all. */
const LONG = 'och så kom de till kyrkan';

/** A piece of text with letters 20 high, whose baseline begins there; each letter is 10 wide. */
const piece = (text: string, x: number, y: number, turn: 0 | 90 | 180 | 270 = 0): PdfPiece => {
	const [cos, sin] = ({ 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] } as const)[turn];
	return { text, x, y, along: [cos, sin], width: text.length * 10, height: 20, ascent: 0.8 };
};
const linesOf = ({ groups, lines }: Transcription) =>
	groups.map(({ lineIds }) => lineIds.map((id) => lines.find((line) => line.id === id)!.text));
const read = (...pieces: PdfPiece[]) => readPdfText(pieces, SIZE)!;

describe('the text of a PDF', () => {
	it('is put into lines, each where it stands, with a blank where the page has one', () => {
		const page = read(
			piece('Elskade', 100, 100),
			piece(' ', 170, 100),
			piece('Syster', 180, 100),
			// Put close together, as letters are that a program has moved: one word.
			piece('sam', 100, 130),
			piece('t', 131, 130),
			piece(LONG, 150, 130),
		);
		expect(linesOf(page)).toEqual([['Elskade Syster', `samt ${LONG}`]]);
		expect(page.lines[0]!.bbox).toMatchObject({ x: 100, y: 84, w: 140, h: 20, confidence: 1 });
		expect(page).toMatchObject({ format: 'pdf', size: SIZE });
		expect(page.groups[0]!.reader).toBeUndefined();
	});

	it('is in order whatever order the file has it in, and column by column', () => {
		const left = [0, 1, 2].map((n) => piece(`vänster ${n} ${LONG}`, 50, 300 + 25 * n));
		const right = [0, 1, 2].map((n) => piece(`höger ${n} ${LONG}`, 550, 305 + 25 * n));
		const heading = piece(`En rubrik som går över båda spalterna, ${LONG}`, 150, 200);
		const page = read(right[1]!, left[2]!, left[0]!, right[0]!, heading, left[1]!, right[2]!);
		expect(linesOf(page).map((lines) => lines.map((line) => line.slice(0, 9)))).toEqual([
			['En rubrik'],
			['vänster 0', 'vänster 1', 'vänster 2'],
			['höger 0 o', 'höger 1 o', 'höger 2 o'],
		]);
	});

	it('has columns that nearly touch apart, unless the file goes on from one to the other', () => {
		// 30 lie between them, with letters 20 high.
		const left = ['i den vida värld', 'af larm och flärd'].map((text, n) =>
			piece(text.padEnd(20, '.'), 100, 100 + 25 * n),
		);
		const right = ['i sin rosengård', 'de hans vård'].map((text, n) =>
			piece(text.padEnd(20, '.'), 330, 100 + 25 * n),
		);
		const texts = (pieces: PdfPiece[]) => pieces.map(({ text }) => text);
		expect(linesOf(read(...left, ...right))).toEqual([texts(left), texts(right)]);
		expect(linesOf(read(left[0]!, right[0]!, left[1]!, right[1]!))).toEqual([
			[texts([left[0]!, right[0]!]).join(' '), texts([left[1]!, right[1]!]).join(' ')],
		]);
	});

	it('begins another region where there is a gap, or where the letters are of another size', () => {
		const large = { ...piece(`Rubrik ${LONG}`, 100, 100), height: 40 };
		const page = read(large, piece(LONG, 100, 135), piece(LONG, 100, 160), piece(LONG, 100, 230));
		expect(linesOf(page).map(({ length }) => length)).toEqual([1, 2, 1]);
	});

	it('is read along its own direction on a page that lies on its side', () => {
		const down = read(
			piece('första raden', 900, 100, 90),
			piece(LONG, 900, 230, 90),
			piece('andra raden', 875, 100, 90),
		);
		expect(linesOf(down)).toEqual([[`första raden ${LONG}`, 'andra raden']]);
		expect(down.lines[1]!.bbox).toMatchObject({ x: 871, y: 100, w: 20, h: 110 });
		const up = read(piece('första', 100, 900, 270), piece(LONG, 125, 900, 270));
		expect(linesOf(up)).toEqual([['första', LONG]]);
		const over = read(piece('första', 900, 900, 180), piece(LONG, 900, 875, 180));
		expect(linesOf(over)).toEqual([['första', LONG]]);
	});

	it('keeps a line together that runs a little askew', () => {
		const along = [Math.cos(0.03), Math.sin(0.03)] as const;
		const words = Array.from({ length: 8 }, (_, n) => ({
			...piece('kyrkan', 100 + 70 * n, 300 + 70 * n * 0.03, 0),
			along,
		}));
		const below = words.map((word) => ({ ...word, text: 'socken', y: word.y + 28 }));
		expect(linesOf(read(...words, ...below))).toEqual([
			[Array(8).fill('kyrkan').join(' '), Array(8).fill('socken').join(' ')],
		]);
	});

	it('has a word once that is drawn twice to look bold, and nothing beside the page', () => {
		const page = read(
			piece(LONG, 100, 100),
			piece(LONG, 100.5, 100),
			piece(LONG, 1200, 100),
			piece(LONG, 100, -30),
		);
		expect(linesOf(page)).toEqual([[LONG]]);
	});
});

describe('a page of a PDF has no text of its own', () => {
	it.each([
		['with nothing', []],
		['with a stamp or a number alone', [piece('Sida 12', 100, 100)]],
		['with figures and signs only', [piece('12 / 34 – 56 : 78 – 90 / 12 34 56 78', 100, 100)]],
		['with one letter again and again', [piece('l'.repeat(40), 100, 100), piece('Il', 100, 200)]],
		['with letters that say nothing', [piece('\ue001\ue002\ue003 abc'.repeat(12), 100, 100)]],
		['with signs that stand for no letter', [piece('\ufffd\u0003abc'.repeat(12), 100, 100)]],
	])('%s', (_, pieces) => {
		expect(readPdfText(pieces, SIZE)).toBeNull();
	});

	it('but a table of figures with its words has one', () => {
		expect(
			readPdfText(
				[piece('Råg 12 13 14 15 16', 100, 100), piece('Korn 1 2 3 4 5 6', 100, 125)],
				SIZE,
			),
		).not.toBeNull();
	});
});

it('a page of very many pieces is read in a moment', () => {
	const pieces = Array.from({ length: 20_000 }, (_, i) =>
		piece('ord', (i % 25) * 40, 10 + Math.floor(i / 25) * 1.7),
	);
	const began = performance.now();
	readPdfText(pieces, SIZE);
	expect(performance.now() - began).toBeLessThan(2000);
});
