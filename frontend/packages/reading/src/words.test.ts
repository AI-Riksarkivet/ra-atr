/**
 * The places of words.ts against their Python original (`serving/word_boxes.py`): words.fixture.json holds two made-up
 * pages (invented text), one read at its own size and one that the preprocessing shrinks, and what the original gave
 * for the place of each word before it looks at the ink.
 */
import { describe, expect, it } from 'vitest';
import { splitBlocks } from './answer.ts';
import {
	layout,
	readerWords,
	spansIn,
	tokenSpans,
	wordGeometry,
	wordMembers,
	type Geometry,
	type Look,
	type Pieces,
} from './words.ts';
import { resizeTarget } from './preprocess.ts';
import fixture from './words.fixture.json';

type Page = typeof fixture.small;
const PAGES = [
	['at its own size', fixture.small],
	['shrunk to the canvas', fixture.large],
] as const;

const bytes = Object.fromEntries([...fixture.alphabet].map((c, byte) => [c, byte]));
const piecesFor = (tokens: readonly string[]): Pieces => ({
	token: (id) => tokens[id],
	added: new Set(tokens.filter((t) => t.startsWith('<'))),
	bytes,
});

const geometryOf = (page: Page): Geometry => {
	const [height, width] = resizeTarget(page.height, page.width);
	return {
		content: [width, height],
		cols: page.cols,
		scale: [page.width / width, page.height / height],
	};
};

describe.each(PAGES)('a page %s, against the Python original', (_name, page) => {
	const { text, spans } = tokenSpans([...page.tokens.keys()], piecesFor(page.tokens));
	const words = layout(page.answer);
	const tokens = {
		text,
		spans,
		logProbs: spans.map(() => Math.log(0.9)),
		looks: {
			// The place comes from the cell that was looked at most, whatever else was.
			of: page.cells.map((cell): Look => [
				[cell, 0.5],
				[cell + 1, 0.25],
			]),
			geometry: geometryOf(page),
		},
	};

	it('has its geometry, tokens and words', () => {
		expect(geometryOf(page).content).toEqual(page.content);
		expect(text).toBe(page.answer);
		expect(words.map((w) => [w.text, w.block])).toEqual(page.words.map((w) => [w.text, w.block]));
		for (const w of words) expect(w.at.map((i) => page.answer[i]).join('')).toBe(w.text);
	});

	it('has the row that each word was looked for in, and the mean of its columns', () => {
		const geo = geometryOf(page);
		wordMembers(spans, words).forEach((own, i) => {
			const cells = own.map((j) => page.cells[j]!);
			const [, top, , bottom] = wordGeometry(cells, geo);
			const [x, y] = page.words[i]!.point as [number, number];
			// The original rounds to one decimal, a half to the even one.
			expect(Math.abs((top + bottom) / 2 - y), `word ${i}`).toBeLessThan(0.0501);
			const mean = cells.reduce((sum, k) => sum + (k % geo.cols) + 0.5, 0) / cells.length;
			expect(Math.abs(mean * 64 * geo.scale[0] - x), `word ${i}`).toBeLessThan(0.0501);
		});
	});

	it('gives them as the words of the reading', () => {
		const got = readerWords(page.answer, tokens)!;
		expect(got.map((w) => w.text)).toEqual(page.words.map((w) => w.text));
		for (const w of got) {
			expect(splitBlocks(page.answer)[w.block]!.lines[w.line]).toContain(w.text);
		}
		// A word is as likely as all of its tokens together.
		wordMembers(spans, words).forEach((own, i) =>
			expect(got[i]!.certainty).toBeCloseTo(0.9 ** own.length),
		);
		// A model that does not say where it looked: the same words, without a place.
		const placeless = readerWords(page.answer, { ...tokens, looks: undefined })!;
		expect(placeless).toEqual(got.map(({ box: _, looked: __, ...w }) => w));
	});

	it('says what else a word may be, where that is of the word alone', () => {
		const own = wordMembers(spans, words);
		const [first, second] = [own[0]!, own[1]!];
		const others = [
			{ from: first[0]!, to: first.at(-1)! + 1, words: ['Annat', 'Annan'] },
			// Of more than one word.
			{ from: second[0]!, to: own[2]!.at(-1)! + 1, words: ['ord'] },
		];
		const got = readerWords(page.answer, { ...tokens, others })!;
		expect(got.map((w) => w.others).slice(0, 3)).toEqual([
			['Annat', 'Annan'],
			undefined,
			undefined,
		]);
	});

	it('gives no words rather than wrong ones when the tokens do not fit the answer', () => {
		const { of, geometry } = tokens.looks;
		for (const wrong of [
			{ ...tokens, looks: { of: of.slice(1), geometry } },
			{ ...tokens, logProbs: tokens.logProbs.slice(1) },
			{ ...tokens, text: `${text} ` },
		])
			expect(readerWords(page.answer, wrong)).toBe(undefined);
	});
});

