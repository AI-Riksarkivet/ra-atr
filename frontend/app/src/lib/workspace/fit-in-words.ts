/** What is said of a table whose rows do not fit together. */
import { t } from '#lib/i18n.svelte.ts';
import type { Line } from '#lib/types.ts';
import type { Fit } from './pieces.ts';

/** Why the table is not to be trusted. */
const doubtOver = ({ least, most }: Fit): string => t('table.doubt', { least, most });

/** What a table is to be looked at for; null where nothing speaks against it. */
export const doubtInWords = (fit: Fit | null | undefined): string | null =>
	fit?.isInDoubt ? `${doubtOver(fit)} ${t('table.check.about')}` : null;

/** What the rows are that differ from the others. */
export const oddRowsInWords = (fit: Fit): string =>
	fit.isOfMost ? t('table.odd.about', { usual: fit.usual }) : doubtOver(fit);

/** What is odd about a row; null for one that is like the others. */
export function oddInWords(
	fit: Fit | undefined,
	{ id, text }: Pick<Line, 'id' | 'text'>,
): string | null {
	if (!fit?.odd.has(id)) return null;
	const { usual, least, most, isOfMost } = fit;
	const n = text.split('\t').length;
	return isOfMost ? t('table.row.odd', { n, usual }) : t('table.row.odd.among', { n, least, most });
}
