// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { PageFocus } from '@ra-atr/page-viewer';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { chooseIn, largeTable, stepOdd, tableOn } from './large-table.svelte.ts';
import { TextView } from './text-view.svelte.ts';

vi.mock('#lib/engine/reading.svelte.ts', () => ({
	reading: { resultOf: () => 'read', pages: [] },
}));

const line = (id: number, text: string) => ({
	id,
	text,
	bbox: { x: 0, y: 100 * id, w: 1000, h: 40, confidence: 1 },
	confidence: 1,
	complete: true,
});
const block = (id: string, lineIds: number[]) => ({ id, name: id, lineIds, collapsed: false });

let page: ImageDocument;
let focus: PageFocus;
let view: TextView;
/** What is chosen: the line and its cell. */
const chosen = () => [focus.chosenLine, focus.chosenCell?.cell];

beforeEach(() => {
	library.remove('R1');
	[page] = library.addArchive({ id: 'R1', title: 'Volume', pages: [{ number: 1 }] }).pages;
	page.lines = [
		line(1, 'Protokoll'),
		line(2, 'Anders\t12'),
		line(3, 'Lars\t3'),
		line(4, 'Summa\t15'),
	];
	page.groups = [block('text', [1]), block('first', [2, 3]), block('second', [4])];
	focus = new PageFocus();
	view = new TextView(page, focus);
	largeTable.close();
});

it('is the table that something is chosen in, else the one before, else the page’s first', () => {
	expect(tableOn(view)).toBe('first');
	focus.choose({ group: 'second', line: 4 });
	expect(tableOn(view)).toBe('second');
	// A region beside the table was pressed on.
	focus.choose({ group: 'text', line: null });
	expect([tableOn(view, 'second'), tableOn(view, 'gone')]).toEqual(['second', 'first']);
	focus.choose({ group: 'second', line: null });
	expect(tableOn(view, 'first')).toBe('second');
	page.groups = [page.groups[0]];
	expect(tableOn(view, 'second')).toBeNull();
});

it('begins in the row that is chosen, or in its first, and stays in the cell that is', () => {
	expect(chooseIn(view, 'first')).toMatchObject({ line: 2, cell: { line: 2, cell: 0 } });
	focus.choose({ group: 'first', line: 3 });
	chooseIn(view, 'first');
	expect(chosen()).toEqual([3, 0]);
	view.choose({ group: 'first', line: 3, cell: { line: 3, cell: 1 } });
	expect(chooseIn(view, 'first')).toBeNull();
	expect(chosen()).toEqual([3, 1]);
});

it('goes back to the cell it was in, where something beside the table was pressed on', () => {
	const last = { line: 3, cell: 1 };
	focus.choose({ group: 'text', line: 1 });
	expect(chooseIn(view, 'first', last)?.cell).toBe(last);
	expect(chosen()).toEqual([3, 1]);
	// But not where a row of it was pressed on, nor in another table, nor on another page.
	focus.choose({ group: 'first', line: 2 });
	expect(chooseIn(view, 'first', last)?.cell).toEqual({ line: 2, cell: 0 });
	focus.choose({ group: 'second', line: null });
	expect(chooseIn(view, 'second', last)).toMatchObject({ line: 4, cell: { line: 4, cell: 0 } });
});

it('is gone through from row to row that differs from most, and round again', () => {
	page.lines.push(line(5, 'a\tb\tc'), line(6, 'd\te\tf'), line(7, 'g\th'), line(8, 'i\tj\tk'));
	page.groups = [block('all', [2, 5, 6, 7, 8])];
	view.choose({ group: 'all', line: 5, cell: { line: 5, cell: 1 } });
	const step = (by: 1 | -1) => stepOdd(view, 'all', by)?.cell;
	expect([step(1), step(1), step(-1)]).toEqual([
		{ line: 7, cell: 1 },
		{ line: 2, cell: 1 },
		{ line: 7, cell: 1 },
	]);
	expect(chosen()).toEqual([7, 1]);
	// Without a cell chosen it is the first one.
	view.choose({ group: 'all', line: 5 });
	expect(step(1)).toEqual({ line: 7, cell: 0 });
	view.choose({ group: 'all', line: 7, cell: { line: 7, cell: 1 } });
	// The last one was put right.
	page.lines = page.lines.map((row) =>
		row.text.split('\t').length === 2 ? { ...row, checked: true } : row,
	);
	expect(step(1)).toBeUndefined();
	expect(chosen()).toEqual([7, 1]);
});

it('gets the window by its button, also where another one is chosen, and by the key where there is one', () => {
	view.choose({ group: 'first', line: 3, cell: { line: 3, cell: 1 } });
	largeTable.open(view, 'second');
	expect([largeTable.isOn, ...chosen()]).toEqual([true, 4, 0]);
	largeTable.close();
	page.groups = [page.groups[0]];
	largeTable.open(view);
	expect(largeTable.isOn).toBe(false);
});
