import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asRead, isSeen, partsOf, taggedIn } from '@ra-atr/document';
import type { ImageDocument, Line, TextVersion } from '#lib/types.ts';
import { contentOf, linesInOrder, putBack } from './content.ts';
import { edits, type Replacement, type Turned } from './edits.svelte.ts';
import { library, type Volume } from './library.svelte.ts';
import { aboutText, isByHand } from './versions.ts';
import { readBefore, type Cell, type Row } from './table-rows.ts';

const size = { width: 2000, height: 1000 };
const halves = partsOf({ as: 'pages', turn: 0, at: 0.5 }, size);

const line = (id: number, x: number): Line => ({
	id,
	bbox: { x, y: 100, w: 400, h: 40, confidence: 0.9 },
	text: `line ${id}`,
	confidence: 0.8,
	complete: true,
});

let volume: Volume;
let page: ImageDocument;

beforeEach(() => {
	library.remove('R1');
	const pages = [1, 2, 3].map((number) => ({ number, size }));
	volume = library.addArchive({ id: 'R1', title: 'Volume', pages });
	page = volume.pages[1];
	page.lines = [line(0, 100), line(1, 200), line(2, 1300)];
	page.groups = [
		{ id: 'group-1', name: 'left', lineIds: [0, 1], collapsed: false },
		{ id: 'group-2', name: 'right', lineIds: [2], collapsed: false },
	];
	[page.lineCounter, page.groupCounter] = [3, 2];
});

const texts = ({ lines }: ImageDocument) => lines.map(({ text }) => text);
const ids = () => volume.pages.map(({ id }) => id);

describe('a tag', () => {
	const named = () => page.lines.flatMap(taggedIn).map(({ kind, text }) => `${kind}: ${text}`);
	it('is put on words, taken back, and made again', () => {
		const before = contentOf(page);
		expect(edits.tag(page, page.lines[1], [0, 1], 'person')).toBe(true);
		expect(named()).toEqual(['person: line']);
		expect(edits.tag(page, page.lines[1], [0, 1], 'person')).toBe(false);
		// It says nothing of whether the text is right.
		expect(isSeen(page.lines[1])).toBe(false);
		edits.undo(page);
		expect(contentOf(page)).toEqual(before);
		edits.redo(page);
		expect(named()).toEqual(['person: line']);
	});
	it('stays on its word when the line is corrected, and comes back with Undo when that is gone', () => {
		edits.tag(page, page.lines[1], [1, 2], 'ship');
		edits.write(page, page.lines[1], 'a long line 1');
		expect(named()).toEqual(['ship: 1']);
		edits.write(page, page.lines[1], 'a long line');
		expect(named()).toEqual([]);
		edits.undo(page);
		expect(named()).toEqual(['ship: 1']);
	});
	it('is one of many that are put on at once, and are taken back at once', () => {
		edits.tag(page, page.lines[1], [0, 1], 'ship');
		edits.tagAll(page, [
			{ line: 1, tag: { kind: 'date', from: 1, to: 2 } },
			{ line: 2, tag: { kind: 'person', from: 0, to: 1 } },
			{ line: 2, tag: { kind: 'place', from: 1, to: 2 } },
			{ line: 99, tag: { kind: 'place', from: 0, to: 1 } },
		]);
		const all = ['ship: line', 'date: 1', 'person: line', 'place: 2'];
		expect(named()).toEqual(all);
		edits.undo(page);
		expect(named()).toEqual(['ship: line']);
		edits.redo(page);
		expect(named()).toEqual(all);
	});
	it('goes with its cell in a table', () => {
		page.lines[0].text = 'Rye\tAnna Berg\t12';
		page.lines[1].text = 'Oats\tErik\t9';
		edits.tag(page, page.lines[0], [1, 3], 'person');
		edits.changeTable(page, 'group-1', { line: 0, cell: 0 }, (rows) => ({
			rows: rows.map((row) => ({ ...row, cells: [row.cells[1]!, row.cells[0]!, row.cells[2]!] })),
			at: { row: 0, cell: 0 },
		}));
		expect(page.lines[0].text).toBe('Anna Berg\tRye\t12');
		expect(named()).toEqual(['person: Anna Berg']);
		edits.write(page, page.lines[0], 'Anna Borg\tRye\t12');
		expect(named()).toEqual(['person: Anna Borg']);
	});
});

describe('a correction', () => {
	it('is taken back and made again', () => {
		const before = contentOf(page);
		edits.write(page, page.lines[1], 'corrected');
		expect(page.lines[1]).toMatchObject({ text: 'corrected', edited: true, read: 'line 1' });
		const after = contentOf(page);
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: 1 });
		expect(edits.turned).toEqual({ page: page.id, line: 1 });
		expect(contentOf(page)).toEqual(before);
		edits.redo(page);
		expect(contentOf(page)).toEqual(after);
		expect(edits.canRedo(page)).toBe(false);
	});

	it('that writes what was there says that it is right', () => {
		edits.write(page, page.lines[0], 'line 0');
		expect(page.lines[0]).toMatchObject({ text: 'line 0', checked: true });
		expect(page.lines[0].edited).toBeUndefined();
	});

	it('of a page that is right as it stands is one step, and leaves what was corrected', () => {
		edits.write(page, page.lines[0], 'corrected');
		page.lines[2].complete = false;
		const before = contentOf(page);
		edits.check(page);
		expect(page.lines.map(({ checked, edited }) => [checked, edited])).toEqual([
			[undefined, true],
			[true, undefined],
			[undefined, undefined],
		]);
		edits.undo(page);
		expect(contentOf(page)).toEqual(before);
		edits.redo(page);
		// There is nothing left to say, and nothing to take back.
		const last = edits.last(page);
		edits.check(page);
		expect(edits.last(page)).toBe(last);
	});

	it('leaves the words where they are shown, until they are laid on the ink again', () => {
		const words = ['Kära', 'Svster'].map((text, i) => ({
			text,
			bbox: { x: 100 * i, y: 100, w: 90, h: 40 },
		}));
		Object.assign(page.lines[1], { text: 'Kära Svster', words, placed: true });
		edits.write(page, page.lines[1], 'Kära Syster');
		expect(page.lines[1]).toMatchObject({ placed: true, stale: true });
		expect(page.lines[1].words?.map(({ text, bbox }) => [text, bbox.x])).toEqual([
			['Kära', 0],
			['Syster', 100],
		]);
		edits.undo(page);
		expect(page.lines[1]).toMatchObject({ placed: true, words });
		expect(page.lines[1].stale).toBeUndefined();
	});

	it('of a line that says where the model looked is made like any other', () => {
		const words = ['Kära', 'Svster'].map((text, i) => ({
			text,
			bbox: { x: 100 * i, y: 100, w: 90, h: 40 },
			looked: { spot: [64, 16] as [number, number], at: Float32Array.of(100 * i, 120, 1) },
		}));
		Object.assign(page.lines[1], { text: 'Kära Svster', words, placed: true });
		edits.write(page, page.lines[1], 'Kära Syster');
		expect(page.lines[1].text).toBe('Kära Syster');
		expect(page.lines[1].words?.map(({ looked }) => looked)).toEqual([words[0].looked, undefined]);
		edits.undo(page);
		expect(page.lines[1]).toMatchObject({ text: 'Kära Svster', words });
	});

	it('back to what the model read is no correction any more', () => {
		edits.write(page, page.lines[0], 'other');
		edits.write(page, page.lines[0], 'line 0');
		expect(page.lines[0]).toMatchObject({ text: 'line 0', checked: true });
		expect([page.lines[0].edited, page.lines[0].read]).toEqual([undefined, undefined]);
	});
});

describe('a line that is taken over from another text', () => {
	const [taken, corrected] = ['the other text', 'my own'];
	const from = () => page.lines[1].takenFrom;

	it('says where it is from, until a person writes something else', async () => {
		await edits.write(page, page.lines[1], taken, 'Nemotron');
		expect(page.lines[1]).toMatchObject({ text: taken, edited: true, read: 'line 1' });
		expect(from()).toBe('Nemotron');
		await edits.write(page, page.lines[1], corrected);
		expect([page.lines[1].text, from()]).toEqual([corrected, undefined]);
		edits.undo(page);
		expect([page.lines[1].text, from()]).toEqual([taken, 'Nemotron']);
		edits.undo(page);
		expect([page.lines[1].text, from()]).toEqual(['line 1', undefined]);
	});

	it('is as it was read again where the other text has just that', async () => {
		await edits.write(page, page.lines[1], corrected);
		await edits.write(page, page.lines[1], 'line 1', 'Nemotron');
		expect(page.lines[1]).toMatchObject({ text: 'line 1', checked: true });
		expect([page.lines[1].edited, from()]).toEqual([undefined, undefined]);
	});
});

