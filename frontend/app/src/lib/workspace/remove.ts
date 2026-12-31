/** Take something off the page, with a word to the person and the way back. */
import type { PageTarget } from '@ra-atr/page-viewer';
import { blockName } from '#lib/block-names.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { t } from '#lib/i18n.svelte.ts';
import { edits } from '#lib/library/edits.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { tellChange } from './change-notice.svelte.ts';
import type { TextView } from './text-view.svelte.ts';

/**
 * Whether a person can add lines to the page and remove them. While it is written its lines are counted: the words that
 * come last are given to them by their places.
 */
export const canChangeLines = (page: ImageDocument): boolean => !reading.pages.includes(page);

/** Remove a line, or a block with its lines. What comes after it, or before the last one; null where none is left. */
export function remove(view: TextView, { group: id, line: lineId }: PageTarget): PageTarget | null {
	const { page } = view;
	const line = page.lines.find((line) => line.id === lineId);
	const group = page.groups.find((group) => group.id === id);
	if (!group || (lineId !== null && !line)) return null;
	const all: PageTarget[] = line
		? view.order
		: view.blocks.map(({ group }) => ({ group: group.id, line: null }));
	const at = all.findIndex((other) => (line ? other.line === lineId : other.group === id));
	const next = all[at + 1] ?? all[at - 1] ?? null;
	const what = line
		? t('line.removed', { n: view.places.get(line.id)! })
		: t('block.removed', { name: `${page.groups.indexOf(group) + 1} · ${blockName(group)}` });
	if (line) edits.removeLine(page, line);
	else reading.remove(page, group);
	tellChange(page, what);
	return next;
}

/** Remove what is chosen; of a table's row the text of the cell that is. Where the person is then. */
export function removeChosen(view: TextView): PageTarget | null {
	const { chosenGroup, chosenLine, chosenCell } = view.focus;
	if (chosenCell) view.cells.emptyCell();
	const group = chosenLine === null ? chosenGroup : view.groupOf(chosenLine)?.id;
	if (chosenCell || !group || (chosenLine !== null && !canChangeLines(view.page))) return null;
	const next = remove(view, { group, line: chosenLine });
	view.focus.choose(null);
	return next && view.choose(next);
}
