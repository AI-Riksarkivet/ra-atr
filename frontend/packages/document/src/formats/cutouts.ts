/** The pictures on a page, cut out of it for a file that shows them among the text: a seal, a photograph, a map. */
import { blockText, classKey, isPicture, writtenBlocks, type WrittenBlock } from '../blocks.ts';
import type { Page, Rect } from '../page.ts';
import type { Cut } from './training.ts';

export interface PagePicture {
	rect: Rect;
	/** What it shows, by its caption where it has one. */
	label: string;
}

/** A picture as it lies in a file. */
export interface Cutout {
	name: string;
	jpeg: Uint8Array;
}

/** Those of each page, in the order of the page; a page whose scan cannot be had is not in it. */
export type Cutouts = ReadonlyMap<Page, readonly Cutout[]>;

/** A diagram has text in it, and is a picture all the same. */
const showsPicture = ({ cls, rect }: WrittenBlock): boolean =>
	(isPicture({ cls }) || classKey(cls) === 'chart') && !!rect && rect.w > 0 && rect.h > 0;

/** What a file says of one of `blocks`. A caption mostly stands below its picture. */
function pictureOf(block: WrittenBlock, i: number, blocks: readonly WrittenBlock[]): PagePicture {
	const caption = [blocks[i + 1], blocks[i - 1]].find((near) => classKey(near?.cls) === 'caption');
	const label = caption ? blockText(caption).replaceAll(/\s+/g, ' ') : block.name;
	return { rect: block.rect!, label };
}

/** By their blocks, for a file that writes one block after the other. */
export function pictureBlocks(blocks: readonly WrittenBlock[]): Map<WrittenBlock, PagePicture> {
	return new Map(
		blocks.flatMap((block, i) =>
			showsPicture(block) ? [[block, pictureOf(block, i, blocks)] as const] : [],
		),
	);
}

const picturesOn = (page: Page): PagePicture[] => [...pictureBlocks(writtenBlocks(page)).values()];

export const hasPictures = (page: Page): boolean => writtenBlocks(page).some(showsPicture);

const nameOf = (base: string, i: number): string => `${base}-${i + 1}.jpg`;

/** Their names alone, for a look at the file. */
export const namedOnly = (page: Page, base: string): Cutouts =>
	new Map([
		[page, picturesOn(page).map((_, i) => ({ name: nameOf(base, i), jpeg: new Uint8Array() }))],
	]);

/** Cut out page by page: the scans of a volume would not fit in memory together. */
export async function cutOutAll(
	pages: readonly (readonly [base: string, page: Page])[],
	cut: Cut,
	onPage?: (done: number) => void,
): Promise<Cutouts> {
	const cutouts = new Map<Page, Cutout[]>();
	for (const [index, [base, page]] of pages.entries()) {
		const places = picturesOn(page).map(({ rect }) => rect);
		// oxlint-disable-next-line no-await-in-loop
		const pictures = places.length > 0 ? await cut(page, places) : null;
		if (pictures) {
			// oxlint-disable-next-line no-await-in-loop
			const bytes = await Promise.all(pictures.map((picture) => picture.arrayBuffer()));
			cutouts.set(
				page,
				bytes.map((own, i) => ({ name: nameOf(base, i), jpeg: new Uint8Array(own) })),
			);
		}
		onPage?.(index + 1);
	}
	return cutouts;
}
