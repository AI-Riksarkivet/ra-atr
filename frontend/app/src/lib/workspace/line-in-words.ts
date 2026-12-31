/** What a person has done with a line. */
import { t } from '#lib/i18n.svelte.ts';
import type { Line } from '#lib/types.ts';

/** They have written in it, or have it from another text of the page. */
export const correctedInWords = ({
	takenFrom,
	partly,
}: Pick<Line, 'takenFrom' | 'partly'>): string =>
	partly === 'listed'
		? t('line.listed')
		: takenFrom
			? t('line.taken', { name: takenFrom })
			: t('line.corrected');