describe('a cell of a table that is corrected', () => {
	/** The second line is a row: 12 | 12 Olof | daler. The model doubted all of it. */
	beforeEach(() => {
		const words = ['12', '12', 'Olof', 'daler'].map((text, i) => ({
			text,
			bbox: { x: 100 * i, y: 100, w: 90, h: 40 },
			certainty: [0.5, 0.6, 0.4, 0.3][i],
		}));
		const row = { text: '12\t12 Olof\tdaler', words, placed: true, confidence: 0.45 };
		Object.assign(page.lines[1], row);
	});
	const row = () => page.lines[1];
	/** Of each word: what it is, how sure the model was of it, and where it stands. */
	const words = () => row().words!.map(({ text, certainty, bbox }) => [text, certainty, bbox.x]);

	it('leaves the others in the doubt that they were in', () => {
		edits.write(page, row(), '13\t12 Olof\tdaler');
		expect(words()).toEqual([
			['13', undefined, 0],
			// And not the word that was the same in the cell before.
			['12', 0.6, 100],
			['Olof', 0.4, 200],
			['daler', 0.3, 300],
		]);
		expect(row()).toMatchObject({ edited: true, read: '12\t12 Olof\tdaler' });
		expect(row().checked).toBeUndefined();
		expect(row().confidence).toBeCloseTo((1 + 0.6 + 0.4 + 0.3) / 4);
		edits.undo(page);
		expect(row()).toMatchObject({ text: '12\t12 Olof\tdaler', confidence: 0.45 });
		expect(words()[0]).toEqual(['12', 0.5, 0]);
	});

	it('is right as a whole, whichever of its words was wrong', () => {
		edits.write(page, row(), '12\t12 Olsson\tdaler');
		expect(words().map(([, certainty]) => certainty)).toEqual([0.5, undefined, undefined, 0.3]);
	});

	it('has nothing said of the others where a row gets more cells than it had', () => {
		edits.write(page, row(), '12\t12 Olof\tdaler\t\tmark');
		expect(words().map(([, certainty]) => certainty)).toEqual([0.5, 0.6, 0.4, 0.3, undefined]);
		// A tab was pasted into the second one.
		edits.write(page, row(), '12\t12\tOlof\tdaler\t\tmark');
		expect(words().map(([, certainty]) => certainty)).toEqual([
			0.5,
			undefined,
			undefined,
			0.3,
			undefined,
		]);
	});

	it('is no correction once it is written as it was read, and in no doubt then', () => {
		edits.write(page, row(), '13\t12 Olof\tdaler');
		edits.write(page, row(), '12\t12 Olof\tdaler');
		expect(row().edited).toBeUndefined();
		expect(words().map(([, certainty]) => certainty)).toEqual([undefined, 0.6, 0.4, 0.3]);
	});

	it('takes nothing back from a row that was found right', () => {
		edits.write(page, row(), row().text);
		expect(row().checked).toBe(true);
		edits.write(page, row(), '13\t12 Olof\tdaler');
		expect(row()).toMatchObject({ checked: true, edited: true });
	});

	it('leaves its row to be found right, also where no doubt is left in it', () => {
		for (const text of ['13\t12 Olof\tdaler', '13\t14 Olsson\tmark']) {
			edits.write(page, row(), text);
			edits.write(page, row(), text);
			expect(row()).toMatchObject({ checked: true, edited: true });
			// That it is so once more is nothing new.
			const last = edits.last(page);
			edits.write(page, row(), text);
			expect(edits.last(page)).toBe(last);
			edits.undo(page);
			expect(row().checked).toBeUndefined();
			edits.check(page);
			expect(row()).toMatchObject({ checked: true, edited: true });
			edits.undo(page);
			edits.undo(page);
		}
	});

	it('leaves the one between two that are written in one go as it was', () => {
		edits.write(page, row(), '13\t12 Olof\tmark');
		expect(words().map(([, certainty]) => certainty)).toEqual([undefined, 0.6, 0.4, undefined]);
	});

	it('has as many cells as were written, also where two of them are alike', () => {
		const name = row().words![2]!;
		Object.assign(row(), { text: 'Olof\tOlof', words: [name, name] });
		for (const text of ['Olof', 'Olof\tmark\tOlof', 'Olof\tOlof', 'mark']) {
			edits.write(page, row(), text);
			expect([row().text, row().words!.map(({ text }) => text)]).toEqual([text, text.split('\t')]);
		}
	});

	it('says nothing of a row whose words nobody knows', () => {
		Object.assign(row(), { words: undefined, confidence: 0 });
		edits.write(page, row(), '13\t12 Olof\tdaler');
		expect(row()).toMatchObject({ edited: true, confidence: 0 });
		expect(row().words).toBeUndefined();
	});
});

describe('a table that is built otherwise', () => {
	/** The first block is a table of two rows: Olof | 12 | 1 and Lars | 13 | 2. */
	beforeEach(() => {
		page.lines.slice(0, 2).forEach((line, row) => {
			const texts = row === 0 ? ['Olof', '12', '1'] : ['Lars', '13', '2'];
			const words = texts.map((text, i) => ({
				text,
				bbox: { x: 100 * i, y: 100 * row, w: 90, h: 40 },
				certainty: 0.5,
			}));
			Object.assign(line, { text: texts.join('\t'), words, placed: true, confidence: 0.5 });
		});
	});
	const rows = () => {
		const [table] = page.groups;
		return table!.lineIds.map((id) => page.lines.find((line) => line.id === id)!);
	};
	const written = () => rows().map(({ id, text }) => `${id}: ${text.replaceAll('\t', '|')}`);
	const EMPTY = { text: '', words: [] };
	/** What is on the page. Its lines are found by their ids, wherever they are among each other. */
	const content = () => {
		const { lines, ...rest } = contentOf(page);
		return { ...rest, lines: lines.toSorted((a, b) => a.id - b.id) };
	};
	/** Each row with other cells, and the person in that one then. */
	const each =
		(cells: (row: Row) => readonly Cell[], at = { row: 0, cell: 0 }) =>
		(rows: readonly Row[]) => ({ rows: rows.map((row) => ({ ...row, cells: cells(row) })), at });

	it('has its cells in other columns, each with its words, and goes back', () => {
		const before = content();
		const [from, to] = [
			{ line: 1, cell: 0 },
			{ line: 1, cell: 1 },
		];
		const shift = (rows: readonly Row[]) => ({
			rows: rows.with(1, { ...rows[1]!, cells: [EMPTY, ...rows[1]!.cells] }),
			at: { row: 1, cell: 1 },
		});
		expect(edits.changeTable(page, 'group-1', from, shift)).toEqual({ group: 'group-1', ...to });
		expect(written()).toEqual(['0: Olof|12|1', '1: |Lars|13|2']);
		// They were read, and are in the doubt that they were in.
		expect(rows()[1]).toMatchObject({ edited: true, read: 'Lars\t13\t2', confidence: 0.5 });
		expect(rows()[1]!.words).toEqual(before.lines[1]!.words);
		expect(rows()[0]!.edited).toBeUndefined();
		const after = content();
		expect(edits.undo(page)).toEqual({ group: 'group-1', ...from });
		expect(content()).toEqual(before);
		expect(edits.redo(page)).toEqual({ group: 'group-1', ...to });
		expect(content()).toEqual(after);
	});

	it('is as it was read again once a row has its cells back where they were', () => {
		const from = { line: 0, cell: 0 };
		edits.changeTable(
			page,
			'group-1',
			from,
			each(({ cells }) => [EMPTY, ...cells]),
		);
		expect(rows().map(({ edited }) => edited)).toEqual([true, true]);
		edits.changeTable(
			page,
			'group-1',
			from,
			each(({ cells }) => cells.slice(1)),
		);
		expect(rows().map(({ edited, read, checked }) => [edited, read, checked])).toEqual([
			[undefined, undefined, undefined],
			[undefined, undefined, undefined],
		]);
	});

	it('says nothing of a row whose cells are moved and moved back, also where nobody knows its words', () => {
		page.lines.forEach((line) => Object.assign(line, { words: undefined, confidence: 0 }));
		change(each(({ cells }) => [EMPTY, ...cells]));
		change(each(({ cells }) => cells.slice(1)));
		expect(rows().map(({ edited, checked }) => [edited, checked])).toEqual([
			[undefined, undefined],
			[undefined, undefined],
		]);
	});

	it('gets rows that it did not have, and loses others, in one step', () => {
		const before = contentOf(page);
		const from = { line: 0, cell: 2 };
		page.lines.forEach(
			(line, i) => (line.bbox = { x: 0, y: 100 * i, w: 400, h: 40, confidence: 1 }),
		);
		const where = edits.changeTable(page, 'group-1', from, ([first]) => ({
			rows: [
				{ ...first!, cells: first!.cells.slice(0, 2) },
				{ line: null, cells: first!.cells.slice(2) },
				{ line: null, cells: [EMPTY, EMPTY] },
			],
			at: { row: 1, cell: 0 },
		}));
		expect(where).toEqual({ group: 'group-1', line: 3, cell: 0 });
		expect(written()).toEqual(['0: Olof|12', '3: 1', '4: |']);
		expect(rows()[1]).toMatchObject({ edited: true, placed: true, complete: true });
		expect(rows()[1]!.words).toEqual([before.lines[0]!.words![2]]);
		expect(page.lines.map(({ id }) => id).toSorted()).toEqual([0, 2, 3, 4]);
		expect(page.lineCounter).toBe(5);
		expect(edits.undo(page)).toEqual({ group: 'group-1', ...from });
		expect(written()).toEqual(['0: Olof|12|1', '1: Lars|13|2']);
		expect(edits.redo(page)).toEqual({ group: 'group-1', line: 3, cell: 0 });
		expect(written()).toEqual(['0: Olof|12', '3: 1', '4: |']);
	});

	it('is written in many cells at once, and is as it was after one way back', () => {
		const before = content();
		page.lines[1]!.complete = false;
		const own = { bbox: { x: 0, y: 0, w: 0, h: 0 } };
		const where = change(([first, second]) => ({
			rows: [
				{
					...first!,
					cells: first!.cells.map((cell) => ({ ...cell, isRight: true })),
					isWritten: true,
				},
				{
					...second!,
					cells: second!.cells.with(1, {
						text: '14',
						words: [{ text: '14', ...own }],
						isRight: true,
					}),
					isWritten: true,
				},
				{
					line: null,
					cells: [{ text: 'Nils', words: [{ text: 'Nils', ...own }], isRight: true }],
					isWritten: true,
				},
			],
			at: { row: 0, cell: 0 },
		}));
		expect(where).toEqual({ group: 'group-1', line: 0, cell: 0 });
		expect(written()).toEqual(['0: Olof|12|1', '1: Lars|14|2', '3: Nils']);
		const [same, other, more] = rows();
		// The same text says that the row is right, and is no correction.
		expect(same).toMatchObject({ edited: undefined, read: undefined, checked: true });
		expect(same!.stale).toBeUndefined();
		// Its words are laid on the ink again. The two cells beside the new one are in doubt still.
		expect(other).toMatchObject({ edited: true, read: 'Lars\t13\t2', stale: true, complete: true });
		expect(other!.checked).toBeUndefined();
		expect(other!.words!.map(({ certainty }) => certainty)).toEqual([0.5, undefined, 0.5]);
		// Only a person has seen this one.
		expect(more).toMatchObject({ edited: true, stale: true, complete: true });
		expect(more!.read).toBeUndefined();
		edits.undo(page);
		page.lines.find(({ id }) => id === 1)!.complete = true;
		expect(content()).toEqual({ ...before, lineCounter: 4 });
	});

	/** The row is joined to the one above it, end to end. */
	const join = ([above, below]: readonly Row[]) => ({
		rows: [{ ...above!, cells: [...above!.cells, ...below!.cells], joins: below!.line }],
		at: { row: 0, cell: 3 },
	});
	/** The first row goes on in one of its own from that cell. */
	const splitAt =
		(cell: number) =>
		([first, ...others]: readonly Row[]) => ({
			rows: [
				{ ...first!, cells: first!.cells.slice(0, cell) },
				{ line: null, cells: first!.cells.slice(cell) },
				...others,
			],
			at: { row: 1, cell: 0 },
		});
	const change = (changeOf: Parameters<typeof edits.changeTable>[3]) =>
		edits.changeTable(page, 'group-1', { line: 0, cell: 0 }, changeOf);
	const sure = () => rows().map(({ words }) => words!.map(({ certainty }) => certainty));

	it('keeps the doubts of a row that nobody has looked at when it is joined with one that was right', () => {
		for (const right of [0, 1]) {
			const line = rows()[right]!;
			edits.write(page, line, line.text);
			change(join);
			expect(written()).toEqual(['0: Olof|12|1|Lars|13|2']);
			expect(rows()[0]).toMatchObject({ edited: true, checked: undefined, confidence: 0.75 });
			const [seen, unseen] = [Array(3).fill(undefined), Array(3).fill(0.5)];
			expect(sure()).toEqual([right === 0 ? [...seen, ...unseen] : [...unseen, ...seen]]);
			edits.undo(page);
			edits.undo(page);
		}
	});

	it('is right in every part of a row that was, and in one that was made of two', () => {
		for (const line of page.lines.slice(0, 2)) edits.write(page, line, line.text);
		change(splitAt(1));
		expect(written()).toEqual(['0: Olof', '3: 12|1', '1: Lars|13|2']);
		expect(rows().map(({ checked }) => checked)).toEqual([true, true, true]);
		// What the model said of a row that stays as it is stays with it.
		expect(sure()[2]).toEqual([0.5, 0.5, 0.5]);
		edits.undo(page);
		change(join);
		expect(rows().map(({ checked }) => checked)).toEqual([true]);
		// An empty cell is neither right nor wrong, and a new row has nothing else.
		change(([row]) => ({
			rows: [
				{ ...row!, cells: [EMPTY, ...row!.cells] },
				{ line: null, cells: [EMPTY, EMPTY] },
			],
			at: { row: 0, cell: 1 },
		}));
		expect(rows().map(({ checked }) => checked)).toEqual([true, undefined]);
	});

	it('leaves a single cell of a row in its doubt, until a person has seen to it', () => {
		change(splitAt(2));
		expect(written()).toEqual(['0: Olof|12', '3: 1', '1: Lars|13|2']);
		expect(rows().map(isSeen)).toEqual([false, false, false]);
		edits.undo(page);
		change(splitAt(1));
		expect(rows().map(isSeen)).toEqual([false, false, false]);
		edits.write(page, rows()[0]!, 'Olof');
		expect(rows().map(isSeen)).toEqual([true, false, false]);
		edits.undo(page);
		edits.write(page, rows()[0]!, 'Olov');
		expect(rows().map(isSeen)).toEqual([true, false, false]);
	});

	it('has the model’s own words as they were, wherever its rows end', () => {
		const read = () => rows().map(asRead);
		change(join);
		expect(read()).toEqual(['Olof\t12\t1\nLars\t13\t2']);
		expect(rows()[0]!.edited).toBe(true);
		change(splitAt(3));
		expect(written()).toEqual(['0: Olof|12|1', '3: Lars|13|2']);
		expect(read()).toEqual(['Olof\t12\t1\nLars\t13\t2', '']);
		// The two halves of one that the model wrote as one are that again.
		edits.undo(page);
		edits.undo(page);
		change(splitAt(2));
		change(([first, second, ...others]) => {
			const { rows, at } = join([first!, second!]);
			return { rows: [...rows, ...others], at };
		});
		expect(rows().map(({ id, edited, read }) => [id, edited, read])).toEqual([
			[0, undefined, undefined],
			[1, undefined, undefined],
		]);
	});

	it('has the model’s words of a row that a person had emptied, too, once that is joined', () => {
		edits.write(page, rows()[1]!, '\t\t');
		change(([above, below]) => ({
			rows: [{ ...above!, joins: below!.line }],
			at: { row: 0, cell: 0 },
		}));
		expect(written()).toEqual(['0: Olof|12|1']);
		expect(rows().map(asRead)).toEqual(['Olof\t12\t1\nLars\t13\t2']);
	});

	it('gives back what was read only for a row that is a row of its own still', () => {
		const back = () => rows().map((line) => readBefore(line));
		edits.write(page, rows()[1]!, 'Lars\t14\t2');
		expect(back()).toEqual([null, 'Lars\t13\t2']);
		change(splitAt(2));
		expect(back()).toEqual([null, null, 'Lars\t13\t2']);
		edits.undo(page);
		change(join);
		expect(back()).toEqual([null]);
		edits.undo(page);
		// A heading and the row under it have as many cells together as that row alone.
		Object.assign(rows()[0]!, { text: 'Olof', words: undefined, edited: undefined });
		change(([above, below]) => ({
			rows: [{ ...above!, cells: below!.cells, joins: below!.line }],
			at: { row: 0, cell: 0 },
		}));
		expect(rows()[0]!.read).toBe('Olof\nLars\t13\t2');
		expect(back()).toEqual([null]);
	});

	it('gives a new row the place of the one above it', () => {
		page.lines.forEach(
			(line, i) => (line.bbox = { x: 0, y: 100 * i, w: 400, h: 40, confidence: 1 }),
		);
		change((rows) => ({
			rows: [{ line: null, cells: [EMPTY, EMPTY] }, ...rows, { line: null, cells: [EMPTY, EMPTY] }],
			at: { row: 0, cell: 0 },
		}));
		expect(rows().map(({ bbox }) => bbox.y)).toEqual([0, 0, 100, 100]);
		// Nobody has read anything in them, and two of them are no more.
		change(([first, , , last]) => ({
			rows: [{ ...first!, joins: last!.line }],
			at: { row: 0, cell: 0 },
		}));
		expect(rows().map(({ text, read }) => [text, read])).toEqual([['\t', undefined]]);
	});

	it('is no change where nothing comes of it, or its block is gone', () => {
		const last = edits.last(page);
		const from = { line: 0, cell: 0 };
		expect(edits.changeTable(page, 'group-1', from, () => null)).toBeNull();
		expect(
			edits.changeTable(
				page,
				'none',
				from,
				each(({ cells }) => cells),
			),
		).toBeNull();
		expect(edits.last(page)).toBe(last);
	});
});

