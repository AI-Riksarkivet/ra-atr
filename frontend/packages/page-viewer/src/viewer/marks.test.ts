import { describe, expect, it } from 'vitest';
import {
	STYLE_DIMMED,
	STYLE_HIDDEN,
	STYLE_HOVERED,
	STYLE_PROPOSAL,
	STYLE_SELECTED,
} from '#lib/gpu/labels/style.ts';
import type { Line, LineGroup, Page } from '@ra-atr/document';
import {
	foundWords,
	groupArea,
	inFocus,
	standsOut,
	lineArea,
	markFlags,
	NO_FOCUS,
	pageMarks,
	Placed,
	samePlace,
	textSize,
	wordArea,
	type Mark,
	type Only,
	type Showing,
} from './marks.ts';

const line = (id: number, over: Partial<Line> = {}): Line => ({
	id,
	bbox: { x: 10, y: 20 * id, w: 100, h: 15, confidence: 0.9 },
	text: `line ${id}`,
	confidence: 0.9,
	complete: true,
	...over,
});

const group = (id: string, lineIds: number[], over: Partial<LineGroup> = {}): LineGroup => ({
	id,
	name: id,
	lineIds,
	collapsed: false,
	rect: { x: 0, y: 0, w: 200, h: 300 },
	...over,
});

const page = (groups: LineGroup[], lines: Line[]): Pick<Page, 'groups' | 'lines'> => ({
	groups,
	lines,
});

const ALL = { regions: true, lines: true, words: true, attention: false };
const NONE = { regions: false, lines: false, words: false, attention: false };

const kinds = (marks: readonly Mark[]): string[] => marks.map((mark) => mark.key);

/** Nothing is pointed at, searched for or left out, but for what is said. */
const showing = (now: Pick<Showing, 'placed'> & Partial<Showing>): Showing => ({
	focus: NO_FOCUS,
	shown: ALL,
	only: null,
	hidden: new Set(),
	found: new Set(),
	pulled: null,
	...now,
});

