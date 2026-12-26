/** The pages' pictures for a PDF, and what a person is told of those that could not be had. */
import type { PageImage } from '@ra-atr/document';
import { amountOf, listOf } from '#lib/amounts.ts';
import { library } from '#lib/library/library.svelte.ts';
import { smaller } from '#lib/library/pictures.ts';
import { numberOf } from '#lib/scans/pages.ts';
import type { ImageDocument } from '#lib/types.ts';

/** It is no larger than this on its longer side: sharp on paper, and light to send. */
const PDF_SIDE = 2400;

async function pictureOf(id: string): Promise<PageImage | null> {
	const page = library.page(id);
	const whole = page && (await library.picture(page));
	if (!whole) return null;
	const { picture, size } = await smaller(whole, PDF_SIDE, { quality: 0.85 });
	return { jpeg: new Uint8Array(await picture.arrayBuffer()), ...size };
}

/** The page's picture. An archive's comes over the network: it is asked for once more. Null where that is no help. */
export const pdfPicture = async (id: string): Promise<PageImage | null> =>
	(await pictureOf(id)) ?? pictureOf(id);

/** Which pages of the file that was saved have no picture. */
export function withoutPicture(
	pages: readonly Pick<ImageDocument, 'pageNumber' | 'part'>[],
): string {
	return amountOf('export.without', pages.length, { pages: listOf(pages.map(numberOf)) });
}