describe('a cell of a table that is right as it was read', () => {
	const row = () => page.lines[1];
	const sure = () => row().words!.map(({ certainty }) => certainty);

	beforeEach(() => {
		const bbox = { x: 0, y: 0, w: 0, h: 0 };
		const words = ['Olof', '1684'].map((text, i) => ({ text, bbox, certainty: [0.5, 0.9][i] }));
		Object.assign(row(), { text: 'Olof\t1684\t', words, confidence: 0.7 });
	});

	it('is in no doubt any more, and its row is right once all of its cells are', () => {
		expect(edits.checkCell(page, row(), 0)).toBe(true);
		expect(sure()).toEqual([undefined, 0.9]);
		expect(row().confidence).toBeCloseTo(0.95);
		expect(row().checked).toBeUndefined();
		// It was said already, and an empty cell has no word to be doubted.
		expect(edits.checkCell(page, row(), 0)).toBe(false);
		expect(edits.checkCell(page, row(), 2)).toBe(false);
		// Another row of the table may have such a cell.
		expect(edits.checkCell(page, row(), 3)).toBe(false);
		expect(edits.checkCell(page, row(), 1)).toBe(true);
		expect(row()).toMatchObject({ checked: true, text: 'Olof\t1684\t' });
		expect(edits.checkCell(page, row(), 1)).toBe(false);
	});

	it('is nothing new in a row that was found right as a whole', () => {
		edits.write(page, row(), row().text);
		expect(sure()).toEqual([0.5, 0.9]);
		expect(edits.checkCell(page, row(), 0)).toBe(false);
	});

	it('is as it was after Undo', () => {
		const before = contentOf(page);
		edits.checkCell(page, row(), 0);
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: 1 });
		expect(contentOf(page)).toEqual(before);
	});

	it('leaves a row corrected that was', () => {
		edits.write(page, row(), 'Olof\t1685\t');
		edits.checkCell(page, row(), 0);
		expect(sure()).toEqual([undefined, undefined]);
		expect(row().edited).toBe(true);
		expect(row().checked).toBeUndefined();
	});
});

it('a volume that is opened again has nothing to take back', () => {
	edits.write(page, page.lines[0], 'corrected');
	edits.arrange(volume.pages[0], halves);
	edits.undo(page);
	library.remove('R1');
	const pages = [1, 2, 3].map((number) => ({ number, size }));
	for (const page of library.addArchive({ id: 'R1', title: 'Volume', pages }).pages)
		expect([edits.canUndo(page), edits.canRedo(page)]).toEqual([false, false]);
});

