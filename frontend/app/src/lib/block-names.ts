/** What a block is called on the screen. Its stored name (`LineGroup.name`) is what a person wrote or a model gave. */
import { classKey, kindName as nameOfKind } from '@ra-atr/document';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import { readerName } from '#lib/reader-document.ts';
import type { LineGroup } from '#lib/types.ts';

type Named = Pick<LineGroup, 'id' | 'name' | 'blockClass'>;

/** A region as the layout model names it: `text_region (93%)`, or `TextRegion (93%)`. */
const FOUND = /^text_?region \((\d+)%\)$/i;

/** How sure the layout model was of a region it found, 0 to 100; null for any other block. */
export function foundWith(group: Pick<LineGroup, 'name'>): number | null {
	const sure = FOUND.exec(group.name)?.[1];
	return sure === undefined ? null : Number(sure);
}

/** What a kind of block (`classKey`) is called; one that only the model has a word for, by that word. */
export const kindName = (kind: string): string => nameOfKind(kind, getLocale());

/** Whether it has a name of its own, and is not called by its kind. */
export function hasOwnName(group: Named): boolean {
	const { id, name, blockClass } = group;
	if (blockClass && name === readerName(blockClass, id)) return false;
	// One that a layout model found, that a person drew, or that a file has no word for.
	return foundWith(group) === null && name !== t('group.name', { n: id.replace('group-', '') });
}

/** A block's name without its number, which says where it comes in the reading and is written beside it. */
export const blockName = (group: Named): string =>
	hasOwnName(group) ? group.name : kindName(classKey(group.blockClass));
