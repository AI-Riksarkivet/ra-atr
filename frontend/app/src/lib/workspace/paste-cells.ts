/** Take what was copied into a table, and empty its cells: one of them, or several with a word on it. */
import { toast } from '@ui-kit/core/toast';
import { amountOf, listOf } from '#lib/amounts.ts';
import { t } from '#lib/i18n.svelte.ts';
import { tellChange } from './change-notice.svelte.ts';
import { canChangeLines } from './remove.ts';
import { sizeOf } from './table-area.ts';
import type { TextView } from './text-view.svelte.ts';

/**
 * From the first chosen cell on. A single text goes into each of them. One cell is taken like one that was typed. More are
 * told of: they may reach out of view, and make the table larger.
 */
export function pasteCells(view: TextView, copied: readonly (readonly string[])[]): void {
	const { area } = view.cells;
	const { chosenCell } = view.focus;
	if (!chosenCell || copied.length === 0) return;
	const [[only]] = copied;
	const isOne = copied.flat().length === 1;
	if (isOne && !area) return void view.cells.writeCell(chosenCell, only);
	if (!canChangeLines(view.page)) return void toast(t('cells.later'));
	const { rows: high, columns: wide } = area ? sizeOf(area) : { rows: 1, columns: 1 };
	const texts = isOne ? Array<string[]>(high).fill(Array<string>(wide).fill(only)) : copied;
	const grown = view.cells.writeCells(texts);
	if (!grown) return;
	const { rows, columns } = grown;
	const more = [
		...(rows > 0 ? [amountOf('table.rows', rows)] : []),
		...(columns > 0 ? [amountOf('table.columns', columns)] : []),
	];
	tellChange(
		view.page,
		amountOf('cells.pasted', texts.flat().length),
		more.length > 0 ? t('cells.pasted.more', { what: listOf(more) }) : undefined,
	);
}

/** Take the text out of the chosen cells. */
export function emptyCells(view: TextView): void {
	if (!view.cells.area) return view.cells.emptyCell();
	if (!canChangeLines(view.page)) return void toast(t('cells.later'));
	const count = view.cells.emptyCells();
	if (count > 0) tellChange(view.page, amountOf('cells.emptied', count));
}