describe('a correction that the window closes on', () => {
	let kept: Map<string, string>;
	/** What the browser's database has of the page when the next visit starts. */
	const nextVisit = (lines: Line[]) => {
		page.lines = lines;
		edits.takeUp();
	};

	beforeEach(() => {
		kept = new Map();
		vi.stubGlobal('localStorage', {
			getItem: (name: string) => kept.get(name) ?? null,
			setItem: (name: string, value: string) => kept.set(name, value),
			removeItem: (name: string) => kept.delete(name),
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('before it is kept is taken up by the next visit, and can be taken back there', () => {
		vi.spyOn(library, 'keepNow').mockReturnValue(new Promise(() => {}));
		edits.write(page, page.lines[1], 'corrected');
		nextVisit([line(0, 100), line(1, 200), line(2, 1300)]);
		expect(page.lines[1]).toMatchObject({ text: 'corrected', edited: true, read: 'line 1' });
		edits.undo(page);
		expect(texts(page)).toEqual(['line 0', 'line 1', 'line 2']);
	});

	it('in a line that was begun is taken up with its line', () => {
		vi.spyOn(library, 'keepNow').mockReturnValue(new Promise(() => {}));
		edits.begin(page, { group: 'group-1', line: 0 });
		edits.write(
			page,
			page.lines.find(({ id }) => id === 3)!,
			'what was missing',
		);
		page.groups[0].lineIds = [0, 1];
		nextVisit([line(0, 100), line(1, 200), line(2, 1300)]);
		expect(linesInOrder(page).map(({ text }) => text)).toEqual([
			'line 0',
			'what was missing',
			'line 1',
			'line 2',
		]);
	});

	it('is known to be from another text by the next visit too', () => {
		vi.spyOn(library, 'keepNow').mockReturnValue(new Promise(() => {}));
		edits.write(page, page.lines[1], 'the other text', 'Nemotron');
		nextVisit([line(0, 100), line(1, 200)]);
		expect(page.lines[1]).toMatchObject({ text: 'the other text', takenFrom: 'Nemotron' });
	});

	it('leaves nothing to take up once it is kept', async () => {
		const keepNow = vi.spyOn(library, 'keepNow');
		keepNow.mockResolvedValueOnce(false);
		edits.write(page, page.lines[1], 'not kept');
		await keepNow.mock.results[0].value;
		expect(kept.size).toBe(1);
		keepNow.mockResolvedValueOnce(true);
		edits.write(page, page.lines[1], 'corrected');
		await vi.waitUntil(() => kept.size === 0);
		nextVisit([line(0, 100), line(1, 200), line(2, 1300)]);
		expect(texts(page)).toEqual(['line 0', 'line 1', 'line 2']);
	});

	it('before a later one is kept is not all that is taken up', async () => {
		const first = Promise.withResolvers<boolean>();
		vi.spyOn(library, 'keepNow').mockReturnValueOnce(first.promise);
		edits.write(page, page.lines[1], 'corrected');
		vi.spyOn(library, 'keepNow').mockReturnValue(new Promise(() => {}));
		edits.write(page, page.lines[1], 'once more');
		first.resolve(true);
		await new Promise((resolve) => setTimeout(resolve));
		nextVisit([line(0, 100), { ...line(1, 200), text: 'corrected' }]);
		expect(texts(page)).toEqual(['line 0', 'once more']);
	});

	it('is let go of where another text stands there by then', () => {
		vi.spyOn(library, 'keepNow').mockReturnValue(new Promise(() => {}));
		edits.write(page, page.lines[1], 'corrected');
		nextVisit([line(0, 100), { ...line(1, 200), text: 'read again' }]);
		expect(texts(page)).toEqual(['line 0', 'read again']);
		expect(kept.size).toBe(0);
	});
});

describe('while the page is read', () => {
	/** It is being read, line by line in the regions that it has, with this in their place so far. */
	const begin = (of: ImageDocument, ...lines: Line[]) => {
		library.hold(of);
		edits.beforeReading(of);
		of.lines = lines;
		for (const group of of.groups) group.lineIds = [];
		if (of.groups[0]) of.groups[0].lineIds = lines.map(({ id }) => id);
	};
	/** The reading is over; `isBack`: it has come to nothing, and the former text is there again. */
	const end = (of: ImageDocument, isBack = false) => {
		const former = library.formerOf(of)!;
		if (isBack) putBack(of, former);
		edits.readAgain(of, former, { isBack, isWhole: false });
		library.release(of);
	};
	const read = [line(3, 100), line(4, 200)];

	it('a correction of its former text is there again when nothing comes of the reading', () => {
		// The line that they are at gives way before they are done with it.
		const [, at] = page.lines;
		begin(page);
		edits.write(page, at, 'corrected');
		expect(texts(page)).toEqual([]);
		end(page, true);
		expect(texts(page)).toEqual(['line 0', 'corrected', 'line 2']);
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: 1 });
		expect(texts(page)).toEqual(['line 0', 'line 1', 'line 2']);
		expect(edits.canUndo(page)).toBe(false);
	});

	it('the way back leads through the new text to the former one, and what was changed in each', () => {
		edits.write(page, page.lines[0], 'before');
		library.hold(page);
		edits.beforeReading(page);
		expect(edits.canUndo(page)).toBe(false);
		edits.write(page, page.lines[1], 'corrected');
		page.lines = structuredClone(read);
		[page.groups[0].lineIds, page.groups[1].lineIds] = [[3], [4]];
		edits.write(page, page.lines[0], 'new');
		expect(edits.changedWhileRead(page)).toBe(true);
		end(page);
		const seen = [texts(page).join()];
		while (edits.canUndo(page)) {
			edits.undo(page);
			seen.push(texts(page).join());
		}
		expect(seen).toEqual([
			'new,line 4',
			'line 3,line 4',
			'before,corrected,line 2',
			'before,line 1,line 2',
			'line 0,line 1,line 2',
		]);
		while (edits.canRedo(page)) edits.redo(page);
		expect(texts(page)).toEqual(['new', 'line 4']);
	});

	it.each([true, false])('what is taken back meanwhile is taken back in both: %s', (isBack) => {
		library.hold(page);
		edits.beforeReading(page);
		edits.write(page, page.lines[1], 'corrected');
		edits.undo(page);
		expect(edits.canRedo(page)).toBe(true);
		end(page, isBack);
		expect(texts(page)).toEqual(['line 0', 'line 1', 'line 2']);
		expect(edits.canRedo(page)).toBe(false);
		// The reading itself is the only thing to take back, where it came to something.
		expect(edits.canUndo(page)).toBe(!isBack);
	});

	it('a line that only one of the two has is divided and joined in that one', () => {
		begin(page, ...structuredClone(read));
		page.lineCounter = 5;
		edits.divide(page, page.lines[0], ['line', '3']);
		expect(linesInOrder(page).map(({ text }) => text)).toEqual(['line', '3', 'line 4']);
		expect(library.formerOf(page)?.lines.map(({ text }) => text)).toEqual([
			'line 0',
			'line 1',
			'line 2',
		]);
		const lower = page.lines.find(({ text }) => text === '3')!;
		edits.join(page, lower, lower.text);
		expect(linesInOrder(page).map(({ text }) => text)).toEqual(['line 3', 'line 4']);
	});

	it('a region that is removed from both comes back into each once', () => {
		begin(page, ...structuredClone(read));
		edits.remove(page, page.groups[1]);
		edits.rename(page, page.groups[0], 'Named');
		expect(library.formerOf(page)?.groups.map(({ name }) => name)).toEqual(['Named']);
		for (const _ of [1, 2]) edits.undo(page);
		expect(library.formerOf(page)?.groups.map(({ name }) => name)).toEqual(['left', 'right']);
		expect(page.groups.map(({ name }) => name)).toEqual(['left', 'right']);
		end(page, true);
		expect(page.groups.map(({ lineIds }) => lineIds)).toEqual([[0, 1], [2]]);
		expect(texts(page).toSorted()).toEqual(['line 0', 'line 1', 'line 2']);
	});

	it('its first text is not lost by taking back what was done before it was there', () => {
		edits.remove(page, page.groups[0]);
		edits.remove(page, page.groups[0]);
		begin(page);
		page.groups = [{ id: 'group-3', name: 'Text', lineIds: [3, 4], collapsed: false }];
		page.lines = structuredClone(read);
		end(page);
		expect(edits.canUndo(page)).toBe(false);
		edits.write(page, page.lines[0], 'corrected');
		edits.undo(page);
		expect(edits.canUndo(page)).toBe(false);
	});

	it('that finds nothing on it, all that was done before can be taken back still', () => {
		for (const _ of [1, 2]) edits.remove(page, page.groups[0]);
		begin(page);
		end(page);
		for (const _ of [1, 2]) edits.undo(page);
		expect(texts(page).toSorted()).toEqual(['line 0', 'line 1', 'line 2']);
	});

	it('its scan is not made into other pages, nor is that taken back', () => {
		const blank = volume.pages[0];
		edits.arrange(blank, halves);
		const [left, right] = library.pagesBeside(blank);
		begin(right);
		edits.arrange(left, []);
		expect(library.pagesBeside(left)).toHaveLength(2);
		expect([edits.canUndo(left), edits.canUndo(right)]).toEqual([false, false]);
		end(right);
		expect(edits.canUndo(left)).toBe(true);
		edits.undo(left);
		expect(library.pagesBeside(left)).toHaveLength(1);
		// A new reading is a change like any other: what was taken back before it is not made again.
		begin(left);
		expect(edits.canRedo(left)).toBe(false);
	});

	it('the cut is not taken back from under what was read on the right page since', () => {
		const blank = volume.pages[0];
		edits.arrange(blank, halves);
		const [left, right] = library.pagesBeside(blank);
		begin(right);
		right.groups = [{ id: 'group-1', name: 'Text', lineIds: [3, 4], collapsed: false }];
		right.lines = structuredClone(read);
		end(right);
		expect([edits.canUndo(left), edits.canUndo(right)]).toEqual([false, false]);
		expect(library.pagesBeside(left)).toHaveLength(2);
	});
});

describe('the other texts of a page', () => {
	/** Read it as a whole by this model, which says that; `at`: when. */
	const read = (of: ImageDocument, model: string, said: string[], at = 1, isWhole = true) => {
		library.hold(of);
		edits.beforeReading(of);
		const from = of.lineCounter;
		of.lines = said.map((text, i) => ({ ...line(from + i, 100), text }));
		of.lineCounter += said.length;
		const id = `group-${++of.groupCounter}`;
		const lineIds = of.lines.map(({ id }) => id);
		of.groups = [{ id, name: 'Text', lineIds, collapsed: false, model }];
		if (isWhole) of.made = { at };
		edits.readAgain(of, library.formerOf(of)!, { isBack: false, isWhole });
		library.release(of);
	};
	const versions = (of = page) =>
		library.versionsOf(of).map(({ models, made }) => [...models, made?.at ?? made].join());
	const textIn = async (version: TextVersion, of = page) =>
		(await library.versionText(of, version))?.lines.map(({ text }) => text);

	beforeEach(() => {
		for (const group of page.groups) group.model = 'First model';
	});

	it('are what it said before each reading, the last one first', async () => {
		read(page, 'Second model', ['two'], 2);
		read(page, 'Third model', ['three'], 3);
		expect(versions()).toEqual(['Second model,2', 'First model,']);
		const [second, first] = library.versionsOf(page);
		expect([await textIn(second), await textIn(first)]).toEqual([
			['two'],
			['line 0', 'line 1', 'line 2'],
		]);
		expect([first.lines, second.lines]).toEqual([3, 1]);
		// Another page has none of them.
		expect(library.versionsOf(volume.pages[0])).toEqual([]);
	});

	it('have the reading that is taken back, and not the text that is there again', () => {
		read(page, 'Second model', ['two'], 2);
		edits.undo(page);
		expect([texts(page), versions()]).toEqual([['line 0', 'line 1', 'line 2'], ['Second model,2']]);
		edits.redo(page);
		expect([texts(page), versions()]).toEqual([['two'], ['First model,']]);
	});

	it('are none for a region that is read again, which is taken back as before', () => {
		read(page, 'Second model', ['two'], 2, false);
		expect(versions()).toEqual([]);
		edits.undo(page);
		expect([texts(page).length, versions()]).toEqual([3, []]);
	});

	it('are none where the same model says the same again, unless a person has worked on it', () => {
		const same = ['line 0', 'line 1', 'line 2'];
		read(page, 'First model', same, 2);
		expect(versions()).toEqual([]);
		// Another model that says the same is worth knowing of.
		read(page, 'Second model', same, 3);
		expect(versions()).toEqual(['First model,2']);
		edits.write(page, page.lines[0], page.lines[0].text);
		read(page, 'Second model', same, 4);
		expect(versions()).toEqual(['Second model,3', 'First model,2']);
		expect(library.versionsOf(page)[0].seen).toBe(1);
	});

	it('have the one of which a person has said what a block is, though the same model says the same again', () => {
		edits.setKind(page, page.groups[0], 'Title');
		read(page, 'First model', ['line 0', 'line 1', 'line 2'], 2);
		expect(versions()).toEqual(['First model,']);
	});

	it('change places with the text of the page where one of them is used, there and back', async () => {
		read(page, 'Second model', ['two'], 2);
		edits.write(page, page.lines[0], 'TWO');
		expect(await edits.use(page, library.versionsOf(page)[0])).toBe(true);
		expect([texts(page), versions()]).toEqual([['line 0', 'line 1', 'line 2'], ['Second model,2']]);
		expect(await textIn(library.versionsOf(page)[0])).toEqual(['TWO']);
		edits.undo(page);
		expect([texts(page), versions()]).toEqual([['TWO'], ['First model,']]);
		edits.undo(page);
		expect(texts(page)).toEqual(['two']);
		for (const _ of [1, 2]) edits.redo(page);
		expect([texts(page).length, versions()]).toEqual([3, ['Second model,2']]);
	});

	it('get their places from what was read, where they came from a file that knows none', async () => {
		const where = { x: 5, y: 60, w: 40, h: 10 };
		const file = {
			groups: [{ id: 'group-1', name: 'One', lineIds: [0], collapsed: false, reader: true }],
			lines: [
				{ ...line(0, 0), text: 'Kära Moder', bbox: { x: 0, y: 0, w: 0, h: 0, confidence: 0 } },
			],
			groupCounter: 1,
			lineCounter: 1,
			made: { at: 1, file: 'letter.txt' },
		};
		page.lines[0].text = 'Kära Modor';
		page.lines[0].words = ['Kära', 'Modor'].map((text) => ({ text, bbox: where }));
		page.groups = [{ ...page.groups[0], lineIds: [0] }];
		expect(await edits.load(page, file)).toBe('version');
		expect(await edits.use(page, library.versionsOf(page)[0])).toBe(true);
		expect(texts(page)).toEqual(['Kära Moder']);
		expect(page.groups[0].rect).toEqual(where);
		expect(page.lines[0].words?.map(({ text, bbox }) => [text, bbox])).toEqual([
			['Kära', where],
			['Moder', where],
		]);
		// It is the same text as before, and is not taken twice.
		expect(await edits.load(page, file)).toBeNull();
	});

	it('are not put on a page that is being read, nor on one whose volume was closed', async () => {
		read(page, 'Second model', ['two'], 2);
		const [version] = library.versionsOf(page);
		library.hold(page);
		expect(await edits.use(page, version)).toBe(false);
		await edits.removeVersion(page, version);
		expect(versions()).toHaveLength(1);
		library.release(page);
		const using = edits.use(page, version);
		library.remove('R1');
		expect(await using).toBe(false);
	});

	it('are taken away one by one, and brought back', async () => {
		read(page, 'Second model', ['two'], 2);
		read(page, 'Third model', ['three'], 3);
		await edits.removeVersion(page, library.versionsOf(page)[0]);
		expect(versions()).toEqual(['First model,']);
		edits.undo(page);
		expect(versions()).toEqual(['Second model,2', 'First model,']);
		expect(await textIn(library.versionsOf(page)[0])).toEqual(['two']);
		edits.redo(page);
		expect(versions()).toEqual(['First model,']);
	});

	it('of the whole scan are those of its two pages too, each with its own half', async () => {
		read(page, 'Second model', ['two'], 2);
		edits.arrange(page, halves);
		const [, left, right] = volume.pages;
		expect([versions(left), versions(right)]).toEqual([['First model,'], ['First model,']]);
		const [first] = library.versionsOf(right);
		expect(await edits.use(right, first)).toBe(true);
		expect(texts(right)).toEqual(['line 2']);
		expect(right.lines[0].bbox.x).toBe(300);
		// The left page has its half still.
		expect([versions(left), texts(left)]).toEqual([['First model,'], ['two']]);
		edits.undo(right);
		expect([texts(right), versions(right)]).toEqual([[], ['First model,']]);
	});

	it('of one half are none of the whole scan, and are there again with the half', () => {
		edits.arrange(page, halves);
		const [, left, right] = volume.pages;
		read(left, 'Second model', ['two'], 2);
		expect([versions(left), versions(right)]).toEqual([['First model,'], []]);
		edits.arrange(left, []);
		expect(versions(volume.pages[1])).toEqual([]);
		edits.arrange(volume.pages[1], halves);
		expect(versions(volume.pages[1])).toEqual(['First model,']);
	});

	it('say nothing of what a person has said the scan is made into', async () => {
		read(page, 'Second model', ['two'], 2);
		edits.arrange(page, partsOf({ as: 'crop', turn: 0, to: { x: 0, y: 0, w: 0.9, h: 1 } }, size));
		expect(page.arrangedByHand).toBe(true);
		await edits.use(page, library.versionsOf(page)[0]);
		expect([page.arrangedByHand, page.part?.rect.w, page.imageSize?.width]).toEqual([
			true,
			1800,
			1800,
		]);
	});

	describe('from a file', () => {
		const loaded = (...said: string[]) => ({
			...contentOf(volume.pages[2]),
			groups: [{ id: 'group-1', name: 'Text', lineIds: said.map((_, i) => i), collapsed: false }],
			lines: said.map((text, i) => ({ ...line(i, 100), text })),
			lineCounter: said.length,
			made: { at: 5, file: '2.xml' },
		});

		it('are the text of a page that has none, which is taken back like a change', async () => {
			const [blank] = volume.pages;
			expect(await edits.load(blank, loaded('ett'))).toBe('text');
			expect([texts(blank), blank.made, versions(blank)]).toEqual([
				['ett'],
				{ at: 5, file: '2.xml' },
				[],
			]);
			edits.undo(blank);
			expect([texts(blank), versions(blank)]).toEqual([[], []]);
			edits.redo(blank);
			expect(texts(blank)).toEqual(['ett']);
		});

		it('can be of a page with nothing but a picture on it', async () => {
			const [blank] = volume.pages;
			const rect = { x: 1, y: 2, w: 3, h: 4 };
			const map = { id: 'group-1', name: 'Map 1', blockClass: 'Map', lineIds: [], rect };
			const file = { ...loaded(), groups: [{ ...map, collapsed: false }] };
			expect(await edits.load(blank, file)).toBe('text');
			expect(blank.groups.map(({ blockClass }) => blockClass)).toEqual(['Map']);
			expect(await edits.load(blank, file)).toBeNull();
		});

		it('stand beside the text that is there, once each', async () => {
			expect(await edits.load(page, loaded('ett'))).toBe('version');
			expect(await edits.load(page, loaded('ett'))).toBeNull();
			expect([texts(page).length, versions()]).toEqual([3, ['5']]);
			// Somebody has changed the file.
			expect(await edits.load(page, loaded('två'))).toBe('version');
			expect(versions()).toHaveLength(2);
			for (const _ of [1, 2]) edits.undo(page);
			expect([versions(), edits.canUndo(page)]).toEqual([[], false]);
		});

		it('are none of its other texts again, whatever their file is called', async () => {
			await edits.load(page, loaded('ett'));
			expect(
				await edits.load(page, { ...loaded('ett'), made: { at: 6, file: 'b.xml' } }),
			).toBeNull();
			// One of a model's, which was exported and comes back.
			const [group] = loaded('ett').groups;
			const read = { ...loaded('ett'), groups: [{ ...group, model: 'Nemotron' }] };
			expect(await edits.load(page, read)).toBe('version');
			expect(await edits.load(page, { ...read, made: { at: 7, file: 'c.xml' } })).toBeNull();
		});

		it('are no change of a page that they came with', async () => {
			const [blank] = volume.pages;
			expect(await edits.load(blank, loaded('ett'), { isChange: false })).toBe('text');
			expect(await edits.load(blank, loaded('två'), { isChange: false })).toBe('version');
			expect([texts(blank), versions(blank)]).toEqual([['ett'], ['5']]);
			expect([edits.canUndo(blank), edits.last(blank)]).toEqual([false, undefined]);
		});

		describe('that is loaded while the page is read', () => {
			/** The page is read, and this is loaded meanwhile; then the reading ends, with this for a text or with nothing. */
			const readAndLoad = async (of: ImageDocument, said: string | null) => {
				library.hold(of);
				edits.beforeReading(of);
				expect(await edits.load(of, loaded('ett'))).toBe('version');
				expect([versions(of), edits.changedWhileRead(of)]).toEqual([['5'], false]);
				const former = library.formerOf(of)!;
				if (said === null) putBack(of, former);
				else {
					of.lines = [{ ...line(3, 100), text: said }];
					of.groups = [{ id: 'group-3', name: 'Text', lineIds: [3], collapsed: false }];
					of.made = { at: 9 };
				}
				edits.readAgain(of, former, { isBack: said === null, isWhole: true });
				library.release(of);
			};

			it('can be taken back at once, and again when the page is read', async () => {
				library.hold(page);
				edits.beforeReading(page);
				await edits.load(page, loaded('ett'));
				edits.undo(page);
				expect([versions(), edits.canUndo(page)]).toEqual([[], false]);
				edits.redo(page);
				expect(versions()).toEqual(['5']);
			});

			it('stands beside the first text of a page, which stays when it is taken back', async () => {
				const [blank] = volume.pages;
				await readAndLoad(blank, 'new');
				expect([texts(blank), versions(blank)]).toEqual([['new'], ['5']]);
				edits.undo(blank);
				expect([texts(blank), versions(blank)]).toEqual([['new'], []]);
				expect(edits.canUndo(blank)).toBe(false);
			});

			it('is taken back after the reading that took the place of a text', async () => {
				const before = texts(page);
				await readAndLoad(page, 'new');
				expect([texts(page), versions().length]).toEqual([['new'], 2]);
				edits.undo(page);
				expect([texts(page), versions()]).toEqual([before, ['9', '5']]);
				edits.undo(page);
				expect([texts(page), versions(), edits.canUndo(page)]).toEqual([before, ['9'], false]);
			});

			it('is there where nothing comes of the reading, and taken back like before it', async () => {
				const before = texts(page);
				await readAndLoad(page, null);
				expect([texts(page), versions()]).toEqual([before, ['5']]);
				edits.undo(page);
				expect([texts(page), versions(), edits.canUndo(page)]).toEqual([before, [], false]);
			});
		});
	});
});

describe('a block that is removed', () => {
	it('leaves the record of its reading to another one that this wrote', () => {
		const rect = { x: 0, y: 0, w: 2000, h: 1000 };
		const groupIds = ['group-1', 'group-2'];
		page.reads = [{ id: 'read-1', rect, whole: true, status: 'done', groupIds }];
		for (const group of page.groups) group.readId = 'read-1';
		const records = () => page.reads?.map(({ id }) => id);
		edits.remove(page, page.groups[0]);
		expect(records()).toEqual(['read-1']);
		edits.remove(page, page.groups[0]);
		expect(records()).toEqual([]);
		for (const _ of groupIds) {
			edits.undo(page);
			expect(records()).toEqual(['read-1']);
		}
	});

	it('comes back in its place with its lines', () => {
		const before = contentOf(page);
		edits.remove(page, page.groups[0]);
		expect(texts(page)).toEqual(['line 2']);
		edits.undo(page);
		expect(contentOf(page)).toMatchObject({ groups: before.groups });
		expect(texts(page).toSorted()).toEqual(['line 0', 'line 1', 'line 2']);
	});
});

describe('what kind of block it is', () => {
	const kinds = () => page.groups.map(({ blockClass, name }) => [blockClass, name]);

	it('is what a person says of it, and is taken back and made again', () => {
		Object.assign(page.groups[0], { name: 'Text 1', blockClass: 'Text' });
		const before = contentOf(page);
		expect(edits.setKind(page, page.groups[0], 'Section-header')).toBe(true);
		// It is called by its kind still.
		expect(page.groups[0]).toMatchObject({
			blockClass: 'Section-header',
			name: 'Section-header 1',
			kindByHand: true,
		});
		const after = contentOf(page);
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: null });
		expect(contentOf(page)).toEqual(before);
		edits.redo(page);
		expect(contentOf(page)).toEqual(after);
	});

	it('leaves the name that a person gave it, and takes that of a region that has none', () => {
		page.groups[1].name = 'Region 2';
		for (const group of page.groups) edits.setKind(page, group, 'Marginalia');
		expect(kinds()).toEqual([
			['Marginalia', 'left'],
			['Marginalia', 'Marginalia 2'],
		]);
	});

	it('is no change where it is of that kind already, however its model writes it', () => {
		page.groups[0].blockClass = 'Section_Header';
		expect(edits.setKind(page, page.groups[0], 'Section-header')).toBe(false);
		expect(edits.canUndo(page)).toBe(false);
	});

	it('makes lines of the rows of what is no table, with their words, and leaves out the empty ones', () => {
		const word = (text: string, x: number) => ({ text, bbox: { x, y: 100, w: 90, h: 40 } });
		const table = { name: 'Table 1', blockClass: 'Table', lineIds: [0, 1, 3, 4] };
		Object.assign(page.groups[0], table);
		Object.assign(page.lines[0], {
			text: 'Forsa\t\t12 tunnor',
			words: [word('Forsa', 0), word('12', 100), word('tunnor', 200)],
			edited: true,
			read: 'Forsa\t21\t\ntunnor',
		});
		page.lines.push({ ...line(3, 100), text: '\t' }, { ...line(4, 100), text: 'Hög\t8' });
		page.lineCounter = 5;
		const before = contentOf(page);
		edits.setKind(page, page.groups[0], 'Text');
		const lines = linesInOrder(page).slice(0, 3);
		expect(lines.map(({ text, read }) => [text, read])).toEqual([
			['Forsa 12 tunnor', 'Forsa 21 tunnor'],
			['line 1', undefined],
			['Hög 8', undefined],
		]);
		expect(lines[0].words?.map(({ bbox }) => bbox.x)).toEqual([0, 100, 200]);
		// Nothing of what they say was corrected.
		expect(lines.map(({ edited }) => edited)).toEqual([true, undefined, undefined]);
		edits.undo(page);
		expect(contentOf(page)).toEqual({ ...before, lines: expect.arrayContaining(before.lines) });
	});
});