describe('pageMarks', () => {
	it('draws a region of the line pipeline and each of its lines', () => {
		const marks = pageMarks(page([group('a', [1, 2])], [line(1), line(2)]));
		expect(kinds(marks)).toEqual(['region:a', 'line:1', 'line:2']);
	});

	it('never draws a place for a line of a page-reader block', () => {
		const marks = pageMarks(page([group('a', [1, 2], { reader: true })], [line(1), line(2)]));
		expect(kinds(marks)).toEqual(['region:a']);
	});

	it('draws nothing for a page-reader block that is still being written', () => {
		const open = group('a', [1], { reader: true });
		delete open.rect;
		expect(pageMarks(page([open], [line(1)]))).toEqual([]);
	});

	it('draws a word once it has its place on the ink', () => {
		const read = line(1, {
			placed: true,
			words: [
				{ text: 'Anno', bbox: { x: 5, y: 6, w: 40, h: 12 } },
				{ text: '1684', bbox: { x: 50, y: 6, w: 0, h: 12 } },
			],
		});
		const marks = pageMarks(page([group('a', [1], { reader: true })], [read]));
		// The second word's box is empty: nothing to draw.
		expect(kinds(marks)).toEqual(['region:a', 'word:1:0']);
		read.placed = false;
		expect(kinds(pageMarks(page([group('a', [1], { reader: true })], [read])))).toEqual([
			'region:a',
		]);
	});

	it('draws a line that a person has written about where it stands, until its words have a place', () => {
		const word = (y: number, w = 40) => ({ text: 'Anno', bbox: { x: 5, y, w, h: 12 } });
		const read = (id: number, y: number) => line(id, { placed: true, words: [word(y)] });
		const written = line(3, { text: '' });
		const lines = [read(1, 20), read(2, 60), written, line(4)];
		const doc = page([group('a', [1, 3, 2, 4], { reader: true })], lines);
		const drawn = (): unknown[] =>
			pageMarks(doc).flatMap((mark) => (mark.line === 3 ? [[mark.key, mark.box]] : []));
		const about = [['line:3', { x: 0, y: 32, w: 200, h: 28 }]];
		expect(drawn()).toEqual(about);
		// Of one that a model has read, and that has no place, nobody knows that it follows the one before it.
		expect(kinds(pageMarks(doc))).not.toContain('line:4');
		Object.assign(written, { text: 'Anno', edited: true });
		expect(drawn()).toEqual(about);
		// It was looked for on the ink, and is not there.
		Object.assign(written, { placed: true, words: [word(40, 0)] });
		expect(drawn()).toEqual(about);
		written.words = [word(41)];
		expect(drawn()).toEqual([['word:3:0', { x: 5, y: 41, w: 40, h: 12 }]]);
	});

	it('says which places are only thought: nobody can move a line that has none of its own yet', () => {
		const found = line(1, { placed: true, words: [at(5)] });
		const nobody = { x: 10, y: 40, w: 100, h: 15, confidence: 0 };
		const begun = line(2, { text: '', edited: true, bbox: nobody });
		const thought = (reader: boolean): unknown[] =>
			pageMarks(page([group('a', [1, 2], { reader })], [found, begun])).flatMap((mark) =>
				mark.kind === 'line' ? [[mark.line, mark.isThought]] : [],
			);
		expect(thought(true)).toEqual([[2, true]]);
		expect(thought(false)).toEqual([
			[1, false],
			[2, true],
		]);
		begun.text = 'Anno';
		expect(thought(false)).toEqual([
			[1, false],
			[2, false],
		]);
	});

	const at = (x: number, w = 40) => ({ text: 'x', bbox: { x, y: 10, w, h: 10 } });

	it("draws the cells of a table's row round their words, where these have a place", () => {
		const row = line(1, {
			text: 'Anders Persson\t12\t\tdaler',
			placed: true,
			words: [at(0), at(50), at(100), at(200, 0)],
		});
		const marks = pageMarks(page([group('a', [1], { reader: true })], [row])).slice(1);
		expect(marks.map(({ key, cell, isAlone }) => [key, cell, isAlone])).toEqual([
			['cell:1:0', 0, false],
			['cell:1:1', 1, false],
			['word:1:0', 0, false],
			['word:1:1', 0, false],
			['word:1:2', 1, true],
		]);
		expect(marks[0]?.box).toEqual({ x: -2, y: 8, w: 94, h: 14 });
	});

	it('draws no cells where the words are not those of the text', () => {
		const row = line(1, { text: 'Anders Persson\t12', placed: true, words: [at(0), at(100)] });
		const marks = pageMarks(page([group('a', [1], { reader: true })], [row]));
		expect(marks.map(({ key, cell }) => [key, cell])).toEqual([
			['region:a', null],
			['word:1:0', null],
			['word:1:1', null],
		]);
	});

	it('marks a line that was found and not read yet', () => {
		const marks = pageMarks(page([group('a', [1])], [line(1, { text: '', complete: false })]));
		expect(marks[1]?.waiting).toBe(true);
	});

	it('leaves out a line its group names and the page does not hold', () => {
		expect(kinds(pageMarks(page([group('a', [1, 9])], [line(1)])))).toEqual(['region:a', 'line:1']);
	});

	it('uses the detector outline where there is one', () => {
		const polygon = [
			{ x: 0, y: 0 },
			{ x: 9, y: 1 },
			{ x: 8, y: 7 },
		];
		const [, mark] = pageMarks(
			page(
				[group('a', [1])],
				[line(1, { bbox: { x: 0, y: 0, w: 9, h: 7, confidence: 1, polygon } })],
			),
		);
		expect(mark?.outline).toEqual([0, 0, 9, 1, 8, 7]);
	});
});

