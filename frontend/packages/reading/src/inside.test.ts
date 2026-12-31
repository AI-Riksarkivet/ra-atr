import { describe, expect, it } from 'vitest';
import type { Block } from './answer.ts';
import { inside } from './inside.ts';
import type { Answer } from './put-in.ts';
import { wordGeometry, type ReaderWord } from './words.ts';

const SHEET = { size: { width: 1000, height: 1000 }, shrunk: 1 };
/** The part of the sheet that a person drew the frame round. */
const FRAME = { x: 100, y: 100, w: 800, h: 100 };

const block = (...lines: string[]): Block => ({
	cls: 'Text',
	box: [0, 0, 1, 1],
	isOpen: false,
	lines,
});

/** The words of a line, one every 100 pixels from `x` on, 30 high. */
const wordsAt = (text: string, line: number, y: number, x = 100, of = 0): ReaderWord[] =>
	text.split(/\s+/).map((word, i) => ({
		text: word,
		block: of,
		line,
		certainty: 1,
		box: [x + 100 * i, y, x + 100 * i + 80, y + 30],
	}));

/** What stands in the frame, block by block. */
const textsIn = (answer: Answer, frame = FRAME) =>
	inside(answer, frame, SHEET).map(({ lines }) => lines.map((line) => line && line.text));

describe('inside', () => {
	it('tells the lines over and under the frame', () => {
		const lines = ['raden ovanför', 'den första', 'den andra', 'raden nedanför'];
		const words = [60, 110, 160, 210].flatMap((y, i) => wordsAt(lines[i]!, i, y));
		expect(textsIn({ blocks: [block(...lines)], words })).toEqual([
			[null, 'den första', 'den andra', null],
		]);
	});

	it('tells the words of a line that stand beside the frame, and none between two in it', () => {
		const text = 'i går  kom han, till staden';
		const words = wordsAt(text, 0, 120);
		words[3] = { ...words[3]!, box: [950, 120, 980, 150] };
		const narrow = { x: 200, y: 100, w: 380, h: 100 };
		const [{ lines }] = inside({ blocks: [block(text)], words }, narrow, SHEET) as [never];
		expect(lines).toEqual([{ text: 'går  kom han, till', from: 1, to: 5 }]);
	});

	it('keeps a short word at the edge, though only its cell of the picture is known', () => {
		const geometry = { content: [1000, 1000], cols: 64, scale: [1, 1] } as const;
		// It stands at 118 to 126, at the end of the second cell.
		const placed = wordGeometry([1], geometry as never);
		expect((placed[0]! + placed[2]!) / 2).toBeLessThan(110);
		const words = wordsAt('i staden', 0, placed[1]!);
		words[0] = { ...words[0]!, box: placed as never };
		const tight = { x: 115, y: placed[1]! - 10, w: 400, h: 60 };
		expect(textsIn({ blocks: [block('i staden')], words }, tight)).toEqual([['i staden']]);
	});

	it('keeps the rows of a table whole, also of one that was cut off', () => {
		const words = [...wordsAt('över 1', 0, 40), ...wordsAt('Råg 2 tunnor', 1, 120, 60)];
		const narrow = { ...FRAME, w: 100 };
		for (const cls of ['Table', null]) {
			const table = { ...block('över\t1', 'Råg\t2 tunnor'), cls };
			expect(textsIn({ blocks: [table], words }, narrow)).toEqual([[null, 'Råg\t2 tunnor']]);
		}
	});

	it('tells of a picture whether its middle stands in the frame', () => {
		const at = (y: number): Block => ({ ...block(), cls: 'Picture', box: [0.2, y, 0.3, y + 0.05] });
		const answer = { blocks: [at(0.12), at(0.4)], words: [] };
		expect(inside(answer, FRAME, SHEET).map(({ isIn }) => isIn)).toEqual([true, false]);
	});

	it('goes by the line before for one that has no place, and by the block where none has', () => {
		const words = [...wordsAt('första', 0, 120), ...wordsAt('under', 2, 300)];
		expect(textsIn({ blocks: [block('första', '———', 'under', '———')], words })).toEqual([
			['första', '———', null, null],
		]);
		const below: Block = { ...block('under'), box: [0.1, 0.5, 0.9, 0.6] };
		const open: Block = { ...block('än'), cls: null, box: null };
		const answer = { blocks: [block('första', 'andra'), below, open], words: [] };
		expect(textsIn(answer)).toEqual([['första', 'andra'], [null], ['än']]);
	});
});