describe('a block that has another place in the text', () => {
	const order = () => page.groups.map(({ id }) => id);

	beforeEach(() => {
		page.groups.push({ id: 'group-3', name: 'below', lineIds: [], collapsed: false });
	});

	it('comes so many blocks earlier or later, and is taken back and moved again', () => {
		expect(edits.move(page, page.groups[0], 1)).toBe(true);
		expect(order()).toEqual(['group-2', 'group-1', 'group-3']);
		edits.move(page, page.groups[2], -2);
		expect(order()).toEqual(['group-3', 'group-2', 'group-1']);
		expect(edits.undo(page)).toEqual({ group: 'group-3', line: null });
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: null });
		expect(order()).toEqual(['group-1', 'group-2', 'group-3']);
		for (const _ of [1, 2]) edits.redo(page);
		expect(order()).toEqual(['group-3', 'group-2', 'group-1']);
	});

	it('goes no further than the first place and the last one', () => {
		expect(edits.move(page, page.groups[0], -1)).toBe(false);
		expect(edits.canUndo(page)).toBe(false);
		edits.move(page, page.groups[1], 9);
		expect(order()).toEqual(['group-1', 'group-3', 'group-2']);
		expect(edits.move(page, page.groups[2], 1)).toBe(false);
	});
});

describe('a block that is joined with the one before it', () => {
	const inBlocks = () => page.groups.map(({ id, lineIds, rect }) => [id, lineIds, rect]);

	it('gives that its lines, and a frame round both, until it is taken back', () => {
		Object.assign(page.groups[0], { reader: true, rect: { x: 10, y: 10, w: 50, h: 20 } });
		Object.assign(page.groups[1], { reader: true, rect: { x: 0, y: 40, w: 30, h: 10 } });
		const [before, boxes] = [inBlocks(), page.lines.map(({ bbox }) => ({ ...bbox }))];
		const both = { x: 0, y: 10, w: 60, h: 40 };
		expect(edits.joinRegion(page, page.groups[1])).toEqual({ group: 'group-1', line: null });
		expect(inBlocks()).toEqual([['group-1', [0, 1, 2], both]]);
		expect(page.lines[2].bbox).toMatchObject(both);
		expect(edits.undo(page)).toEqual({ group: 'group-2', line: null });
		expect(inBlocks()).toEqual(before);
		expect(page.lines.map(({ bbox }) => bbox)).toEqual(boxes);
		expect(edits.redo(page)).toEqual({ group: 'group-1', line: null });
		expect(inBlocks()).toEqual([['group-1', [0, 1, 2], both]]);
	});

	it('is none that comes first, nor a table, nor one whose lines have places where the others have none', () => {
		expect(edits.joinRegion(page, page.groups[0])).toBeNull();
		page.groups[1].blockClass = 'Table';
		expect(edits.joinRegion(page, page.groups[1])).toBeNull();
		Object.assign(page.groups[1], { blockClass: 'Text', reader: true });
		expect(edits.joinRegion(page, page.groups[1])).toBeNull();
		expect(edits.canUndo(page)).toBe(false);
	});
});