describe('markFlags', () => {
	const doc = page([group('a', [1, 2])], [line(1), line(2, { text: '', complete: false })]);
	const marks = pageMarks(doc);
	const placed = new Placed(doc, marks);
	const flags = (focus = NO_FOCUS, shown = ALL) =>
		marks.map((mark) => markFlags(mark, showing({ focus, shown, placed })));

	it('draws an unread line as a proposal', () => {
		expect(flags()).toEqual([0, 0, STYLE_PROPOSAL]);
	});

	it('hides what is switched off, and still shows the line pointed at', () => {
		expect(flags({ ...NO_FOCUS, hoveredLine: 1 }, NONE)).toEqual([
			STYLE_HIDDEN,
			STYLE_HOVERED,
			STYLE_HIDDEN,
		]);
	});

	it('draws the chosen line as chosen', () => {
		expect(flags({ ...NO_FOCUS, chosenLine: 1 })).toEqual([0, STYLE_SELECTED, STYLE_PROPOSAL]);
	});

	it('does not draw the one that is being pulled: that is drawn as it is by now', () => {
		const focus = { ...NO_FOCUS, chosenLine: 1 };
		const now = showing({ focus, placed, pulled: 'line:1' });
		expect(marks.map((mark) => markFlags(mark, now))).toEqual([0, STYLE_HIDDEN, STYLE_PROPOSAL]);
	});

	it('points at the block for a line without a place', () => {
		const read = page([group('a', [1], { reader: true })], [line(1)]);
		const only = pageMarks(read);
		const at = new Placed(read, only);
		const flagsOf = (focus: typeof NO_FOCUS) =>
			markFlags(only[0]!, showing({ focus, shown: NONE, placed: at }));
		expect(flagsOf({ ...NO_FOCUS, hoveredLine: 1 })).toBe(STYLE_HOVERED);
		expect(flagsOf({ ...NO_FOCUS, chosenLine: 1 })).toBe(STYLE_SELECTED);
	});

	const words = [
		{ text: 'Anno', bbox: { x: 5, y: 6, w: 40, h: 12 } },
		{ text: '1684', bbox: { x: 50, y: 6, w: 40, h: 12 } },
	];
	const byWords = page([group('a', [1], { reader: true })], [line(1, { words, placed: true })]);
	const its = pageMarks(byWords);
	const itsPlaced = new Placed(byWords, its);
	const onLine = { ...NO_FOCUS, chosenLine: 1 };
	const onWord = { ...onLine, chosenWord: { line: 1, word: 0 } };

	it('points at a line by its words where they are known, and at one word alone where that is meant', () => {
		const of = (focus: typeof NO_FOCUS, shown = NONE) =>
			its.map((mark) => markFlags(mark, showing({ focus, shown, placed: itsPlaced })));
		expect(of(NO_FOCUS)).toEqual([STYLE_HIDDEN, STYLE_HIDDEN, STYLE_HIDDEN]);
		expect(of({ ...NO_FOCUS, hoveredLine: 1 })).toEqual([
			STYLE_HIDDEN,
			STYLE_HOVERED,
			STYLE_HOVERED,
		]);
		expect(of(onLine)).toEqual([STYLE_HIDDEN, STYLE_SELECTED, STYLE_SELECTED]);
		expect(of(onLine, ALL)).toEqual([0, STYLE_SELECTED, STYLE_SELECTED]);
		expect(of({ ...NO_FOCUS, hoveredLine: 1, hoveredWord: { line: 1, word: 1 } })).toEqual([
			STYLE_HIDDEN,
			STYLE_HIDDEN,
			STYLE_HOVERED,
		]);
		expect(of(onWord)).toEqual([STYLE_HIDDEN, STYLE_SELECTED, STYLE_HIDDEN]);
	});

	it('leaves it to the glow to point at a line, where the model said where it looked', () => {
		const looked = { spot: [64, 16] as [number, number], at: Float32Array.of(20, 10, 0.5) };
		const read = page(
			[group('a', [1], { reader: true })],
			[line(1, { words: [{ ...words[0]!, looked }, words[1]!], placed: true })],
		);
		const all = pageMarks(read);
		const shown = { ...NONE, attention: true };
		expect(all.map((mark) => mark.looked)).toEqual([null, looked, null]);
		const now = showing({ focus: onLine, shown, placed: new Placed(read, all) });
		expect(all.map((mark) => markFlags(mark, now))).toEqual([
			STYLE_HIDDEN,
			STYLE_HIDDEN,
			STYLE_SELECTED,
		]);
	});

	it('lets the other words step back from those that were found', () => {
		const found = foundWords([
			{ rect: words[1]!.bbox, word: { line: 1, word: 1 } },
			{ rect: words[0]!.bbox, word: null },
		]);
		const of = (focus: typeof NO_FOCUS, shown: typeof ALL) =>
			its
				.slice(1)
				.map((mark) => markFlags(mark, showing({ focus, shown, placed: itsPlaced, found })));
		expect(of(NO_FOCUS, ALL)).toEqual([STYLE_DIMMED, 0]);
		expect(of(onWord, ALL)).toEqual([STYLE_SELECTED, 0]);
		expect(of(NO_FOCUS, NONE)).toEqual([STYLE_HIDDEN, STYLE_HIDDEN]);
		// In the chosen line they are told from its other words.
		expect(of(onLine, ALL)).toEqual([STYLE_SELECTED, 0]);
		expect(of(onLine, NONE)).toEqual([STYLE_SELECTED, STYLE_HIDDEN]);
	});

	it('lets lines and blocks step back from what was found on all of the page', () => {
		const text = page([group('a', [1, 2])], [line(1), line(2, { words, placed: true })]);
		const all = pageMarks(text);
		const found = foundWords([{ rect: words[0]!.bbox, word: { line: 2, word: 0 } }]);
		const of = (more: Partial<Showing>) => {
			const now = showing({ placed: new Placed(text, all), shown: ALL, found, ...more });
			return Object.fromEntries(all.map((mark) => [mark.key, markFlags(mark, now)]));
		};
		const marks = of({});
		expect([marks['region:a'], marks['line:1'], marks['line:2'], marks['word:2:0']]).toEqual([
			STYLE_DIMMED,
			STYLE_DIMMED,
			STYLE_DIMMED,
			0,
		]);
		expect(of({ focus: onLine })['line:1']).toBe(STYLE_SELECTED);
		// Where it is a part of the page that is asked for, that part stands out.
		const only = { groups: new Set(['a']), lines: new Set([2]), eachLine: false };
		expect([of({ only })['line:1'], of({ only })['line:2']]).toEqual([STYLE_DIMMED, 0]);
	});

	describe('while a part of the page is asked for', () => {
		const two = page(
			[group('a', [1, 2]), group('b', [3], { reader: true })],
			[line(1), line(2), line(3, { words, placed: true })],
		);
		const all = pageMarks(two);
		const at = new Placed(two, all);
		const of = (only: Partial<Only>, shown = ALL, focus = NO_FOCUS) => {
			const asked = { groups: new Set(['a']), lines: new Set([1]), eachLine: false, ...only };
			const now = showing({ placed: at, shown, focus, only: asked });
			return Object.fromEntries(all.map((mark) => [mark.key, markFlags(mark, now)]));
		};

		it('lets the blocks, lines and words outside it step back', () => {
			expect(of({})).toEqual({
				'region:a': 0,
				'line:1': 0,
				'line:2': STYLE_DIMMED,
				'region:b': STYLE_DIMMED,
				'word:3:0': STYLE_DIMMED,
				'word:3:1': STYLE_DIMMED,
			});
		});

		it('still shows in full what is pointed at', () => {
			expect(of({}, ALL, { ...NO_FOCUS, hoveredLine: 2 })['line:2']).toBe(STYLE_HOVERED);
		});

		it('draws the lines that are asked for one by one, by their words where they have no place', () => {
			const only = { groups: new Set(['a', 'b']), lines: new Set([1, 3]), eachLine: true };
			expect(of(only, { ...NONE, regions: true })).toEqual({
				'region:a': 0,
				'line:1': 0,
				'line:2': STYLE_HIDDEN,
				'region:b': 0,
				'word:3:0': 0,
				'word:3:1': 0,
			});
		});
	});

	describe('of a kind that is hidden', () => {
		const table = { blockClass: 'Table' };
		const lookedAt = page(
			[group('a', [1], table), group('b', [2], { ...table, reader: true }), group('c', [])],
			[line(1), line(2, { words, placed: true })],
		);
		const all = pageMarks(lookedAt);
		const at = new Placed(lookedAt, all);
		const drawn = (now: Partial<Showing>) => {
			const flags = showing({ placed: at, hidden: new Set(['table']), ...now });
			return all.flatMap((mark) =>
				markFlags(mark, flags) & STYLE_HIDDEN ? [] : [`${mark.key} ${markFlags(mark, flags)}`],
			);
		};

		it('draws nothing of a block', () => {
			expect(all.map(({ block }) => block)).toEqual([
				'table',
				'table',
				'table',
				'table',
				'table',
				'',
			]);
			expect(drawn({})).toEqual(['region:c 0']);
		});

		it('still draws what is pointed at or chosen', () => {
			expect(drawn({ focus: { ...NO_FOCUS, hoveredGroup: 'a', chosenLine: 1 } })).toEqual([
				`region:a ${STYLE_HOVERED}`,
				`line:1 ${STYLE_SELECTED}`,
				'region:c 0',
			]);
		});

		it('still draws the lines that are asked for one by one', () => {
			const only = { groups: new Set(['a', 'b']), lines: new Set([1, 2]), eachLine: true };
			expect(drawn({ only })).toEqual([
				'line:1 0',
				'word:2:0 0',
				'word:2:1 0',
				`region:c ${STYLE_DIMMED}`,
			]);
		});
	});

	describe("in a table's row", () => {
		const at = (x: number) => ({ text: 'x', bbox: { x, y: 10, w: 40, h: 10 } });
		const row = line(1, {
			text: 'Anders Persson\t12\t',
			placed: true,
			words: [at(0), at(50), at(100)],
		});
		const table = page([group('a', [1], { reader: true })], [row]);
		const all = pageMarks(table);
		const placed = new Placed(table, all);
		const onRow = { ...NO_FOCUS, hoveredLine: 1 };
		const inCell = (cell: number) => ({ ...onRow, hoveredCell: { line: 1, cell } });
		/** What is drawn while nothing is switched on, and which words glow. */
		const drawn = (focus: typeof NO_FOCUS, shown = NONE) => {
			const now = showing({ focus: placed.onPage(focus), shown, placed });
			const flags = all.map((mark) => [mark.key, markFlags(mark, now)] as const);
			return Object.fromEntries(flags.filter(([, how]) => !(how & STYLE_HIDDEN)));
		};
		const glowing = (focus: typeof NO_FOCUS) =>
			all.flatMap(({ word, ...mark }) =>
				word !== null && inFocus({ ...mark, word }, placed.onPage(focus)) ? word : [],
			);

		it('a cell is drawn where it is pointed at or chosen, and never else', () => {
			expect(drawn(NO_FOCUS, { ...ALL, words: false })).toEqual({ 'region:a': 0 });
			expect(drawn(inCell(0))).toEqual({ 'cell:1:0': STYLE_HOVERED });
			const chosen = { ...NO_FOCUS, chosenLine: 1, chosenCell: { line: 1, cell: 1 } };
			expect(drawn(chosen)).toEqual({ 'cell:1:1': STYLE_SELECTED });
			expect([glowing(inCell(0)), glowing(chosen)]).toEqual([[0, 1], [2]]);
		});

		it('one word of many is drawn in its cell, and a single one is the cell', () => {
			const onWord = (cell: number, word: number) => ({
				...inCell(cell),
				hoveredWord: { line: 1, word },
			});
			expect(drawn(onWord(0, 1))).toEqual({
				'cell:1:0': STYLE_HOVERED,
				'word:1:1': STYLE_HOVERED,
			});
			expect(drawn(onWord(1, 2))).toEqual({ 'cell:1:1': STYLE_HOVERED });
			expect([glowing(onWord(0, 1)), glowing(onWord(1, 2))]).toEqual([[1], [2]]);
			const chosen = { chosenCell: { line: 1, cell: 0 }, chosenWord: { line: 1, word: 1 } };
			expect(glowing({ ...NO_FOCUS, chosenLine: 1, ...chosen })).toEqual([1]);
		});

		it('the row stands for a cell that is empty', () => {
			expect(drawn(inCell(2))).toEqual({
				'word:1:0': STYLE_HOVERED,
				'word:1:1': STYLE_HOVERED,
				'word:1:2': STYLE_HOVERED,
			});
			expect(drawn(inCell(2))).toEqual(drawn(onRow));
			expect(glowing(inCell(2))).toEqual([0, 1, 2]);
			expect(glowing({ ...NO_FOCUS, chosenLine: 1, chosenCell: { line: 1, cell: 2 } })).toEqual([
				0, 1, 2,
			]);
			expect(placed.cellArea({ line: 1, cell: 2 })).toBeNull();
			expect(placed.cellArea({ line: 1, cell: 1 })).toEqual({ x: 98, y: 8, w: 44, h: 14 });
		});
	});

	it('has a word in focus with its line or block, or alone', () => {
		const of = (focus: typeof NO_FOCUS) => its.slice(1).map((mark) => inFocus(mark, focus));
		expect(of(NO_FOCUS)).toEqual([false, false]);
		expect(of(onLine)).toEqual([true, true]);
		expect(of(onWord)).toEqual([true, false]);
		expect(of({ ...onWord, hoveredGroup: 'a' })).toEqual([true, true]);
		expect(of({ ...onWord, hoveredLine: 1, hoveredWord: { line: 1, word: 1 } })).toEqual([
			true,
			true,
		]);
	});

	it('lights up the word that is pointed at, and nothing for the line or the region that the pointer passes', () => {
		const of = (focus: typeof NO_FOCUS) => its.slice(1).map((mark) => standsOut(mark, focus));
		expect(of({ ...NO_FOCUS, hoveredGroup: 'a' })).toEqual([false, false]);
		expect(of({ ...NO_FOCUS, hoveredLine: 1 })).toEqual([false, false]);
		expect(of({ ...NO_FOCUS, hoveredLine: 1, hoveredWord: { line: 1, word: 1 } })).toEqual([
			false,
			true,
		]);
		expect(of({ ...NO_FOCUS, chosenLine: 1 })).toEqual([true, true]);
	});

	it('shows the chosen word alone in a line that has a mark of its own', () => {
		const read = page([group('a', [1])], [line(1, { words, placed: true })]);
		const all = pageMarks(read);
		const at = new Placed(read, all);
		const chosen = { ...NO_FOCUS, chosenLine: 1, chosenWord: { line: 1, word: 1 } };
		const now = showing({ focus: chosen, shown: NONE, placed: at });
		expect(all.map((mark) => markFlags(mark, now))).toEqual([
			STYLE_HIDDEN,
			STYLE_SELECTED,
			STYLE_HIDDEN,
			STYLE_SELECTED,
		]);
	});
});

