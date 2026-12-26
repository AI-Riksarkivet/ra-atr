/**
 * What the published filter (`serving/drop_repeated_blocks.py` of the model's repository) gave for these answers, but
 * for the empty first element, which it leaves to NVIDIA's own clean-up, and for characters and blocks that the model
 * did not finish. On 5,325 made-up and real answers both gave the same text when this was written.
 */
import { describe, expect, it } from 'vitest';
import { cleaned } from './cleaning.ts';

const block = (text: string, corners: number[] = [0.1, 0.1, 0.9, 0.3], cls = 'Text') => {
	const [x1, y1, x2, y2] = corners;
	return `<x_${x1}><y_${y1}>${text}<x_${x2}><y_${y2}><class_${cls}>`;
};
const LONG = [
	'hustrun Kerstin betalte efter som vittnet för',
	'Anders Olofsson haver sålt sitt hemman uti',
	'Socknen där den tilltalades moder och hennes',
];
const first = block(LONG.join('\n'));

describe('cleaned', () => {
	it.each([
		[
			'leaves an answer without repeats alone',
			[first, block('annat', [0.1, 0.4, 0.9, 0.5])],
			[0, 1],
		],
		['takes out the same block', [first, first, block('annat')], [0, 2]],
		[
			'takes out a block in the same place with nearly the same words',
			[first, block(`${LONG.join('\n')} och`, [0.1, 0.1, 0.9, 0.31])],
			[0],
		],
		[
			'keeps a block with the same words elsewhere',
			[first, block(LONG.join('\n'), [0.1, 0.5, 0.9, 0.7])],
			[0, 1],
		],
		[
			'keeps a block with other words in the same place',
			[first, block('något helt annat')],
			[0, 1],
		],
		[
			'keeps the same words as another class',
			[first, block(LONG.join('\n'), undefined, 'Table')],
			[0, 1],
		],
		['takes out an empty first element', ['<x_0.1><y_0.1><class_Text>\n', first], [1]],
	])('%s', (_, written, left) => {
		expect(cleaned(written.join('')).text).toBe(left.map((i) => written[i]).join(''));
	});

	it('takes out the lines of a passage that was read again as another block', () => {
		const inside = [0.1, 0.16, 0.9, 0.3];
		const again = LONG[1]!.replace('sålt', 'fålt');
		const text = (lines: string[]) => cleaned(first + block(lines.join('\n'), inside)).text;
		expect(text(['en ny rad', again, 'och en till'])).toBe(
			first + block('en ny rad\noch en till', inside),
		);
		expect(text([again, LONG[2]!, 'sist'])).toBe(first + block('sist', inside));
		expect(text(['först', again, LONG[2]!])).toBe(first + block('först', inside));
		// Nothing is left of it.
		expect(text([again, '', LONG[2]!])).toBe(first);
		// A short line may well stand twice.
		expect(cleaned(block('dito') + block('dito\nannat', inside)).text).toContain('dito\nannat');
	});

	it('leaves the block that is still being written as it is', () => {
		const open = `<x_0.1><y_0.1>${LONG.join('\n')}`;
		expect(cleaned(first + open).text).toBe(first + open);
	});

	it('takes out a character that the model did not finish', () => {
		const raw = block('2 \ufffd℔: \ufffd 3', [0.1, 0.1, 0.9, 0.2]);
		const { text, placeOf } = cleaned(raw);
		expect(text).toBe(raw.replaceAll('\ufffd', ''));
		expect(raw[placeOf(text.indexOf('℔'))]).toBe('℔');
		expect(raw[placeOf(text.indexOf('3'))]).toBe('3');
	});

	it('takes out the marks of a block that the model begins once more, or names before it has closed it', () => {
		const table = '\\begin{tabular}{cc}\na & b \\\\\n';
		const rows = 'c & d \\\\\n\\end{tabular}<x_0.9><y_0.9><class_Table>';
		const again = `<x_0.1><y_0.1>${table}\n<x_0.1><y_0.5>${rows}`;
		expect(cleaned(again).text).toBe(`<x_0.1><y_0.1>${table}\n${rows}`);
		// And while it is written: its last corner may be the one that closes it.
		const open = `<x_0.1><y_0.1>${table}`;
		for (const end of ['', '\n<x_0.9>', '\n<x_0.9><y_0.9>', '\n<x_0.9><y_0.9>\n'])
			expect(cleaned(open + end).text).toBe(open + end);
		expect(cleaned(`${open}<x_0.1><y_0.5>c`).text).toBe(`${open}c`);
		expect(cleaned(`${open}<x_0.9>c`).text).toBe(`${open}c`);
		expect(cleaned('<x_0.1><y_0.1>ett<class_Text>').text).toBe('<x_0.1><y_0.1>ett');
		const named = `<x_0.1><y_0.1>ett<class_Text>\n${block('två')}`;
		expect(cleaned(named + first).text).toBe(
			`<x_0.1><y_0.1>ett\ntvå${block('').slice('<x_0.1><y_0.1>'.length)}${first}`,
		);
	});

	it('knows where what is left stands in the answer', () => {
		const raw = `<x_0.1><y_0.1><class_Text>\n${first}${first}${block(`nytt\n${LONG[1]}\nslut`, [0.1, 0.16, 0.9, 0.3])}`;
		const { text, placeOf } = cleaned(raw);
		expect(text).not.toContain(`nytt\n${LONG[1]}`);
		expect([...text].map((_, i) => raw[placeOf(i)]).join('')).toBe(text);
	});
});
