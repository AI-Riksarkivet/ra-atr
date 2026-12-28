/** What a person is told of pages that are not whole in the file they save. */
import { amountOf, listOf } from '#lib/amounts.ts';
import { standingOf } from '#lib/engine/page-status.ts';
import { numberOf } from '#lib/scans/pages.ts';
import type { ImageDocument } from '#lib/types.ts';

const say = (what: Parameters<typeof amountOf>[0], pages: readonly ImageDocument[]): string =>
	amountOf(what, pages.length, { pages: listOf(pages.map(numberOf)) });

/** Which pages of the file that was saved have no picture. */
export const withoutPicture = (pages: readonly ImageDocument[]): string =>
	say('export.without', pages);

/** Which pages were not read to their end; null where all were, or a person has found them right as they are. */
export function readInPart(pages: readonly ImageDocument[]): string | null {
	const those = pages.filter((page) => standingOf(page) === 'partly');
	return those.length > 0 ? say('export.partly', those) : null;
}