it('a line that has another place in its block stays in that, and is taken back', () => {
	const inBlock = () => page.groups.map(({ lineIds }) => lineIds);
	expect(edits.moveLine(page, page.lines[1], -1)).toEqual({ group: 'group-1', line: 1 });
	expect(inBlock()).toEqual([[1, 0], [2]]);
	expect(edits.moveLine(page, page.lines[1], -1)).toBeNull();
	expect(edits.moveLine(page, page.lines[2], 1)).toBeNull();
	expect(edits.undo(page)).toEqual({ group: 'group-1', line: 1 });
	expect(inBlock()).toEqual([[0, 1], [2]]);
	// Where it comes says nothing of what it says.
	expect(page.lines.map(({ edited, checked }) => edited ?? checked)).toEqual(Array(3));
});

describe('a line that is removed', () => {
	it('comes back in its place in its block', () => {
		const before = contentOf(page);
		edits.removeLine(page, page.lines[0]);
		expect(texts(page)).toEqual(['line 1', 'line 2']);
		expect(page.groups[0].lineIds).toEqual([1]);
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: 0 });
		expect(contentOf(page)).toMatchObject({ groups: before.groups });
		expect(texts(page).toSorted()).toEqual(['line 0', 'line 1', 'line 2']);
		edits.redo(page);
		expect(page.groups[0].lineIds).toEqual([1]);
	});

	it('leaves its block, though it was the last one in it', () => {
		edits.removeLine(page, page.lines[2]);
		expect(page.groups.map(({ lineIds }) => lineIds)).toEqual([[0, 1], []]);
	});
});

describe('a line that is added', () => {
	const { id: _, ...added } = { ...line(0, 150), text: 'added', edited: true as const };

	it('stands after the one that is named, or as the first of its block, and is gone after Undo', () => {
		const before = contentOf(page);
		expect(edits.addLine(page, { group: 'group-1', line: 0 }, added)).toEqual({
			group: 'group-1',
			line: 3,
		});
		expect([page.groups[0].lineIds, page.lines.at(-1)]).toEqual([[0, 3, 1], { ...added, id: 3 }]);
		edits.addLine(page, { group: 'group-2', line: null }, added);
		expect(page.groups[1].lineIds).toEqual([4, 2]);
		expect(edits.undo(page)).toBeNull();
		edits.undo(page);
		expect(contentOf(page)).toMatchObject({ groups: before.groups, lines: before.lines });
		expect(edits.redo(page)).toEqual({ group: 'group-1', line: 3 });
		expect(page.groups[0].lineIds).toEqual([0, 3, 1]);
	});

	it('is one that no other line of the page is or has been', () => {
		edits.addLine(page, { group: 'group-1', line: 0 }, added);
		edits.undo(page);
		edits.addLine(page, { group: 'group-1', line: 1 }, added);
		expect([page.groups[0].lineIds, page.lineCounter]).toEqual([[0, 1, 4], 5]);
	});

	it('can say where the model looked', () => {
		const looked = { spot: [10, 10] as [number, number], at: new Float32Array([1, 2, 0.5]) };
		const words = [{ text: 'added', bbox: { x: 1, y: 1, w: 9, h: 9 }, looked }];
		edits.addLine(page, { group: 'group-1', line: 0 }, { ...added, words });
		edits.removeLine(page, page.lines.at(-1)!);
		edits.undo(page);
		expect(page.lines.at(-1)?.words).toEqual(words);
	});

	it('is none where its block is gone', () => {
		expect(edits.addLine(page, { group: 'group-9', line: null }, added)).toBeNull();
		expect([page.lines.length, edits.canUndo(page)]).toEqual([3, false]);
	});
});

describe('a line that is divided', () => {
	const words = ['Kära', 'Syster', 'jag'].map((text, i) => ({
		text,
		bbox: { x: 100 + 100 * i, y: 100, w: 90, h: 40 },
		certainty: 0.5,
	}));

	beforeEach(() => {
		const text = 'Kära Syster jag';
		Object.assign(page.lines[0], { text, words, confidence: 0.5, placed: true });
	});

	it('stands in two after each other, and goes back in one step', () => {
		const before = contentOf(page);
		const where = edits.divide(page, page.lines[0], ['Kära Syster', 'jag']);
		expect(where).toEqual({ group: 'group-1', line: 3 });
		expect(page.groups[0].lineIds).toEqual([0, 3, 1]);
		expect(linesInOrder(page).map(({ text }) => text)).toEqual([
			'Kära Syster',
			'jag',
			'line 1',
			'line 2',
		]);
		// Each has its part of the box.
		expect(page.lines.find(({ id }) => id === 3)!.bbox).toMatchObject({ x: 295, w: 205 });
		const after = contentOf(page);
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: 0 });
		expect(contentOf(page)).toMatchObject({ groups: before.groups, lines: before.lines });
		expect(edits.redo(page)).toEqual({ group: 'group-1', line: 3 });
		expect(contentOf(page)).toEqual(after);
	});

	it('of a page reader has the box of its block still', () => {
		page.groups[0].reader = true;
		const { bbox } = page.lines[0];
		edits.divide(page, page.lines[0], ['Kära', 'Syster', 'jag']);
		expect(page.groups[0].lineIds).toEqual([0, 3, 4, 1]);
		for (const id of [0, 3, 4])
			expect(page.lines.find((line) => line.id === id)!.bbox).toEqual({ ...bbox });
	});

	it('is one again when the lower is joined with it, as if nothing had been', () => {
		const before = contentOf(page);
		edits.divide(page, page.lines[0], ['Kära Syster', 'jag']);
		const lower = page.lines.find(({ id }) => id === 3)!;
		expect(edits.join(page, lower, lower.text)).toEqual({ group: 'group-1', line: 0 });
		expect(contentOf(page)).toMatchObject({ groups: before.groups, lines: before.lines });
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: 3 });
		expect(page.groups[0].lineIds).toEqual([0, 3, 1]);
	});

	it('is none where it is gone, and the first of a block has none above it', () => {
		const [line] = page.lines;
		expect(edits.join(page, line, line.text)).toBeNull();
		edits.removeLine(page, line);
		expect(edits.divide(page, line, ['a', 'b'])).toBeNull();
	});
});

