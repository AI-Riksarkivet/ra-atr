import { describe, expect, it } from 'vitest';
import type { Line, LineGroup, Page } from '@ra-atr/document';
import { placeable } from './known.ts';

const NOWHERE = { x: 0, y: 0, w: 0, h: 0 };

function page(line: Partial<Line>, group: Partial<LineGroup> = {}): Pick<Page, 'groups' | 'lines'> {
	const lines: Line[] = [
		{
			id: 4,
			bbox: { x: 10, y: 20, w: 300, h: 50, confidence: 0.9 },
			text: 'en rad text',
			confidence: 0.9,
			complete: true,
			...line,
		},
	];
	const groups: LineGroup[] = [{ id: 'g', name: 'Text', lineIds: [4], collapsed: false, ...group }];
	return { lines, groups };
}

const known = (...args: Parameters<typeof page>) =>
	placeable(page(...args)).map(({ known }) => known);

describe('placeable', () => {
	it('takes the outline of a line that a detector found, or the corners of its box', () => {
		const polygon = [
			{ x: 12, y: 25 },
			{ x: 305, y: 20 },
			{ x: 306, y: 66 },
		];
		const words = ['en', 'rad', 'text'];
		expect(known({ bbox: { x: 10, y: 20, w: 300, h: 50, confidence: 1, polygon } })).toEqual([
			{ words, outline: polygon },
		]);
		const { outline } = known({})[0]!;
		expect(outline).toEqual([
			{ x: 10, y: 20 },
			{ x: 310, y: 20 },
			{ x: 310, y: 70 },
			{ x: 10, y: 70 },
		]);
	});

	it("goes by the words' own places for a line of the page reader, whose box is its block's", () => {
		const rect = { x: 0, y: 0, w: 400, h: 300 };
		const box = (x: number) => ({ x, y: 20, w: 60, h: 30 });
		const words = [
			{ text: 'en', bbox: box(10) },
			{ text: 'råd', bbox: box(90) },
			{ text: 'text', bbox: NOWHERE },
		];
		// "råd" was corrected to "rad": it keeps the place; "text" has none yet.
		expect(known({ words }, { reader: true, rect })).toEqual([
			{
				words: ['en', 'rad', 'text'],
				near: [box(10), box(90), null],
				block: { id: 'g', rect, lines: 1, table: false },
			},
		]);
	});

	describe('of a line that only a person has written', () => {
		const rect = { x: 0, y: 0, w: 390, h: 300 };
		/** Three lines of a block, of which the second says nothing of its place. */
		const written = (blockClass = 'Text') => {
			const { lines, groups } = page({ text: 'ab cdef gh' }, { reader: true, rect, blockClass });
			const beside = (id: number, y: number): Line => ({
				...lines[0]!,
				id,
				text: 'rad',
				words: [{ text: 'rad', bbox: { x: 50, y, w: 60, h: 30 } }],
			});
			groups[0]!.lineIds = [1, 4, 2];
			return placeable({ lines: [...lines, beside(1, 20), beside(2, 120)], groups });
		};

		it('says what is free between the two beside it, and nothing of its words', () => {
			const { known } = written().find(({ line }) => line.id === 4)!;
			expect(known).toEqual({
				words: ['ab', 'cdef', 'gh'],
				about: { room: { x: 0, y: 50, w: 390, h: 70 }, nth: 0, of: 1, high: 30 },
				block: { id: 'g', rect, lines: 3, table: false },
			});
		});

		it('knows nothing in a picture or a table, where a line need not stand under the one before', () => {
			for (const kind of ['Picture', 'Table'])
				expect(written(kind).map(({ line }) => line.id)).toEqual([1, 2]);
		});
	});

	it('says which column of a table each word stands in', () => {
		const words = ['en', 'rad', 'text'].map((text) => ({ text, bbox: { x: 9, y: 9, w: 9, h: 9 } }));
		const group = { reader: true, rect: { x: 0, y: 0, w: 400, h: 300 }, blockClass: 'Table' };
		const { block, columns } = known({ words, text: 'en\trad text' }, group)[0]!;
		expect(block?.table).toBe(true);
		expect(columns).toEqual([0, 1, 1]);
	});

	it("does not take a picture's size for that of what is written in it", () => {
		const words = ['en', 'rad', 'text'].map((text) => ({ text, bbox: { x: 9, y: 9, w: 9, h: 9 } }));
		const rect = { x: 0, y: 0, w: 400, h: 300 };
		const { block } = known({ words }, { reader: true, rect, blockClass: 'Picture' })[0]!;
		expect(block).toBeUndefined();
	});

	it('leaves out what nothing is known of, what is being read, and what is empty', () => {
		expect(known({}, { reader: true })).toEqual([]);
		expect(known({ complete: false })).toEqual([]);
		expect(known({ text: '  ' })).toEqual([]);
	});
});
