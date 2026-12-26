/** Have another one of a page's texts on it, with a word to the person and the way back. */
import { toast } from '@ui-kit/core/toast';
import { reading } from '#lib/engine/reading.svelte.ts';
import { t } from '#lib/i18n.svelte.ts';
import { edits } from '#lib/library/edits.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import { textName } from '#lib/text-names.ts';
import type { ImageDocument, TextVersion } from '#lib/types.ts';
import { tellChange } from './change-notice.svelte.ts';

/** Another text cannot be put on a page while something is being written on its scan. */
export const canUseText = (page: ImageDocument): boolean =>
	!library.pagesBeside(page).some((each) => reading.pages.includes(each));

export async function useText(page: ImageDocument, version: TextVersion): Promise<void> {
	const name = textName(version);
	if (await edits.use(page, version)) tellChange(page, t('version.used', { name }));
	else toast.error(t('version.gone', { name }));
}
