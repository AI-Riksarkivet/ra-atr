/** What a text of a page is called: by the file that it was loaded from, or by what has read it. */
import { titleOf } from '@ra-atr/reading';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import type { TextVersion } from '#lib/types.ts';

type Known = Pick<TextVersion, 'made' | 'models'>;

export const textName = ({ made, models }: Known): string =>
	made?.file ?? (models.map(titleOf).join(', ') || t('version.unknown'));

/** When it was read, or loaded; '' where that is not known. */
export const textDate = ({ made }: Known): string =>
	made
		? new Date(made.at).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })
		: '';
