import { describe, expect, it } from 'vitest';
import type { Line, LineGroup } from '../page.ts';
import { placedAs } from './places.ts';

const NOWHERE = { x: 0, y: 0, w: 0, h: 0 };
const line = (id: number, text: string, extra: Partial<Line> = {}): Line => ({
	id,
	text,
	bbox: { ...NOWHERE, confidence: 0 },
	confidence: 0,
	complete: true,
	...extra,
});
const block = (id: string, lineIds: number[], extra: Partial<LineGroup> = {}): LineGroup => ({
	id,
	name: id,
	lineIds,
	collapsed: false,
	reader: true,
	...extra,
});
/** A line whose words stand beside each other, each ten wide for a letter. */
const placed = (id: number, text: string, y: number): Line => {
	let x = 0;
	const words = text.split(' ').map((word) => {
		const bbox = { x, y, w: word.length * 10, h: 20 };
		x += bbox.w + 10;
		return { text: word, bbox };
	});
	return line(id, text, { words });
};
const boxesOf = (text: ReturnType<typeof placedAs>) =>
	text?.lines.map(({ words }) => words?.map(({ bbox: { x, y, w } }) => [x, y, w]));

describe('a text without places', () => {
	const file = {
		groups: [block('one', [0]), block('two', [1])],
		lines: [line(0, 'Monmouth den 29 Mars'), line(1, 'Kära Moder och Syster')],
	};

	it('has its words where another text of the page has the same, though it reads them otherwise', () => {
		const read = {
			groups: [block('all', [7, 8], { rect: { x: 0, y: 0, w: 900, h: 900 } })],
			lines: [placed(7, 'Mommouth den 29-Mars', 100), placed(8, 'Kära Mo der Syster', 150)],
		};
		const text = placedAs(file, read);
		expect(boxesOf(text)).toEqual([
			[
				[0, 100, 80],
				[90, 100, 30],
				// The two are one word there, and have its place between them.
				[130, 100, 20],
				[160, 100, 40],
			],
			[
				[0, 150, 40],
				// It is two there, and has the place of both.
				[50, 150, 60],
				[0, 0, 0],
				[120, 150, 60],
			],
		]);
		// Each of its own blocks has a frame of its own, though the other text has only one.
		expect(text?.groups.map(({ rect }) => rect)).toEqual([
			{ x: 0, y: 100, w: 200, h: 20 },
			{ x: 0, y: 150, w: 180, h: 20 },
		]);
		expect(text?.lines[1]).toMatchObject({ bbox: { x: 0, y: 150, confidence: 0 }, placed: false });
		// What was given stays as it was.
		expect(file.lines[0]?.words).toBeUndefined();
	});

	it('follows lines that stand in another order there', () => {
		const read = {
			groups: [block('all', [7, 8])],
			lines: [placed(7, 'Kära Moder och Syster', 150), placed(8, 'Monmouth den 29 Mars', 100)],
		};
		expect(placedAs(file, read)?.groups.map(({ rect }) => rect?.y)).toEqual([100, 150]);
	});

	it('takes a share of the line where the other text knows only where its lines stand', () => {
		const at = { x: 100, y: 40, w: 200, h: 30, confidence: 0.9 };
		const read = {
			groups: [block('all', [7], { reader: false })],
			lines: [line(7, 'Monmouth den 29 Mars', { bbox: at })],
		};
		const one = { groups: [block('one', [0])], lines: [line(0, 'Monmouth den 29 Mars')] };
		expect(boxesOf(placedAs(one, read))?.[0]?.[1]).toEqual([190, 40, 30]);
	});

	it('gets none from the text of another page, nor from one that has none itself', () => {
		const other = {
			groups: [block('all', [7])],
			lines: [placed(7, 'Protokoll hållet vid lagtima ting den 3 oktober', 100)],
		};
		expect(placedAs(file, other)).toBeNull();
		expect(placedAs(file, file)).toBeNull();
		expect(placedAs(file, { groups: [], lines: [] })).toBeNull();
	});
});
