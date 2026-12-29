/** Words drawn on a page and placed again: from the line's outline, from bad guesses, or from a text read as one line. */
import { boundsOf } from '@ra-atr/document';
import { describe, expect, it } from 'vitest';
import type { Rect } from '@ra-atr/document';
import { check, draw, TEXT, type Drawn } from './fixtures.ts';
import { placeOnPage, type LineToPlace } from './page.ts';

/** What a page reader gives for drawn lines that it wrote as one: all of the words, and the block round them. */
function asOneLine(lines: Drawn['lines'], id = 'g') {
	const near = lines.flatMap(({ boxes }) => boxes);
	const { x, y, w, h } = boundsOf(near)!;
	const rect = { x: x - 10, y: y - 10, w: w + 20, h: h + 20 };
	const words = lines.flatMap(({ words }) => words);
	return { words, near, block: { id, rect, lines: 1 } } satisfies LineToPlace;
}

describe('placeOnPage', () => {
	it.each([0, 0.04, -0.06])('finds every word of outlined lines that slope %f', (slope) => {
		const drawn = draw({ slope });
		const lines = drawn.lines.map(({ words, outline }): LineToPlace => ({ words, outline }));
		expect(check(drawn, placeOnPage(drawn.page, lines))).toBeGreaterThan(0.8);
	});

	it('finds them from guesses that are off by a word and half a line', () => {
		const drawn = draw({ slope: 0.02 });
		const block = { id: 'g', rect: { x: 40, y: 20, w: 1100, h: 560 }, lines: TEXT.length };
		const lines = drawn.lines.map(({ words, boxes }, i): LineToPlace => ({
			words,
			block,
			near: boxes.map(({ x, y, w, h }, k) => ({
				x: x + [50, -40, 30, -60][(i + k) % 4]!,
				y: y + [18, -15, 22, -8, 5][(i * 2 + k) % 5]!,
				w: w * 0.7,
				h: h + 10,
			})),
		}));
		expect(check(drawn, placeOnPage(drawn.page, lines))).toBeGreaterThan(0.8);
	});

	it('finds a word that nothing is known of between those that have a guess', () => {
		const drawn = draw({});
		const lines = drawn.lines.map(({ words, boxes }): LineToPlace => ({
			words,
			near: boxes.map((box, k) => (k === 0 || k === 2 ? null : box)),
		}));
		expect(check(drawn, placeOnPage(drawn.page, lines))).toBeGreaterThan(0.8);
	});

	describe('finds the words of a line of which only the room between two others is known', () => {
		const drawn = draw({ reaching: true, pitch: 60 });
		const block = { id: 'g', rect: { x: 40, y: 20, w: 1100, h: 360 }, lines: TEXT.length };
		/** How well the lines of `rows` are found that a person has written, `count` words of each, while those are missing. */
		const found = (rows: readonly number[], missing = rows, count = 9) => {
			const [first, last] = [missing[0]!, missing.at(-1)!];
			const room = { x: 40, y: 60 + 60 * first, w: 1100, h: 40 + 60 * (last - first) };
			const lines = drawn.lines.flatMap(({ words, boxes }, i): LineToPlace[] => {
				if (!missing.includes(i)) return [{ words, near: boxes, block }];
				const about = { room, nth: rows.indexOf(i), of: rows.length, high: 40 };
				return rows.includes(i) ? [{ words: words.slice(0, count), about, block }] : [];
			});
			const written = rows.map((i) => {
				const { words, boxes, outline } = drawn.lines[i]!;
				return { words: words.slice(0, count), boxes: boxes.slice(0, count), outline };
			});
			const at = lines.findIndex(({ about }) => about);
			const got = placeOnPage(drawn.page, lines).slice(at, at + rows.length);
			return check({ ...drawn, lines: written }, got);
		};

		it('also where the rest of its row is another line', () => {
			expect(found([2])).toBeGreaterThan(0.6);
			expect(found([2], [2], 3)).toBeGreaterThan(0.6);
		});

		it('after a wide space into which the row above it hangs down', () => {
			const hand = { reaching: true, pitch: 60 };
			const apart = draw(
				{ text: TEXT.slice(0, 2), ...hand },
				{ text: TEXT.slice(2), y: 290, ...hand },
			);
			const own = { ...block, rect: { ...block.rect, h: 440 } };
			const about = { room: { x: 40, y: 160, w: 1100, h: 170 }, nth: 0, of: 1, high: 40 };
			const lines = apart.lines.map(({ words, boxes }, i): LineToPlace => {
				return { words, block: own, ...(i === 2 ? { about } : { near: boxes }) };
			});
			const got = placeOnPage(apart.page, lines).slice(2, 3);
			expect(check({ ...apart, lines: apart.lines.slice(2, 3) }, got)).toBeGreaterThan(0.6);
		});

		it('on the first row of writing there where several are missing, and the next on the next', () => {
			expect(found([1], [1, 2, 3])).toBeGreaterThan(0.6);
			expect(found([1, 2], [1, 2, 3])).toBeGreaterThan(0.6);
		});
	});

	/** The boxes of a text that was read as one line, by the lines it was drawn in. */
	const byLine = ({ lines }: Drawn, boxes: (Rect | null)[]) => {
		let at = 0;
		return lines.map(({ words }) => boxes.slice(at, (at += words.length)));
	};

	it('finds the rows of a paragraph that was read as one line', () => {
		const drawn = draw({ slope: 0.02, pitch: 48 });
		const line = asOneLine(drawn.lines);
		// The model looks a word beside the right one, and at every fourth word somewhere else altogether.
		const near = line.near.map((box, k) =>
			k % 4 === 3
				? { ...box, x: (box.x * 7) % 900, y: [650, 20, 300][k % 3]! }
				: { ...box, x: box.x + [60, -50, 40][k % 3]!, y: box.y + [10, -15, 8][k % 3]! },
		);
		const [boxes] = placeOnPage(drawn.page, [{ ...line, near }]);
		expect(check(drawn, byLine(drawn, boxes!))).toBeGreaterThan(0.8);
	});

	it("leaves out where a model looked outside of a word's block", () => {
		const drawn = draw({ text: TEXT.slice(0, 1), y: 80 }, { text: TEXT.slice(1), y: 300 });
		const title = asOneLine(drawn.lines.slice(0, 1), 'title');
		const text = asOneLine(drawn.lines.slice(1), 'text');
		// Of the title's words it looks at all but the first in the text under it.
		const near = title.near.map((box, k) => (k === 0 ? box : { ...box, y: 300 + 100 * (k % 2) }));
		const got = placeOnPage(drawn.page, [{ ...title, near }, text]);
		expect(check(drawn, byLine(drawn, got.flat()))).toBeGreaterThan(0.8);
	});

	it('shows a word that goes on in the next row where most of it stands', () => {
		const text = ['protokoll hållet vid sam-', 'manträde med ledamöter', 'från länet om fråga'];
		const drawn = draw({ text, pitch: 48 });
		const { words, near, block } = asOneLine(drawn.lines);
		const at = words.indexOf('sam-');
		const [boxes] = placeOnPage(drawn.page, [
			{
				words: words.toSpliced(at, 2, 'sammanträde'),
				near: near.toSpliced(at + 1, 1),
				block,
			},
		]);
		// Everything as it was drawn, with nothing for the word's first three letters.
		const first = drawn.lines[0]!;
		const without = { words: first.words.slice(0, -1), boxes: first.boxes.slice(0, -1) };
		const shown = { ...drawn, lines: drawn.lines.with(0, { ...first, ...without }) };
		expect(check(shown, byLine(shown, boxes!))).toBeGreaterThan(0.8);
	});

	it('gives each size of writing on a page its own rows', () => {
		const drawn = draw(
			{ text: ['Dombok från Berga'], y: 70, letter: 40 },
			{ text: TEXT, y: 200, pitch: 48 },
			{ text: TEXT, y: 500, letter: 10, pitch: 24 },
		);
		const of = (from: number, to?: number) => asOneLine(drawn.lines.slice(from, to), `g${from}`);
		const lines = [of(0, 1), of(1, 6), of(6)];
		expect(check(drawn, byLine(drawn, placeOnPage(drawn.page, lines).flat()))).toBeGreaterThan(0.8);
	});

	it('tells the size of a row alone by its letters, however high its block is', () => {
		const drawn = draw({ text: ['Dombok från Berga'], y: 100, letter: 40 });
		const line = asOneLine(drawn.lines);
		const highs = [70, 150].map((h) => {
			const block = { ...line.block, rect: { ...line.block.rect, y: 100 - h / 2, h } };
			const got = placeOnPage(drawn.page, [{ ...line, block }]);
			expect(check(drawn, got)).toBeGreaterThan(0.8);
			return got[0]![0]!.h;
		});
		expect(highs[1]).toBeCloseTo(highs[0]!, 0);
	});

	it('takes the rows of print as they stand on the ink, wherever the model looked', () => {
		const drawn = draw({ pitch: 48 });
		const { block } = asOneLine(drawn.lines);
		// All but the first line are looked at where the one before them stands.
		const lines = drawn.lines.map(({ words, boxes }, i): LineToPlace => ({
			words,
			near: boxes.map((box) => ({ ...box, y: box.y - (i > 0 ? 40 : 0) })),
			block: { ...block, lines: drawn.lines.length },
		}));
		expect(check(drawn, placeOnPage(drawn.page, lines))).toBeGreaterThan(0.8);
	});

	it('goes by where the model looked in a hand, where a number beside a row is a line of its own', () => {
		const hand = { letter: 18, reaching: true };
		const drawn = draw({ text: ['25'], x: 60, y: 70, ...hand }, { x: 160, y: 80, ...hand });
		const { block } = asOneLine(drawn.lines);
		// The last row was not read: there are as many rows as lines.
		const lines = drawn.lines.slice(0, -1);
		const known = lines.map(({ words, boxes }): LineToPlace => {
			return { words, near: boxes, block: { ...block, lines: lines.length } };
		});
		// All on their rows; how far a short word reaches is not to be told among so many strokes.
		check({ ...drawn, lines }, placeOnPage(drawn.page, known));
	});

	it('leaves the row of a line out that nothing is known of', () => {
		const drawn = draw({ pitch: 48 });
		const { block } = asOneLine(drawn.lines);
		const lines = drawn.lines.toSpliced(2, 1);
		const known = lines.map(({ words, boxes }): LineToPlace => {
			return { words, near: boxes, block: { ...block, lines: drawn.lines.length } };
		});
		expect(check({ ...drawn, lines }, placeOnPage(drawn.page, known))).toBeGreaterThan(0.8);
	});

	it('finds what is written light on a dark ground beside what is written dark', () => {
		const drawn = draw({ text: TEXT.slice(0, 2), light: true }, { text: TEXT.slice(2), y: 300 });
		const lines = [drawn.lines.slice(0, 2), drawn.lines.slice(2)].map((of, i) =>
			asOneLine(of, `g${i}`),
		);
		expect(check(drawn, byLine(drawn, placeOnPage(drawn.page, lines).flat()))).toBeGreaterThan(0.8);
	});

	it.each([true, false])('comes to an end where a block has no extent (a table: %s)', (table) => {
		const { page, lines } = draw({});
		const { words, near } = asOneLine(lines);
		const block = { id: 'g', rect: { x: 60, y: 80, w: 0, h: 0 }, lines: 1, table };
		expect(placeOnPage(page, [{ words, near, block }])[0]).toHaveLength(words.length);
	});

	it('gives nothing to lines that nothing is known of, or with no ink', () => {
		const { page, lines } = draw({});
		const [{ words }, ...others] = lines as [Drawn['lines'][number], ...Drawn['lines']];
		const known = others.map(({ words, outline }): LineToPlace => ({ words, outline }));
		const got = placeOnPage(page, [{ words }, ...known]);
		expect(got[0]).toEqual(words.map(() => null));
		expect(got[1]!.every((box) => box !== null)).toBe(true);
		const blank = { ...page, data: page.data.map(() => 200) };
		expect(
			placeOnPage(blank, others)
				.flat()
				.every((box) => box === null),
		).toBe(true);
		expect(placeOnPage(page, [])).toEqual([]);
	});
});