describe('the order of the regions', () => {
	const order = () => page.groups.map(({ id }) => id);
	beforeEach(() => {
		page.groups = ['a', 'b', 'c', 'd'].map((id) => ({
			id,
			name: id,
			lineIds: [],
			collapsed: false,
		}));
	});

	it('is changed as one step, however many were pressed', () => {
		edits.order(page, ['c']);
		expect(order()).toEqual(['c', 'a', 'b', 'd']);
		edits.order(page, ['c', 'b'], edits.last(page));
		edits.order(page, ['c', 'b', 'd', 'a'], edits.last(page));
		expect(order()).toEqual(['c', 'b', 'd', 'a']);
		edits.undo(page);
		expect([order(), edits.canUndo(page)]).toEqual([['a', 'b', 'c', 'd'], false]);
		edits.redo(page);
		expect(order()).toEqual(['c', 'b', 'd', 'a']);
	});

	it('leaves alone what was done before it', () => {
		edits.move(page, page.groups[0], 1);
		edits.order(page, ['d'], edits.last(page));
		edits.undo(page);
		expect([order(), edits.canUndo(page)]).toEqual([['b', 'a', 'c', 'd'], true]);
	});
});

describe('a region to write in', () => {
	const rect = { x: 10, y: 20, w: 300, h: 90 };

	it('is on the page after all others, empty, and goes back in one step', () => {
		const before = contentOf(page);
		const where = edits.addRegion(page, rect);
		expect(where).toEqual({ group: 'group-3', line: null });
		expect(page.groups.at(-1)).toMatchObject({ id: 'group-3', rect, lineIds: [], reader: true });
		// A model that reads the page again reads all of it, not this frame alone.
		expect(page.groups.at(-1)?.drawn).toBeUndefined();
		expect(isByHand(aboutText(page))).toBe(true);
		edits.undo(page);
		expect(contentOf(page)).toMatchObject({ groups: before.groups, lines: before.lines });
		expect(edits.redo(page)).toEqual(where);
		expect(edits.addRegion(page, rect).group).toBe('group-4');
	});

	it('takes lines, each of which can be taken back', () => {
		const where = edits.addRegion(page, rect);
		const begun = edits.begin(page, where)!;
		edits.write(
			page,
			page.lines.find(({ id }) => id === begun.line)!,
			'by hand',
		);
		expect(texts(page).at(-1)).toBe('by hand');
		edits.undo(page);
		expect(page.groups.at(-1)).toMatchObject({ id: 'group-3', lineIds: [] });
	});
});

describe('a line that is begun', () => {
	const begun = () => page.lines.find(({ id }) => id === 3);

	it('is no change, and is gone when nothing is written in it', () => {
		const before = contentOf(page);
		expect(edits.begin(page, { group: 'group-1', line: 0 })).toEqual({ group: 'group-1', line: 3 });
		expect([page.groups[0].lineIds, begun()?.text]).toEqual([[0, 3, 1], '']);
		expect([edits.isBegun(page, 3), edits.isBegun(page, 0), edits.canUndo(page)]).toEqual([
			true,
			false,
			false,
		]);
		edits.letGo();
		expect(contentOf(page)).toMatchObject({ groups: before.groups, lines: before.lines });
		expect([edits.isBegun(page, 3), edits.canUndo(page)]).toEqual([false, false]);
	});

	it('is a change of its own once it is written, and goes back in one step', () => {
		const before = contentOf(page);
		edits.begin(page, { group: 'group-1', line: null });
		edits.write(page, begun()!, 'what was missing');
		expect(page.groups[0].lineIds).toEqual([3, 0, 1]);
		expect(begun()).toMatchObject({ text: 'what was missing', edited: true, stale: true });
		expect(begun()!.read).toBeUndefined();
		// Nothing lets go of it any more.
		edits.letGo();
		edits.write(page, begun()!, 'what was missing there');
		expect(begun()!.text).toBe('what was missing there');
		edits.undo(page);
		expect(edits.undo(page)).toBeNull();
		expect(contentOf(page)).toMatchObject({ groups: before.groups, lines: before.lines });
		expect(edits.redo(page)).toEqual({ group: 'group-1', line: 3 });
		expect([page.groups[0].lineIds, begun()?.text]).toEqual([[3, 0, 1], 'what was missing']);
	});

	it('stands in the room between the two beside it, where lines have places of their own', () => {
		page.lines[1].bbox.y = 200;
		edits.begin(page, { group: 'group-1', line: 0 });
		// No model has found it there.
		expect(begun()!.bbox).toMatchObject({ y: 140, h: 60, confidence: 0 });
		// The one that was begun before is let go of.
		edits.begin(page, { group: 'group-1', line: 1 });
		expect(page.groups[0].lineIds).toEqual([0, 1, 4]);
	});

	it('has the box of its block otherwise, also as the only one in it', () => {
		const rect = { x: 10, y: 20, w: 300, h: 400 };
		page.groups.push({ id: 'r-9', name: '', lineIds: [], collapsed: false, reader: true, rect });
		expect(edits.begin(page, { group: 'r-9', line: null })).toEqual({ group: 'r-9', line: 3 });
		expect(begun()!.bbox).toMatchObject({ ...rect, confidence: 0 });
	});

	it('is none where its block is gone', () => {
		expect(edits.begin(page, { group: 'group-9', line: null })).toBeNull();
		expect(page.lines).toHaveLength(3);
	});
});

describe('a box that is changed', () => {
	const box = { x: 90, y: 80, w: 500, h: 70 };

	it('is the block’s, whose text stays that of the box before', () => {
		const [group] = page.groups;
		group.rect = { x: 100, y: 100, w: 500, h: 40 };
		const before = contentOf(page);
		edits.reshape(page, { group: 'group-1', line: null }, box);
		expect(group).toMatchObject({ rect: box, reshaped: true, lineIds: [0, 1] });
		// Lines with places of their own stay where they are.
		expect(page.lines).toEqual(before.lines);
		expect(edits.undo(page)).toEqual({ group: 'group-1', line: null });
		expect(contentOf(page)).toEqual({
			...before,
			groups: [{ ...before.groups[0], reshaped: undefined }, before.groups[1]],
		});
		edits.redo(page);
		expect(page.groups[0].rect).toEqual(box);
	});

	it('takes the baseline of a line away, which Undo brings back, and new words for it do not', () => {
		const [line] = page.lines;
		const baseline = [
			{ x: 100, y: 130 },
			{ x: 400, y: 131 },
		];
		line.bbox.baseline = baseline;
		edits.write(page, line, 'något annat');
		expect(page.lines[0].bbox.baseline).toEqual(baseline);
		edits.reshape(page, { group: 'group-1', line: line.id }, box);
		expect(page.lines[0].bbox).not.toHaveProperty('baseline');
		edits.undo(page);
		expect(page.lines[0].bbox.baseline).toEqual(baseline);
	});

	it('is none again after Undo where the block was kept without one', () => {
		const [group] = page.groups;
		group.rect = undefined;
		edits.reshape(page, { group: 'group-1', line: null }, box);
		expect(group.rect).toEqual(box);
		edits.undo(page);
		expect(group.rect).toBeUndefined();
	});

	it('is nobody’s where the line is gone by then', () => {
		const before = contentOf(page);
		edits.reshape(page, { group: 'group-1', line: 9 }, box);
		expect(contentOf(page)).toEqual(before);
		expect(edits.canUndo(page)).toBe(false);
	});

	it('is that of a page reader’s lines too, which have their block’s', () => {
		Object.assign(page.groups[0], { rect: { x: 100, y: 100, w: 500, h: 40 }, reader: true });
		edits.reshape(page, { group: 'group-1', line: null }, box);
		expect(page.lines.map(({ bbox: { x, w } }) => [x, w])).toEqual([
			[90, 500],
			[90, 500],
			[1300, 400],
		]);
	});

	it('is a line’s, whose outline goes along', () => {
		const [line] = page.lines;
		line.bbox.polygon = [
			{ x: 100, y: 100 },
			{ x: 500, y: 110 },
			{ x: 300, y: 140 },
		];
		const before = contentOf(page);
		edits.reshape(page, { group: 'group-1', line: 0 }, { x: 0, y: 200, w: 800, h: 80 });
		expect(page.lines[0]).toMatchObject({ text: 'line 0', reshaped: true });
		expect(page.lines[0].bbox).toEqual({
			x: 0,
			y: 200,
			w: 800,
			h: 80,
			confidence: 0.9,
			polygon: [
				{ x: 0, y: 200 },
				{ x: 800, y: 220 },
				{ x: 400, y: 280 },
			],
		});
		edits.undo(page);
		expect(page.lines[0].bbox).toEqual(before.lines[0].bbox);
		expect(page.lines[0].reshaped).toBeUndefined();
	});

	it('says where a line stands that no model had found', () => {
		page.lines[0].bbox.confidence = 0;
		edits.reshape(page, { group: 'group-1', line: 0 }, box);
		expect(page.lines[0].bbox).toEqual({ ...box, confidence: 1 });
	});
});

