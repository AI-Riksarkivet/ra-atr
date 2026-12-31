/**
 * Lines that a person has seen to as pictures with their text, for the training of a model that reads line by line, such
 * as TrOCR: a folder of pictures and `metadata.jsonl`, which says what stands in each. `load_dataset("imagefolder")`
 * takes it as it is (https://huggingface.co/docs/datasets/image_dataset#imagefolder).
 */
import { isRow, writtenBlocks } from '../blocks.ts';
import { isSeen, pageName, type Page, type Rect } from '../page.ts';

/** The pictures of these places of a page as JPEGs, in their order; null where the page's picture is not there. */
export type Cut = (page: Page, places: readonly Rect[]) => Promise<Blob[] | null>;

interface Pair {
	place: Rect;
	text: string;
}

/**
 * Those that are right by a person's word, and whose place was measured: a page reader says only where a block is. A row
 * of a table is more than a line of text.
 */
function pairsOn(page: Page): Pair[] {
	const seen = new Set(page.lines.flatMap((line) => (isSeen(line) ? line.id : [])));
	if (seen.size === 0) return [];
	return writtenBlocks(page).flatMap(({ lines }) =>
		lines.flatMap((line) => {
			const { id, place, text } = line;
			const isOne = seen.has(id) && place && place.rect.w > 0 && place.rect.h > 0 && !isRow(line);
			return isOne ? [{ place: place.rect, text: text.trim() }] : [];
		}),
	);
}

export const hasPairs = (page: Page): boolean => pairsOn(page).length > 0;

const pictureName = (base: string, i: number): string =>
	`${base}-${String(i + 1).padStart(3, '0')}.jpg`;

/** Which page a line is of is said too: whoever tests a model does so on pages that it was not trained on. */
const listOf = (page: Page, base: string, pairs: readonly Pair[]): string =>
	pairs
		.map(({ text }, i) => ({ file_name: pictureName(base, i), text, page: pageName(page) }))
		.map((row) => `${JSON.stringify(row)}\n`)
		.join('');

/** What the list says of a page's lines. `base`: what their pictures are called after. */
export const writeList = (page: Page, base: string): string => listOf(page, base, pairsOn(page));

/** Something that goes into a ZIP. */
export interface PackedFile {
	name: string;
	data: Blob;
	/** It gets smaller, as text does. */
	shrinks?: boolean;
}

/** The pictures page by page, and last what stands in them. */
export async function* trainingFiles(
	pages: readonly (readonly [base: string, page: Page])[],
	cut: Cut,
	onPage?: (done: number) => void,
): AsyncGenerator<PackedFile> {
	const list: string[] = [];
	for (const [index, [base, page]] of pages.entries()) {
		const pairs = pairsOn(page);
		const places = pairs.map(({ place }) => place);
		// One page at a time: the scans of a volume would not fit in memory together.
		// oxlint-disable-next-line no-await-in-loop
		const pictures = await cut(page, places);
		if (pictures) {
			list.push(listOf(page, base, pairs));
			for (const [i, data] of pictures.entries()) yield { name: pictureName(base, i), data };
		}
		onPage?.(index + 1);
	}
	yield { name: 'metadata.jsonl', data: new Blob(list), shrinks: true };
}
