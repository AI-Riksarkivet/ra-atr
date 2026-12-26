/** A person says that all of a page is right as it stands, with the way back. */
import { toast } from '@ui-kit/core/toast';
import { outcomeOf } from '#lib/engine/outcome.svelte.ts';
import { canBeChecked } from '#lib/engine/page-status.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { t } from '#lib/i18n.svelte.ts';
import { edits } from '#lib/library/edits.svelte.ts';
import { numberOf } from '#lib/scans/pages.ts';
import type { ImageDocument } from '#lib/types.ts';
import { tellChange } from './change-notice.svelte.ts';

/** While a page is read its text is not all there. */
export const mayCheck = (page: ImageDocument): boolean =>
	canBeChecked(page) && !reading.pages.includes(page);

export function checkPage(page: ImageDocument): void {
	if (!mayCheck(page)) return;
	if (outcomeOf(page) === 'checked') return void toast(t('page.isChecked'), { id: 'checked' });
	edits.check(page);
	tellChange(page, t('page.checked', { n: numberOf(page) }));
}
