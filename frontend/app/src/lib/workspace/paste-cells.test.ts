import { beforeEach, expect, it, vi } from 'vitest';
import type { TextView } from './text-view.svelte.ts';

const { tellChange, toast, state } = vi.hoisted(() => ({
	tellChange: vi.fn(),
	toast: vi.fn(),
	state: { canChange: true },
}));
vi.mock('./change-notice.svelte.ts', () => ({ tellChange }));
vi.mock('./remove.ts', () => ({ canChangeLines: () => state.canChange }));
vi.mock('@ui-kit/core/toast', () => ({ toast }));

const { pasteCells } = await import('./paste-cells.ts');

const page = {};
const [writeCell, writeCells] = [vi.fn(), vi.fn()];
const view = {
	page,
	focus: { chosenCell: { line: 2, cell: 1 } },
	writeCell,
	writeCells,
} as unknown as TextView;

beforeEach(() => {
	vi.clearAllMocks();
	state.canChange = true;
	writeCells.mockReturnValue({ rows: 0, columns: 0 });
});

it('one cell is taken like one that was typed, also while the page is read', () => {
	state.canChange = false;
	pasteCells(view, [['12']]);
	expect(writeCell).toHaveBeenCalledWith({ line: 2, cell: 1 }, '12');
	pasteCells(view, []);
	expect(writeCell).toHaveBeenCalledTimes(1);
	expect([writeCells, tellChange, toast].every((each) => each.mock.calls.length === 0)).toBe(true);
});

it('of many it is said how many they were, and that the table is larger where it had to grow', () => {
	pasteCells(view, [['12', '13'], ['14']]);
	expect(writeCells).toHaveBeenCalledWith([['12', '13'], ['14']]);
	expect(tellChange).toHaveBeenLastCalledWith(page, '3 cells pasted', undefined);
	writeCells.mockReturnValue({ rows: 2, columns: 1 });
	pasteCells(view, [['12', '13'], ['14']]);
	expect(tellChange.mock.lastCall![2]).toMatch(/grown by 2 rows and 1 column\./);
	writeCells.mockReturnValue({ rows: 0, columns: 1 });
	pasteCells(view, [['12', '13'], ['14']]);
	expect(tellChange.mock.lastCall![2]).toMatch(/grown by 1 column\./);
	// Nothing of it was new.
	writeCells.mockReturnValue(null);
	pasteCells(view, [['12', '13'], ['14']]);
	expect(tellChange).toHaveBeenCalledTimes(3);
});

it('many cannot be taken while the page is read, and that is said', () => {
	state.canChange = false;
	pasteCells(view, [['12', '13']]);
	expect(writeCells).not.toHaveBeenCalled();
	expect(toast.mock.lastCall![0]).toMatch(/being read/);
});
