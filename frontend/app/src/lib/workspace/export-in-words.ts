/** What a person is told of the pages in the file they save. */
import { EXPORT_FORMATS, type FormatId } from '@ra-atr/document';
import { amountOf, listOf } from '#lib/amounts.ts';
import { standingOf } from '#lib/engine/page-status.ts';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import { numberOf } from '#lib/scans/pages.ts';
import type { ImageDocument } from '#lib/types.ts';

const say = (what: Parameters<typeof amountOf>[0], pages: readonly ImageDocument[]): string =>
	amountOf(what, pages.length, { pages: listOf(pages.map(numberOf)) });

/** Which of the pages a person sees before they save, and what becomes of the others; null where there are none. */
export function whatIsShown(
	page: ImageDocument,
	{ length }: readonly ImageDocument[],
	isOneFile: boolean,
): string | null {
	const amounts = { page: numberOf(page), n: length.toLocaleString(getLocale()) };
	return length > 1 ? t(`export.shown.${isOneFile ? 'together' : 'apart'}`, amounts) : null;
}

/** Which pages of the file that was saved have no picture. */
export function withoutPicture(pages: readonly ImageDocument[], format: FormatId): string {
	if (format === 'training') return say('export.without.lines', pages);
	const isAmongText = EXPORT_FORMATS.find(({ id }) => id === format)?.cutouts;
	return say(isAmongText ? 'export.without.cutouts' : 'export.without', pages);
}

/** Which pages were not read to their end; null where all were, or a person has found them right as they are. */
export function readInPart(pages: readonly ImageDocument[]): string | null {
	const those = pages.filter((page) => standingOf(page) === 'partly');
	return those.length > 0 ? say('export.partly', those) : null;
}
