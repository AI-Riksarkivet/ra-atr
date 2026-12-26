/** Takes the texts out of files and to the pages that they are of. */
import { readTranscription, TRANSCRIPTIONS } from '@ra-atr/document';
import { edits } from '#lib/library/edits.svelte.ts';
import type { Content } from '#lib/library/content.ts';
import { library, type OpenedFile, type Volume } from '#lib/library/library.svelte.ts';
import { plain } from '#lib/library/plain.ts';
import { textOn } from '#lib/library/versions.ts';
import { note } from '#lib/log/note.ts';
import { byScan } from '#lib/scans/pages.ts';
import { trueSize } from '#lib/scans/scans.svelte.ts';
import type { ImageDocument, Size } from '#lib/types.ts';
import type { Dropped } from '#lib/ui/drop-zone/index.ts';
import { contentOfScan, hasPlaces, isSameShape } from './content.ts';
import type { FoundText, Match, ScanFile, ScanText } from './match.ts';

/** The files that can hold the text of a page, as for a file input. */
export const TEXT_FILES = TRANSCRIPTIONS.join(',');

const folderOf = (path = ''): string => path.replace(/[\\/]?[^\\/]*$/, '');

/** What there is in files. */
export interface TextsFound {
	texts: FoundText[];
	/** The names of those that are damaged. */
	damaged: string[];
}

/** So many files or scans are seen to at a time: most of it is waiting for the browser. */
const LANES = 8;

async function inLanes<T>(
	all: readonly T[],
	work: (each: T, i: number) => Promise<void>,
): Promise<void> {
	const waiting = all.entries();
	const lane = async (): Promise<void> => {
		for (const [i, each] of waiting) await work(each, i);
	};
	await Promise.all(Array.from({ length: LANES }, lane));
}

/** The texts in the files. One that says something else, as the description of a whole volume does, has none. */
export async function textsIn({
	files,
	paths,
}: Pick<Dropped, 'files' | 'paths'>): Promise<TextsFound> {
	const texts: FoundText[][] = files.map(() => []);
	const damaged: string[] = [];
	let error: unknown;
	await inLanes(files, async (file, i) => {
		try {
			const pages = readTranscription(new Uint8Array(await file.arrayBuffer()));
			const from = { file: file.name, folder: folderOf(paths?.get(file)) };
			texts[i] = pages
				.filter(({ groups }) => groups.length > 0)
				.map((page) => ({ ...page, ...from }));
		} catch (why) {
			error ??= why;
			damaged.push(file.name);
		}
	});
	if (damaged.length > 0)
		note('warning', 'files.open', 'Transcriptions could not be read', {
			facts: { outcome: 'damaged', files: damaged.length },
			error,
		});
	return { texts: texts.flat(), damaged };
}

/** A scan by the first of its pages, or the only one. */
export interface VolumeScan extends ScanFile {
	page: ImageDocument;
}

/** The scans of a volume. `opened`: the files that it was just made of, whose folders `paths` knows. */
export function scansIn(
	{ pages }: Pick<Volume, 'pages'>,
	opened: readonly OpenedFile[] = [],
	paths?: Dropped['paths'],
): VolumeScan[] {
	const folders = opened.flatMap(({ file, pages }) =>
		Array<string>(pages).fill(folderOf(paths?.get(file))),
	);
	return byScan(pages).map(([page]) => ({
		page,
		name: page.name,
		folder: folders[page.pageNumber - 1],
	}));
}

/** What became of texts: the pages that had none and have one now, those that have one more, and those that had it. */
export interface Taken {
	texts: ImageDocument[];
	versions: ImageDocument[];
	same: ImageDocument[];
	/** Take back what was done, but for the pages that were changed since. */
	undo: () => void;
}

/**
 * Put each text on its page, or among the page's other texts where that has one. `isChange`: whether a person can take
 * it back, and not where a volume was opened with its texts.
 */
export async function takeTexts(
	matches: readonly Match<Pick<VolumeScan, 'page'>>[],
	{ isChange = true, onscan }: { isChange?: boolean; onscan?: (count: number) => void } = {},
): Promise<Taken> {
	const steps: { page: ImageDocument; step: unknown }[] = [];
	const undo = (): void => {
		for (const { page, step } of steps.toReversed())
			if (edits.last(page) === step) edits.undo(page);
	};
	const taken: Taken = { texts: [], versions: [], same: [], undo };
	let count = 0;
	await inLanes(matches, async ({ scan, texts }) => {
		for (const { page, text } of await textsOnPages(scan.page, texts)) {
			const before = edits.last(page);
			const how = await edits.load(page, text, { isChange });
			taken[how === null ? 'same' : (`${how}s` as const)].push(page);
			const step = edits.last(page);
			if (step !== before) steps.push({ page, step });
		}
		onscan?.(++count);
	});
	void library.keepInTurn();
	return taken;
}

/** The scan's texts as they stand on its pages. */
async function textsOnPages(
	of: ImageDocument,
	texts: Match<unknown>['texts'],
): Promise<{ page: ImageDocument; text: Content }[]> {
	if (library.pagesBeside(of).length === 0) return [];
	const size = await sizeFor(of, texts.flat());
	const pages = library.pagesBeside(of);
	const at = Date.now();
	return texts
		.flatMap((halves) => {
			const made = { at, file: nameOf(halves, texts) };
			// On a scan that is one page its two halves are one text.
			if (pages.length === 1)
				return { page: pages[0], text: textOn(contentOfScan(halves, size, made), pages[0]) };
			return halves.flatMap((half) => {
				const text = contentOfScan([half], size, made);
				const own = pages.filter(({ part }) => part?.side === half.side);
				// Of an opening each line goes to the page that it stands on, where the file says where that is.
				const on = own.length > 0 ? own : hasPlaces(text) ? pages : pages.slice(0, 1);
				return on.map((page) => ({ page, text: textOn(text, page) }));
			});
		})
		.filter(({ text }) => text.groups.length > 0);
}

/** The size of the scan. Where the files say the same as the volume's list, that needs no measuring. */
async function sizeFor(page: ImageDocument, texts: readonly ScanText[]): Promise<Size | null> {
	const known = page.part?.scan ?? page.imageSize;
	const isRight = known && texts.every(({ size }) => !size || isSameShape(size, known));
	return isRight || page.part ? plain(known!) : trueSize(page);
}

/** What a text is called: by its file, and by the folder of that where the scan has another one with the same name. */
function nameOf(halves: readonly ScanText[], all: readonly (readonly ScanText[])[]): string {
	const [{ file, folder }] = halves;
	const isAlone = all.filter(([other]) => other.file === file).length === 1;
	const within = isAlone ? '' : folder.replace(/^.*[\\/]/, '');
	return `${within && `${within}/`}${halves.map(({ file }) => file).join(' + ')}`;
}
