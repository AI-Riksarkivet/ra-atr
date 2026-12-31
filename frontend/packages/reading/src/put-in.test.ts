import { describe, expect, it } from 'vitest';
import type { Block } from './answer.ts';
import { likeness, putIn, type Answer } from './put-in.ts';
import type { ReaderWord } from './words.ts';

/** A page of 1,000 by 1,000 pixels. */
const SIZE = { width: 1000, height: 1000 };
type Line = [text: string, x: number, y: number];

/** Blocks of lines, each at its place; a letter is 10 pixels wide, a line 20 high. */
function answerOf(...blocks: Line[][]): Answer {
	const words: ReaderWord[] = [];
	const all = blocks.map((lines, block): Block => {
		lines.forEach(([text, x, y], line) => {
			let at = x;
			for (const word of text.split(' ')) {
				const right = at + word.length * 10;
				words.push({ text: word, block, line, certainty: 0.9, box: [at, y, right, y + 20] });
				at = right + 10;
			}
		});
		const top = lines[0]![2] / 1000;
		const box: Block['box'] = [lines[0]![1] / 1000, top, 0.9, lines.at(-1)![2] / 1000 + 0.02];
		return { cls: 'Text', box, isOpen: false, lines: lines.map(([text]) => text) };
	});
	return { blocks: all, words };
}

const textsOf = ({ blocks }: Answer) => blocks.map(({ lines }) => lines);
/** Each word stands in the line that the answer says, or it would be shown on another one. */
const isWhole = ({ blocks, words }: Answer) =>
	words.every(({ text, block, line }) => blocks[block]!.lines[line]!.split(' ').includes(text));

const LETTER: Line[] = [
	['Kära Syster jag har nu kommit lyckligt fram', 300, 100],
	['och funnit allting i allra bästa ordning här', 300, 140],
	['Din alltid tillgifne broder Anders Persson', 300, 180],
];
const NOTE: Line[] = [
	['Besvarat den', 40, 130],
	['femte Martii', 40, 160],
	['genom Lindqvist', 40, 190],
];
const PART = { x: 0, y: 0.1, w: 0.28, h: 0.15 };

describe('the lines of a part that was read by itself', () => {
	const page = answerOf(LETTER, [['Sida två', 300, 400]]);
	const put = (answer: Answer, part = PART, to = page, side?: 'left' | 'right') =>
		putIn(to, { part, answer }, SIZE, side);

	it('come in a margin before what begins lower on the page, each word with its line', () => {
		const more = put(answerOf(NOTE))!;
		expect(textsOf(more)).toEqual([
			page.blocks[0]!.lines,
			NOTE.map(([text]) => text),
			['Sida två'],
		]);
		expect(more.gained).toBe(6);
		expect(isWhole(more)).toBe(true);
		expect(more.blocks[1]!.box).toEqual([0.04, 0.13, 0.19, 0.21]);
	});

	it('are left out where words of the page stand, or it has them already', () => {
		const ends: Line[] = LETTER.map(([text, x, y]) => [text, x, y + 3]);
		expect(put(answerOf(ends), { x: 0, y: 0, w: 1, h: 0.3 })).toBeUndefined();
		const elsewhere: Line[] = LETTER.map(([text], i) => [
			text.replace('a', 'e'),
			100,
			600 + i * 40,
		]);
		expect(put(answerOf(elsewhere), { x: 0, y: 0.5, w: 1, h: 0.3 })).toBeUndefined();
	});

	it('are left out where they are few letters: the end of a line beside the part', () => {
		expect(put(answerOf(NOTE.slice(0, 1)))).toBeUndefined();
	});

	it('come into the region between whose lines they stand, and its frame has room for them', () => {
		const [first, second, third] = LETTER as [Line, Line, Line];
		const more = put(answerOf([second]), { x: 0, y: 0, w: 1, h: 1 }, answerOf([first, third]))!;
		expect(textsOf(more)).toEqual([LETTER.map(([text]) => text)]);
		expect(isWhole(more)).toBe(true);
		const above = put(answerOf([first]), { x: 0, y: 0, w: 1, h: 1 }, answerOf([second, third]))!;
		expect(textsOf(above)).toEqual([[first[0]], [second[0], third[0]]]);
		const below = put(answerOf([third]), { x: 0, y: 0, w: 1, h: 1 }, answerOf([first, second]))!;
		expect(textsOf(below)).toEqual([[first[0], second[0]], [third[0]]]);
	});

	it('have a place on the part also where the model says of a word that it stands beside it', () => {
		const answer = answerOf(NOTE);
		const words = answer.words.map((word, i): ReaderWord =>
			i === 1 ? { ...word, box: [800, 900, 850, 920] } : word,
		);
		const more = put({ ...answer, words })!;
		expect(more.gained).toBe(6);
		expect(more.words.find(({ text }) => text === 'den')!.box).toEqual([120, 130, 280, 150]);
	});

	it('are not those of a leaf that lies under the page and sticks out beside it', () => {
		const strip: Line[] = ['ligen hafva', 'ningen uti', 'sedan förut', 'derom vid'].map(
			(text, i) => [text, 850, 500 + i * 40],
		);
		const part = { x: 0.8, y: 0.45, w: 0.2, h: 0.25 };
		expect(put(answerOf(strip), part)).toBeUndefined();
		// On a left page it is a note in the margin beside the fold.
		expect(put(answerOf(strip), part, page, 'left')!.gained).toBe(8);
		const names = strip.map(([text, x, y]): Line => [`L ${text}`, x, y]);
		expect(put(answerOf(names), part)!.gained).toBe(12);
	});
});

it('says how much of a line is in a text, in the same order', () => {
	expect(likeness('syster', 'kärasysterjaghar')).toBe(1);
	expect(likeness('sister', 'kärasysterjaghar')).toBeCloseTo(10 / 12);
	expect(likeness('stockholm', 'kärasysterjaghar')).toBeLessThan(0.5);
	expect(likeness('stockholm', '')).toBe(0);
});
