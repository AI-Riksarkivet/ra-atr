import { beforeEach, expect, it, vi } from 'vitest';
import type { Area } from './table-area.ts';
import type { TextView } from './text-view.svelte.ts';

const { tellChange, toast, state } = vi.hoisted(() => ({
	tellChange: vi.fn(),
	toast: vi.fn(),
	state: { canChange: true },
}));
vi.mock('./change-notice.svelte.ts', () => ({ tellChange }));
vi.mock('./remove.ts', () => ({ canChangeLines: () => state.canChange }));
vi.mock('@ui-kit/core/toast', () => ({ toast }));

const { emptyCells, pasteCells } = await import('./paste-cells.ts');

const page = {};
const [writeCell, writeCells] = [vi.fn(), vi.fn()];
const own = { emptyCell: vi.fn(), emptyCells: vi.fn() };
const view = {
	page,
	focus: { chosenCell: { line: 2, cell: 1 } },
	cells: { area: null as Area | null, ...own, writeCell, writeCells },
};
const asView = view as unknown as TextView;

beforeEach(() => {
	vi.clearAllMocks();
	state.canChange = true;
	view.cells.area = null;
	writeCells.mockReturnValue({ rows: 0, columns: 0 });
});

it('one cell is taken like one that was typed, also while the page is read', () => {
	state.canChange = false;
	pasteCells(asView, [['12']]);
	expect(writeCell).toHaveBeenCalledWith({ line: 2, cell: 1 }, '12');
	pasteCells(asView, []);
	expect(writeCell).toHaveBeenCalledTimes(1);
	expect([writeCells, tellChange, toast].every((each) => each.mock.calls.length === 0)).toBe(true);
});

it('of many it is said how many they were, and that the table is larger where it had to grow', () => {
	pasteCells(asView, [['12', '13'], ['14']]);
	expect(writeCells).toHaveBeenCalledWith([['12', '13'], ['14']]);
	expect(tellChange).toHaveBeenLastCalledWith(page, '3 cells pasted', undefined);
	writeCells.mockReturnValue({ rows: 2, columns: 1 });
	pasteCells(asView, [['12', '13'], ['14']]);
	expect(tellChange.mock.lastCall![2]).toMatch(/grown by 2 rows and 1 column\./);
	writeCells.mockReturnValue({ rows: 0, columns: 1 });
	pasteCells(asView, [['12', '13'], ['14']]);
	expect(tellChange.mock.lastCall![2]).toMatch(/grown by 1 column\./);
	// Nothing of it was new.
	writeCells.mockReturnValue(null);
	pasteCells(asView, [['12', '13'], ['14']]);
	expect(tellChange).toHaveBeenCalledTimes(3);
});

it('many cannot be taken while the page is read, and that is said', () => {
	state.canChange = false;
	pasteCells(asView, [['12', '13']]);
	expect(writeCells).not.toHaveBeenCalled();
	expect(toast.mock.lastCall![0]).toMatch(/being read/);
});

it('one text goes into each of the cells that are chosen, where they are several', () => {
	view.cells.area = { top: 0, bottom: 1, left: 1, right: 2 };
	pasteCells(asView, [['ditto']]);
	expect(writeCells).toHaveBeenCalledWith([
		['ditto', 'ditto'],
		['ditto', 'ditto'],
	]);
	expect(tellChange).toHaveBeenLastCalledWith(page, '4 cells pasted', undefined);
	// Many are taken as they are, from the first of these on.
	pasteCells(asView, [['12', '13']]);
	expect(writeCells).toHaveBeenLastCalledWith([['12', '13']]);
});

it('one cell is emptied without a word, and of several it is said how many had a text', () => {
	emptyCells(asView);
	expect(own.emptyCell).toHaveBeenCalledTimes(1);
	view.cells.area = { top: 0, bottom: 1, left: 1, right: 2 };
	own.emptyCells.mockReturnValue(3);
	emptyCells(asView);
	expect(tellChange).toHaveBeenLastCalledWith(page, '3 cells emptied');
	own.emptyCells.mockReturnValue(0);
	emptyCells(asView);
	expect(tellChange).toHaveBeenCalledTimes(1);
	state.canChange = false;
	emptyCells(asView);
	expect(own.emptyCells).toHaveBeenCalledTimes(2);
	expect(toast.mock.lastCall![0]).toMatch(/being read/);
});