describe('a scan that is made into other pages', () => {
	it('has its text on the two, which stand where the one stood', () => {
		edits.arrange(page, halves);
		expect(ids()).toEqual(['R1/1', 'R1/2', 'R1/2-right', 'R1/3']);
		const [, left, right] = volume.pages;
		expect([texts(left), texts(right)]).toEqual([['line 0', 'line 1'], ['line 2']]);
		expect(left.imageSize).toEqual({ width: 1000, height: 1000 });
		expect(right.lines[0].bbox.x).toBe(300);
		expect(library.page('R1/2-right')).toBe(right);
		expect(library.pagesBeside(right)).toEqual([left, right]);
	});

	it('goes back from either of them, and is cut again', () => {
		const before = contentOf(page);
		edits.arrange(page, halves);
		const cut = library.pagesBeside(page).map(contentOf);
		for (const side of [0, 1]) {
			edits.undo(library.pagesBeside(page)[side]);
			expect(ids()).toEqual(['R1/1', 'R1/2', 'R1/3']);
			expect(contentOf(library.page('R1/2')!)).toEqual(before);
			edits.redo(library.page('R1/2')!);
			expect(library.pagesBeside(page).map(contentOf)).toEqual(cut);
		}
	});

	it('takes the changes of a page back before the cut', () => {
		edits.arrange(page, halves);
		const right = library.page('R1/2-right')!;
		edits.write(right, right.lines[0], 'corrected');
		edits.undo(right);
		expect(texts(right)).toEqual(['line 2']);
		expect(ids()).toHaveLength(4);
		edits.undo(right);
		expect(ids()).toHaveLength(3);
	});

	it('has nothing of a right page to take back but the cut, once it is cut elsewhere', () => {
		edits.arrange(page, halves);
		const right = library.page('R1/2-right')!;
		edits.write(right, right.lines[0], 'corrected');
		edits.arrange(page, partsOf({ as: 'pages', turn: 0, at: 0.4 }, size));
		expect(right.part?.rect.x).toBe(800);
		edits.undo(right);
		expect(right.part?.rect.x).toBe(1000);
		expect(texts(right)).toEqual(['corrected']);
	});

	it('gives back the lines that stood outside of a crop', () => {
		const crop = partsOf({ as: 'crop', turn: 0, to: { x: 0, y: 0, w: 0.5, h: 1 } }, size);
		edits.arrange(page, crop);
		expect(texts(page)).toEqual(['line 0', 'line 1']);
		expect(page.arrangedByHand).toBe(true);
		edits.undo(page);
		expect(texts(page)).toEqual(['line 0', 'line 1', 'line 2']);
		expect(page.part).toBeUndefined();
	});

	it('leaves nothing to take back where nobody asked for it and nothing was read', () => {
		const blank = volume.pages[2];
		edits.arrange(blank, halves, false);
		expect(edits.canUndo(library.page('R1/3')!)).toBe(false);
		expect(edits.canUndo(library.page('R1/3-right')!)).toBe(false);
		edits.arrange(page, halves, false);
		expect(edits.canUndo(library.page('R1/2-right')!)).toBe(true);
		expect(library.page('R1/2')?.arrangedByHand).toBeUndefined();
	});
});

describe('scans that are made into other pages together', () => {
	const all = () => new Map(volume.pages.map((page) => [page, halves] as const));

	it('go back in one step from any of their pages, and are cut again', () => {
		const before = volume.pages.map(contentOf);
		edits.arrangeAll('R1', all(), 3);
		expect(ids()).toHaveLength(6);
		expect(volume.pages[0].arrangedByHand).toBe(true);
		const cut = volume.pages.map(contentOf);
		edits.undo(library.page('R1/2-right')!);
		expect(volume.pages.map(contentOf)).toEqual(before);
		edits.turn('redo', edits.togetherIn('R1', 'redo')!);
		expect(volume.pages.map(contentOf)).toEqual(cut);
	});

	it('are left where they are read, and stay cut where something was written on a right page since', () => {
		const told: Turned[] = [];
		edits.ontogether = (turned) => told.push(turned);
		const [read] = volume.pages;
		edits.beforeReading(read);
		const isRead = vi.spyOn(library, 'isRead').mockImplementation((page) => page.id === read.id);
		edits.arrangeAll('R1', all(), 3);
		isRead.mockRestore();
		expect(ids()).toEqual(['R1/1', 'R1/2', 'R1/2-right', 'R1/3', 'R1/3-right']);
		const right = library.page('R1/2-right')!;
		edits.write(right, right.lines[0], 'corrected');
		edits.turn('undo', edits.togetherIn('R1', 'undo')!);
		expect(ids()).toEqual(['R1/1', 'R1/2', 'R1/2-right', 'R1/3']);
		expect(texts(right)).toEqual(['corrected']);
		expect(told.map(({ how, pages, left }) => [how, pages, left])).toEqual([
			['made', 2, 1],
			['undo', 1, 1],
		]);
		edits.ontogether = null;
	});
});

describe('the kinds of regions on several pages', () => {
	it('are set in one step, taken back together, and made again', () => {
		const told: Turned[] = [];
		edits.ontogether = (turned) => told.push(turned);
		const [first, second] = volume.pages;
		for (const each of [first, second]) {
			each.lines = [];
			each.groups = ['a', 'b'].map((id) => ({
				id,
				name: `Picture ${id}`,
				blockClass: 'Picture',
				lineIds: [],
				collapsed: false,
			}));
		}
		const kinds = () =>
			[first, second].map(({ groups }) => groups.map(({ blockClass }) => blockClass));
		const before = kinds();
		edits.setKinds(
			'R1',
			new Map([
				[
					first,
					[
						{ group: 'a', blockClass: 'Seal' },
						{ group: 'b', blockClass: 'Map' },
					],
				],
				[second, [{ group: 'b', blockClass: 'Stamp' }]],
			]),
		);
		const after = [
			['Seal', 'Map'],
			['Picture', 'Stamp'],
		];
		expect(kinds()).toEqual(after);
		// It counts as what a person has said.
		expect(first.groups.every(({ kindByHand }) => kindByHand)).toBe(true);
		edits.undo(second);
		expect(kinds()).toEqual(before);
		edits.turn('redo', edits.togetherIn('R1', 'redo')!);
		expect(kinds()).toEqual(after);
		expect(told.map(({ how, places, pages }) => [how, places, pages])).toEqual([
			['made', 3, 2],
			['undo', 3, 2],
			['redo', 3, 2],
		]);
		edits.ontogether = null;
	});
});

describe('a word that is replaced on several pages', () => {
	let told: Turned[];
	const said = () => told.map(({ how, places, pages, left }) => [how, places, pages, left]);
	const on = (page: ImageDocument) => page.lines.map(({ text }) => text);

	/** Of each page the first word of these lines. */
	const all = (...lines: number[]): Replacement[] =>
		volume.pages.flatMap((page) =>
			lines.map((line) => ({
				page,
				line,
				text: page.lines[line].text,
				changes: [{ range: [0, 4] as const, by: 'row' }],
			})),
		);

	beforeEach(() => {
		for (const each of volume.pages) {
			each.lines = [line(0, 100), line(1, 200)];
			each.groups = [{ id: 'group-1', name: 'left', lineIds: [0, 1], collapsed: false }];
			each.lineCounter = 2;
		}
		told = [];
		edits.ontogether = (turned) => told.push(turned);
	});
	afterEach(() => {
		edits.ontogether = null;
	});

	it('is one step, taken back on all of them from any of them, and made again', () => {
		const [first, second, third] = volume.pages;
		const before = volume.pages.map(contentOf);
		edits.replace('R1', all(0, 1));
		expect(volume.pages.map(on)).toEqual(Array(3).fill(['row 0', 'row 1']));
		expect(edits.reach(second, 'undo')).toBe(2);
		expect(edits.undo(third)).toEqual({ group: 'group-1', line: 0 });
		expect(volume.pages.map(contentOf)).toEqual(before);
		expect(volume.pages.map(edits.canUndo)).toEqual([false, false, false]);
		edits.redo(first);
		expect(on(third)).toEqual(['row 0', 'row 1']);
		expect(said()).toEqual([
			['made', 6, 3, 0],
			['undo', 6, 3, 0],
			['redo', 6, 3, 0],
		]);
	});

	it('is taken back from the volume too, the last one first', () => {
		edits.replace('R1', all(0));
		edits.replace('R1', all(1));
		const [second, first] = ['undo', 'undo'].map(() => {
			const last = edits.togetherIn('R1', 'undo')!;
			edits.turn('undo', last);
			return last;
		});
		expect(on(page)).toEqual(['line 0', 'line 1']);
		expect(edits.togetherIn('R1', 'undo')).toBeUndefined();
		expect(edits.togetherIn('R1', 'redo')).toBe(first);
		edits.turn('redo', first!);
		expect(edits.togetherIn('R1', 'redo')).toBe(second);
		expect(edits.togetherIn('another', 'redo')).toBeUndefined();
	});

	it('stays where something was changed since, and goes back there after that', () => {
		const [first, second] = volume.pages;
		edits.replace('R1', all(0));
		edits.write(first, first.lines[0], 'row 0 and more');
		edits.undo(second);
		expect(volume.pages.map((page) => on(page)[0])).toEqual(['row 0 and more', 'line 0', 'line 0']);
		expect(said().at(-1)).toEqual(['undo', 2, 2, 1]);
		edits.undo(first);
		edits.undo(first);
		expect(on(first)[0]).toBe('line 0');
		// It is taken back on the others already.
		expect(said().at(-1)).toEqual(['undo', 1, 1, 0]);
	});

	it('stays where the page has the text of another window now', () => {
		edits.replace('R1', all(0));
		library.ontaken!(page);
		edits.undo(volume.pages[0]);
		expect(volume.pages.map((page) => on(page)[0])).toEqual(['line 0', 'row 0', 'line 0']);
		expect(said().at(-1)).toEqual(['undo', 2, 2, 1]);
	});

	it('leaves a line that says something else by now, and a page that is being read', () => {
		const asked = all(0);
		const [first, second, third] = volume.pages;
		edits.write(first, first.lines[0], 'line zero');
		library.hold(second);
		edits.replace('R1', asked);
		library.release(second);
		expect([first, second, third].map((page) => on(page)[0])).toEqual([
			'line zero',
			'line 0',
			'row 0',
		]);
		expect(said()).toEqual([['made', 1, 1, 2]]);
		expect(edits.canUndo(second)).toBe(false);
	});

	it('is nothing to take back where nothing was replaced', () => {
		const asked = all(0);
		library.hold(page);
		edits.replace(
			'R1',
			asked.filter((one) => one.page === page),
		);
		library.release(page);
		expect(said()).toEqual([['made', 0, 0, 1]]);
		expect(edits.togetherIn('R1', 'undo')).toBeUndefined();
	});

	it('leaves the rest of its line in doubt until a person has read that', () => {
		edits.replace('R1', all(0, 1));
		const [first, second] = page.lines;
		expect(page.lines.map(isSeen)).toEqual([false, false]);
		edits.write(page, first, first.text);
		edits.write(page, second, 'row one');
		expect(page.lines.map(isSeen)).toEqual([true, true]);
	});

	it('is kept in one go through all of its pages, and not once for each', () => {
		const kept = vi.spyOn(library, 'keepInTurn');
		edits.replace('R1', all(0, 1));
		expect(kept).toHaveBeenCalledTimes(1);
		kept.mockRestore();
	});

	it('comes back under a page that was read again', () => {
		edits.replace('R1', all(0));
		const former = contentOf(page);
		library.hold(page);
		edits.beforeReading(page);
		page.lines[0].text = 'read again';
		edits.undo(volume.pages[0]);
		expect(said().at(-1)).toEqual(['undo', 2, 2, 1]);
		library.release(page);
		edits.readAgain(page, former, { isBack: false, isWhole: true });
		edits.undo(page);
		expect(on(page)[0]).toBe('row 0');
		edits.undo(page);
		expect(on(page)[0]).toBe('line 0');
	});
});