describe('geometry', () => {
	it('takes the box round the lines for a saved region without a rectangle of its own', () => {
		const empty = { x: 0, y: 0, w: 0, h: 0 };
		const sizeless = line(2, { bbox: { ...empty, confidence: 1 } });
		const [region] = pageMarks(
			page([group('a', [1, 2, 3], { rect: empty })], [line(1), sizeless, line(3)]),
		);
		expect(region?.box).toEqual({ x: 10, y: 20, w: 100, h: 55 });
	});

	it('sees a moved box as another place and a new text as the same', () => {
		const [, before] = pageMarks(page([group('a', [1])], [line(1)]));
		const [, reworded] = pageMarks(page([group('a', [1])], [line(1, { text: 'other' })]));
		const [, moved] = pageMarks(
			page([group('a', [1])], [line(1, { bbox: { x: 11, y: 20, w: 100, h: 15, confidence: 1 } })]),
		);
		expect(samePlace(before!, reworded!)).toBe(true);
		expect(samePlace(before!, moved!)).toBe(false);
	});

	it('finds a line by its box, by its words, or by its block', () => {
		const words = [
			{ text: 'Anno', bbox: { x: 5, y: 6, w: 40, h: 12 } },
			{ text: '1684', bbox: { x: 50, y: 8, w: 40, h: 12 } },
		];
		const doc = page(
			[group('a', [1]), group('b', [2, 3], { reader: true, rect: { x: 1, y: 2, w: 3, h: 4 } })],
			[line(1), line(2, { words, placed: true }), line(3)],
		);
		const marks = pageMarks(doc);
		const placed = new Placed(doc, marks);
		expect(lineArea(marks, placed, 1)).toMatchObject({ x: 10, y: 20, w: 100, h: 15 });
		expect(lineArea(marks, placed, 2)).toEqual({ x: 5, y: 6, w: 85, h: 14 });
		expect(lineArea(marks, placed, 3)).toEqual({ x: 1, y: 2, w: 3, h: 4 });
		expect(lineArea(marks, placed, 9)).toBeNull();
		expect(wordArea(marks, { line: 2, word: 1 })).toEqual({ x: 50, y: 8, w: 40, h: 12 });
		expect(wordArea(marks, { line: 1, word: 0 })).toBeNull();
		expect(groupArea(marks, null)).toBeNull();
	});

	it('knows how large the text is: a middling word, and nearly the widest line', () => {
		const word = (x: number, w: number, h: number) => ({ text: 'a', bbox: { x, y: 0, w, h } });
		const read = (id: number, wide: number) =>
			line(id, { placed: true, words: [word(0, 10, 20), word(20, wide - 20, 24)] });
		const reader = group('b', [2, 3, 4], { reader: true });
		// A heading in large letters over the whole page counts for one.
		const heading = line(4, { placed: true, words: [word(0, 900, 90)] });
		const marks = pageMarks(page([reader], [read(2, 200), read(3, 300), heading]));
		expect(textSize(marks)).toEqual({ high: 24, wide: 300 });
		// Lines of 100 to 1100 pixels, each a little higher than the one before.
		const ids = Array.from({ length: 11 }, (_, i) => i + 1);
		const boxed = ids.map((id) =>
			line(id, { bbox: { x: 0, y: 40 * id, w: 100 * id, h: 14 + id, confidence: 1 } }),
		);
		expect(textSize(pageMarks(page([group('a', ids)], boxed)))).toEqual({ high: 20, wide: 1000 });
		expect(textSize(pageMarks(page([group('a', [])], [])))).toBeNull();
	});
});
