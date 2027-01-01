/** The pages as a file takes them that has their pictures, or the places of their lines. */
import type { PageImage, Rect } from '@ra-atr/document';
import { library } from '#lib/library/library.svelte.ts';
import { cutPlaces, smaller } from '#lib/library/pictures.ts';
import type { ImageDocument } from '#lib/types.ts';
import { wordPlaces } from '#lib/word-places/word-places.svelte.ts';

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

/** The pictures of these places of the page, as sharp as its scan is; null where that cannot be had, also like this. */
export async function linePictures(
	{ id, imageSize }: ImageDocument,
	places: readonly Rect[],
	limits?: Parameters<typeof cutPlaces>[3],
): Promise<Blob[] | null> {
	const page = library.page(id);
	const whole = page && ((await library.picture(page)) ?? (await library.picture(page)));
	return whole ? cutPlaces(whole, imageSize, places, limits) : null;
}

/** The pictures that are on the page, sharp on paper, and light enough for a whole volume of them in one file. */
export const pagePictures = (
	page: ImageDocument,
	places: readonly Rect[],
): Promise<Blob[] | null> => linePictures(page, places, { most: 1600, quality: 0.85 });

/**
 * The page with its words where they stand: a search in a PDF marks the word itself, and other programs are told where
 * each line is. The page that is open has them already; every other gets them here. What was written in the page since the
 * file was begun stays out of it.
 */
export async function placedWords(page: ImageDocument): Promise<ImageDocument> {
	const open = library.page(page.id);
	if (!open) return page;
	await wordPlaces.place(open);
	const now = new Map(open.lines.map((line) => [line.id, line]));
	return {
		...page,
		lines: page.lines.map((line) => {
			const { text, words, placed, stale } = now.get(line.id) ?? line;
			return text === line.text ? { ...line, words, placed, stale } : line;
		}),
	};
}