describe('spansIn', () => {
	it("finds a server's tokens in the text they make", () => {
		expect(spansIn('Kära Åke', ['Kära', ' Å', 'ke'])).toEqual([
			[0, 4],
			[4, 6],
			[6, 8],
		]);
		// A letter of several tokens is theirs together; the end token is no part of the text.
		expect(spansIn('Åke', ['', '\ufffd', 'Å', 'ke', ''])).toEqual([
			[0, 1],
			[0, 1],
			[0, 1],
			[1, 3],
			[3, 3],
		]);
		// Some servers give a token without the space it begins with, and others leave out that of an answer.
		expect(spansIn('Kära Åke\n', ['Kära', 'Åke'])).toEqual([
			[0, 4],
			[5, 8],
		]);
		expect(spansIn('Kära Åke', [' ', ' Kära', ' Åke'])).toEqual([
			[0, 4],
			[0, 4],
			[4, 8],
		]);
		expect(spansIn(' Kära', [' Kära'])).toEqual([[0, 5]]);
	});

	it('goes on after a character that the model did not finish', () => {
		// The mark stands in the text alone: the tokens of its bytes are given without any.
		expect(spansIn('2 \ufffd℔: 3', ['2', '', '', ' ', '', '℔', ':', ' 3'])).toEqual([
			[0, 1],
			[1, 2],
			[1, 2],
			[1, 2],
			[2, 4],
			[3, 4],
			[4, 5],
			[5, 7],
		]);
		expect(spansIn('2 \ufffd', ['2', ' ', '', ''])).toEqual([
			[0, 1],
			[1, 2],
			[2, 3],
			[2, 3],
		]);
	});

	it('gives none when they make another text', () => {
		expect(spansIn('Kära Åke', ['Kära', 'Eva'])).toBe(undefined);
		expect(spansIn('Kära Åke', ['Kära'])).toBe(undefined);
	});
});

it('looks for a word from its first cell to where the letters of its last token end', () => {
	const geo: Geometry = { content: [820, 620], cols: 13, scale: [2, 2] };
	// Row 3, columns 2 and 4.
	expect(wordGeometry([41, 43], geo)).toEqual([256, 80, 620.8, 144]);
	// The model looked back: the word still goes on past where it begins.
	expect(wordGeometry([41, 40], geo)).toEqual([256, 80, 364.8, 144]);
	// The last column and the first row end with the picture.
	expect(wordGeometry([12], geo)).toEqual([1536, 0, 1640, 48]);
});

describe('layout', () => {
	const block = (text: string, y = '0.1') => `<x_0.1><y_${y}>${text}<x_0.9><y_0.2><class_Table>`;

	it('gives a table its words row by row, and neither its marks nor its leaders', () => {
		const text =
			'\\begin{tabular}{ll}\n\\thead{Hafre} & **12** \\\\ \\hline\n\nRåg på\nåker & _ 7 \\\\\n\\end{tabular}';
		const raw = block(text);
		const words = layout(raw);
		expect(words.map((w) => [w.text, w.line])).toEqual([
			['Hafre', 0],
			['12', 0],
			['Råg', 1],
			['på', 1],
			['åker', 1],
			['7', 1],
		]);
		for (const w of words) expect(w.at.map((i) => raw[i]).join('')).toBe(w.text);
	});

	it('gives a word the tokens of its own letters, and not those of the marks in it', () => {
		const raw = block('**H<sub>2</sub>O** &amp; is').replace('Table', 'Text');
		const tokens = [
			'<x_0.1><y_0.1>',
			'**',
			'H<',
			'sub>',
			'2</',
			'sub>',
			'O',
			'**',
			' &',
			'amp;',
			' is',
		];
		const ends = tokens.reduce<number[]>(
			(all, token) => [...all, (all.at(-1) ?? 0) + token.length],
			[],
		);
		const spans = ends.map((end, i): [number, number] => [end - tokens[i]!.length, end]);
		const words = layout(raw);
		expect(words.map(({ text }) => text)).toEqual(['H₂O', '&', 'is']);
		expect(wordMembers(spans, words).map((own) => own.map((j) => tokens[j]))).toEqual([
			['H<', '2</', 'O'],
			[' &'],
			[' is'],
		]);
	});

	it('counts blocks as splitBlocks does: repeats and an empty first element taken out, one that is open the last', () => {
		const raw = `<x_0.1><y_0.1><class_Text>\n${block('ett')}${block('ett')}${block('två', '0.3')}<x_0.1><y_0.5>öppet`;
		const words = layout(raw);
		expect(splitBlocks(raw).map(({ lines }) => lines)).toEqual([['ett'], ['två'], ['öppet']]);
		expect(words.map((w) => [w.text, w.block])).toEqual([
			['ett', 0],
			['två', 1],
			['öppet', 2],
		]);
		// The places are those of the raw answer, of the first of the two equal blocks.
		expect(words.map((w) => w.at[0])).toEqual(
			['ett', 'två', 'öppet'].map((word) => raw.indexOf(word)),
		);
	});
});

describe('tokenSpans', () => {
	it('gives a character spread over two tokens to the first, and leaves out the end token', () => {
		const pieces = piecesFor(['<x_0.1>', 'ab', 'Ġc', 'Ã', '¶', '</s>']);
		expect(tokenSpans([0, 1, 2, 3, 4, 5], pieces)).toEqual({
			text: '<x_0.1>ab cö',
			spans: [
				[0, 7],
				[7, 9],
				[9, 11],
				[11, 12],
				[12, 12],
				[12, 12],
			],
		});
	});

	it('keeps the places after a piece that is no UTF-8', () => {
		const { text, spans } = tokenSpans([0, 1, 2], piecesFor(['Ã', '<x_0.1>', 'ab']));
		expect(text).toBe('\uFFFD<x_0.1>ab');
		expect(spans).toEqual([
			[0, 1],
			[1, 8],
			[8, 10],
		]);
	});
});
