import { describe, expect, it } from 'vitest';
import { notesApart } from './notes-apart.ts';
import type { Line, LineGroup, Rect } from './page.ts';

/** A line of the column, or one in the margin at the left or the right of it. */
type Written = string | { left: string } | { right: string };
const STEP = 100;

/**
 * A page of regions, each of its lines a hundred pixels below the one before; a line in the margin stands beside the line
 * of the text that is written after it.
 */
function pageOf(...regions: Written[][]) {
	const lines: Line[] = [];
	let y = 0;
	const groups = regions.map((region, i): LineGroup => {
		const from = lines.length;
		const top = y + STEP;
		for (const written of region) {
			const isText = typeof written === 'string';
			const text = isText ? written : 'left' in written ? written.left : written.right;
			if (isText) y += STEP;
			let x = isText ? 500 : 'left' in written ? 50 : 1600;
			const words = text.split(' ').map((text) => {
				const w = isText ? 1000 / written.split(' ').length : 90;
				const bbox = { x, y: isText ? y : y + STEP + 25, w: w - 10, h: 60 };
				x += w;
				return { text, bbox };
			});
			const bbox = { x: 50, y: top, w: 1900, h: 0, confidence: 0 };
			lines.push({ id: lines.length, text, bbox, confidence: 1, complete: true, words });
		}
		const lineIds = lines.slice(from).map(({ id }) => id);
		const rect = { x: 50, y: top, w: 1900, h: y + 60 - top };
		return { id: `group-${i}`, name: '', lineIds, collapsed: false, blockClass: 'Text', rect };
	});
	return { groups, lines };
}
/** The regions with their text: a note's in brackets. */
function read(page: ReturnType<typeof pageOf>) {
	return notesApart(page)?.map(({ lineIds, isNote }) => {
		const text = lineIds.map((id) => page.lines[id]!.text).join(' / ');
		return isNote ? `[${text}]` : text;
	});
}
const text = (from: number, to: number): string[] =>
	Array.from(
		{ length: to - from + 1 },
		(_, i) => `Rad som är skriven i spalten ${'abcdefghijklmnop'[from + i]}`,
	);

describe('notes in the margin', () => {
	it('come before the paragraph that they stand beside, and the region there becomes two', () => {
		const end = 'Rad som slutar här.';
		const page = pageOf([
			...text(0, 4),
			end,
			{ left: 'Per Olssons' },
			{ left: 'hemman' },
			...text(5, 9),
		]);
		// The two lines of the note stand below each other.
		page.lines[7]!.words = page.lines[7]!.words!.map((word) => ({
			...word,
			bbox: { ...word.bbox, y: word.bbox.y + STEP },
		}));
		page.lines[5]!.words = page.lines[5]!.words!.map((word, i) => ({
			...word,
			bbox: { ...word.bbox, x: 500 + 100 * i, w: 90 },
		}));
		expect(read(page)).toEqual([
			[...text(0, 4), end].join(' / '),
			'[Per Olssons / hemman]',
			text(5, 9).join(' / '),
		]);
		const [above, note, below] = notesApart(page)!.map(({ rect }) => rect!) as [Rect, Rect, Rect];
		expect(note.x + note.w).toBeLessThanOrEqual(500);
		expect(above.x).toBe(500);
		expect(above.y + above.h).toBeLessThanOrEqual(below.y);
	});

	it('come after the paragraph where they are words added to the text', () => {
		// A single line in small letters may be the end of a line that ran into the margin.
		const one = pageOf([...text(0, 3), { right: 'som han sade' }, ...text(4, 9)]);
		expect(read(one)).toBeUndefined();
		const two = pageOf(
			[
				...text(0, 3),
				{ right: 'som han då' },
				text(4, 4)[0]!,
				{ right: 'sade honom' },
				...text(5, 9),
			],
			text(10, 12),
		);
		expect(read(two)).toEqual([
			text(0, 9).join(' / '),
			'[som han då / sade honom]',
			text(10, 12).join(' / '),
		]);
	});

	it('are not looked for where nothing tells them from the text', () => {
		const note = { left: 'Per Olssons hemman' };
		const few = pageOf([...text(0, 2), note, ...text(3, 5)]);
		const figures = pageOf([...text(0, 9).map((line) => `${line} 1723`), note, ...text(10, 12)]);
		const sides = pageOf(text(0, 9).flatMap((line) => [note, line]));
		const sign = pageOf([...text(0, 4), { left: 'NB' }, ...text(5, 9)]);
		const number = pageOf([...text(0, 4), { left: '17' }, ...text(5, 9)]);
		for (const page of [few, figures, sides, sign, number, pageOf(text(0, 12))])
			expect(read(page)).toBeUndefined();
	});

	it('stay as they are where the model gave them a region of their own', () => {
		expect(read(pageOf(text(0, 4), [{ left: 'Per Olssons hemman' }], text(5, 9)))).toBeUndefined();
	});

	it('lose no line: one without a place stays where it was written', () => {
		const page = pageOf([...text(0, 4), { left: 'Per Olssons hemman' }, ...text(5, 9)]);
		page.lines[2]!.words = undefined;
		const ids = notesApart(page)!.flatMap(({ lineIds }) => lineIds);
		expect(ids.toSorted((a, b) => a - b)).toEqual(page.lines.map(({ id }) => id));
	});
});
