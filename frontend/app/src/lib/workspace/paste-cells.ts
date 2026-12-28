/** Take what was copied elsewhere into a table, from the chosen cell on. */
import { toast } from '@ui-kit/core/toast';
import { amountOf, listOf } from '#lib/amounts.ts';
import { t } from '#lib/i18n.svelte.ts';
import { tellChange } from './change-notice.svelte.ts';
import { canChangeLines } from './remove.ts';
import type { TextView } from './text-view.svelte.ts';

/** One cell is taken like one that was typed. More are told of: they may reach out of view, and make the table larger. */
export function pasteCells(view: TextView, texts: readonly (readonly string[])[]): void {
	const { chosenCell } = view.focus;
	if (!chosenCell || texts.length === 0) return;
	const [[only]] = texts;
	const count = texts.flat().length;
	if (count === 1) return void view.writeCell(chosenCell, only);
	if (!canChangeLines(view.page)) return void toast(t('cells.later'));
	const grown = view.writeCells(texts);
	if (!grown) return;
	const { rows, columns } = grown;
	const more = [
		...(rows > 0 ? [amountOf('table.rows', rows)] : []),
		...(columns > 0 ? [amountOf('table.columns', columns)] : []),
	];
	tellChange(
		view.page,
		amountOf('cells.pasted', count),
		more.length > 0 ? t('cells.pasted.more', { what: listOf(more) }) : undefined,
	);
}
