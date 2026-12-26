// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageFocus } from '@ra-atr/page-viewer';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument, Line } from '#lib/types.ts';

interface Notice {
	action: { onClick: () => void };
}
const { reading, toast } = vi.hoisted(() => ({
	reading: { pages: [] as unknown[], resultOf: () => 'read', remove: vi.fn() },
	toast: vi.fn((_what: string, _with: Notice) => {}),
}));
vi.mock('#lib/engine/reading.svelte.ts', () => ({ reading }));
vi.mock('@ui-kit/core/toast', () => ({ toast }));

const { edits } = await import('#lib/library/edits.svelte.ts');
const { remove, removeChosen } = await import('./remove.ts');
const { TextView } = await import('./text-view.svelte.ts');

const line = (id: number, text = `line ${id}`): Line => ({
	id,
	text,
	bbox: { x: 0, y: 100 * id, w: 900, h: 50, confidence: 1 },
	confidence: 1,
	complete: true,
});

let page: ImageDocument;
let focus: PageFocus;
let view: InstanceType<typeof TextView>;
const lines = () => page.groups.map(({ lineIds }) => lineIds);
const blocks = () => page.groups.map(({ id }) => id);

beforeEach(() => {
	library.remove('R1');
	const size = { width: 1000, height: 1000 };
	[page] = library.addArchive({ id: 'R1', title: 'Volume', pages: [{ number: 1, size }] }).pages;
	page.lines = [line(1), line(2), line(3), line(4, 'Lars\t12')];
	const group = (id: string, lineIds: number[]) => ({ id, name: id, lineIds, collapsed: false });
	page.groups = [group('first', [1, 2]), group('second', [3]), group('table', [4])];
	focus = new PageFocus();
	view = new TextView(page, focus);
	vi.clearAllMocks();
	reading.pages = [];
	reading.remove.mockImplementation((page, group) => edits.remove(page, group));
});

describe('what is chosen', () => {
	it('is a line: it goes, and the next one is chosen', () => {
		focus.choose({ group: 'first', line: 2 });
		expect(removeChosen(view)).toMatchObject({ group: 'second', line: 3 });
		expect(lines()).toEqual([[1], [3], [4]]);
		expect(focus.chosenLine).toBe(3);
	});

	it('is a word: its line goes', () => {
		focus.choose({ group: 'first', line: 1, word: { line: 1, word: 0 } });
		removeChosen(view);
		expect(lines()).toEqual([[2], [3], [4]]);
	});

	it('is a region: it goes with its lines, and the next one is chosen', () => {
		focus.choose({ group: 'first', line: null });
		expect(removeChosen(view)).toMatchObject({ group: 'second', line: null });
		expect(blocks()).toEqual(['second', 'table']);
		expect([focus.chosenGroup, focus.chosenLine]).toEqual(['second', null]);
	});

	it('is the last one: the one before it is chosen, and in the end nothing is', () => {
		focus.choose({ group: 'table', line: null });
		expect(removeChosen(view)?.group).toBe('second');
		expect(removeChosen(view)?.group).toBe('first');
		expect(removeChosen(view)).toBeNull();
		expect([blocks(), focus.chosenGroup]).toEqual([[], null]);
	});

	it('is a cell of a table: only its text goes', () => {
		focus.choose({ group: 'table', line: 4, cell: { line: 4, cell: 1 } });
		expect(removeChosen(view)).toBeNull();
		expect(page.lines.at(-1)?.text).toBe('Lars\t');
		expect(focus.chosenCell).toEqual({ line: 4, cell: 1 });
		expect(toast).not.toHaveBeenCalled();
	});

	it('is a word in a cell: the text of the cell goes, and the cell is chosen', () => {
		view.choose({ group: 'table', line: 4, word: { line: 4, word: 1 } });
		expect(focus.chosenWord).toEqual({ line: 4, word: 1 });
		removeChosen(view);
		expect(page.lines.at(-1)?.text).toBe('Lars\t');
		expect([focus.chosenWord, focus.chosenCell]).toEqual([null, { line: 4, cell: 1 }]);
	});

	it('is an empty cell: nothing is said of its row', () => {
		page.lines[3].text = 'Lars\t';
		focus.choose({ group: 'table', line: 4, cell: { line: 4, cell: 1 } });
		removeChosen(view);
		expect(page.lines[3].checked).toBeUndefined();
		expect(edits.canUndo(page)).toBe(false);
	});

	it('is nothing: nothing goes', () => {
		expect(removeChosen(view)).toBeNull();
		expect(blocks()).toHaveLength(3);
		expect(toast).not.toHaveBeenCalled();
	});
});

it('a line stays while its page is read, and a region does not', () => {
	reading.pages = [page];
	focus.choose({ group: 'first', line: 1 });
	expect(removeChosen(view)).toBeNull();
	expect([lines()[0], focus.chosenLine]).toEqual([[1, 2], 1]);
	focus.choose({ group: 'first', line: null });
	removeChosen(view);
	expect(blocks()).toEqual(['second', 'table']);
	// Through the reading, which looks no more for what is in it.
	expect(reading.remove).toHaveBeenCalledOnce();
});

it('a line that is gone by then takes nothing with it', () => {
	expect(remove(view, { group: 'first', line: 9 })).toBeNull();
	expect(blocks()).toHaveLength(3);
	expect(toast).not.toHaveBeenCalled();
});

it('the person is told what went, by its number, and can take it back there', () => {
	remove(view, { group: 'second', line: 3 });
	expect(toast.mock.calls[0][0]).toBe('Line 3 is removed');
	toast.mock.calls[0][1].action.onClick();
	expect(lines()).toEqual([[1, 2], [3], [4]]);
	remove(view, { group: 'second', line: null });
	expect(toast.mock.calls[1][0]).toBe('2 · second is removed');
	toast.mock.calls[1][1].action.onClick();
	expect(blocks()).toEqual(['first', 'second', 'table']);
});
