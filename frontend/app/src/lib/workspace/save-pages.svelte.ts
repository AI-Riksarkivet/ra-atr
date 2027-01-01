/** What was read, as a file of the person's: at once, or when the pages that are still unread have been read, too. */
import {
	EXPORT_FORMATS,
	exportPages,
	exportTraining,
	fileName,
	hasContentFor,
	pageName,
	type ExportedFile,
	type FormatId,
} from '@ra-atr/document';
import { toast } from '@ui-kit/core/toast';
import { amountOf } from '#lib/amounts.ts';
import { saveFile } from '#lib/computer.ts';
import { engine } from '#lib/engine/engine.svelte.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { t } from '#lib/i18n.svelte.ts';
import { library, nameOfFile, type Volume } from '#lib/library/library.svelte.ts';
import { plain } from '#lib/library/plain.ts';
import { zip } from '#lib/library/zip.ts';
import { note } from '#lib/log/note.ts';
import { atWork } from '#lib/shell/at-work.svelte.ts';
import { isBare, resultOf } from '#lib/engine/page-status.ts';
import { PATIENCE, scans } from '#lib/scans/scans.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { withoutPicture } from './export-in-words.ts';
import { linePictures, pagePictures, pdfPicture, placedWords } from './pdf-pages.ts';
import { readPages } from './read.ts';

export interface Wanted {
	volume: Volume;
	format: FormatId;
	/** All pages in one file, where the format can hold them. */
	joined: boolean;
	/** Words that are cut over two lines in one piece, where the format can have them so. */
	wholeWords: boolean;
	/** The pictures of the pages among their text, where the format can show them. */
	pictures: boolean;
}

/** Those that there is a text of: a page that is read again goes into the file with its former one. */
export function withText(some: readonly ImageDocument[]): ImageDocument[] {
	return some.flatMap((each) => {
		const finished = library.finished(each);
		return finished && !isBare(finished) ? finished : [];
	});
}

/** The file, and the pages of it that there is no picture of. */
async function made(
	pages: readonly ImageDocument[],
	{ volume, format, joined, wholeWords, pictures }: Wanted,
	more: { onPage?: (n: number) => void; zip?: boolean } = {},
): Promise<{
	file: ExportedFile | Awaited<ReturnType<typeof exportTraining>>;
	missing: ImageDocument[];
}> {
	const missing: ImageDocument[] = [];
	const began = performance.now();
	const some = pages.map((each) => plain(each));
	const name = nameOfFile(volume);
	/** What there is no picture for is told of. */
	const orMissing = <T>(page: ImageDocument, of: T | null): T | null => {
		if (!of) missing.push(page);
		return of;
	};
	const file =
		format === 'training'
			? await exportTraining(some, {
					name,
					cut: async (each, places) => {
						const page = each as ImageDocument;
						return orMissing(page, await linePictures(page, places));
					},
					pack: zip,
					...more,
				})
			: await exportPages(some, {
					format,
					name,
					joined,
					wholeWords,
					image: async (each) => {
						const page = each as ImageDocument;
						return orMissing(page, await pdfPicture(page.id));
					},
					placed: (each) => placedWords(each as ImageDocument),
					...(pictures && {
						cut: async (each, places) => {
							const page = each as ImageDocument;
							return orMissing(page, await pagePictures(page, places));
						},
					}),
					...more,
				});
	note('info', 'volume.export', 'Pages were exported', {
		facts: { format, pages: pages.length, outcome: 'exported', missing: missing.length },
		took: performance.now() - began,
	});
	return { file, missing };
}

const noteFailure = (format: FormatId, pages: number, error: unknown): void =>
	note('error', 'volume.export', 'Pages could not be exported', {
		facts: { format, pages, outcome: 'failed' },
		error,
	});

/** Save them now. The pages that there is no picture of for the file; null when the person gave it up. */
export async function savePages(
	pages: readonly ImageDocument[],
	wanted: Wanted,
	onPage: (n: number) => void,
): Promise<ImageDocument[] | null> {
	try {
		return await atWork.writing(async () => {
			const { file, missing } = await made(pages, wanted, { onPage });
			return (await saveFile(file)) ? missing : null;
		});
	} catch (error) {
		noteFailure(wanted.format, pages.length, error);
		throw error;
	}
}

/** When none of them is waited for any more. */
function whenRead(pages: () => readonly ImageDocument[]): Promise<void> {
	const { promise, resolve } = Promise.withResolvers<void>();
	const end = $effect.root(() => {
		$effect(() => {
			if (!pages().some((page) => reading.isAsked(page))) resolve();
		});
	});
	return promise.finally(end);
}

/** There is no file, and why is no fault. */
class NoFile extends Error {}

/**
 * Read those of them that are unread, and save them all then. Where the file goes is asked first, so that nobody has to
 * come back for it. A page that could not be read is told of when the reading ends, and keeps no other from being saved.
 * `picked`: the person picked these pages, covers and all.
 */
export async function readAndSave(
	given: readonly ImageDocument[],
	wanted: Wanted,
	picked: boolean,
): Promise<void> {
	const { volume, format, joined, pictures } = wanted;
	const { extension, type, joins, alwaysJoined, cutouts } = EXPORT_FORMATS.find(
		({ id }) => id === format,
	)!;
	const [only] = given.length === 1 ? given : [];
	const name = fileName(only ? pageName(only) : nameOfFile(volume));
	// An opening that was picked before it is cut was picked with both of its pages.
	const uncut = new Set(given.filter(({ part }) => !part?.side));
	const now = () => given.flatMap((page) => (uncut.has(page) ? library.pagesBeside(page) : [page]));
	// One page has a file of its own, and two are packed: which it is has to be known before there is a name.
	const isNew = !!only && reading.unread(given, picked).length > 0;
	if (isNew) await scans.settle(only, AbortSignal.timeout(PATIENCE));
	// Nobody has seen yet whether it is an opening.
	const isUnseen = isNew && scans.isOn && !only.part && !only.finding;
	const isMany = (now().length > 1 || isUnseen) && !alwaysJoined && !(joined && joins);
	// Whether there are pictures is not known before the pages are read.
	const isZip = isMany || (pictures && cutouts === 'beside');
	let without: ImageDocument[] = [];
	const bytes = async (): Promise<Blob> => {
		const unread = reading.unread(given, picked);
		if (!(await readPages(unread, picked))) throw new NoFile();
		toast(t('export.begun'), { description: amountOf('export.begun.about', unread.length) });
		await whenRead(now);
		// Those that the reading never came to: the person did not want the model started, for one.
		const isLeftOut = reading.unread(unread, picked).some((page) => resultOf(page) === 'unread');
		const isGone = library.volume(volume.id) !== volume;
		if (reading.stopped || engine.phase === 'failed' || isLeftOut || isGone)
			throw new NoFile(t('export.brokenOff'));
		const pages = withText(now()).filter((page) => hasContentFor(page, format));
		if (pages.length === 0) throw new NoFile(t('export.empty'));
		const { file, missing } = await atWork.writing(() => made(pages, wanted, { zip: isZip }));
		without = missing;
		return new Blob([file.bytes]);
	};
	try {
		await saveFile({
			name: `${name}${isZip ? '.zip' : extension}`,
			type: isZip ? 'application/zip' : type,
			bytes,
		});
		if (without.length > 0) toast.warning(withoutPicture(without, format));
	} catch (error) {
		if (!(error instanceof NoFile)) {
			noteFailure(format, given.length, error);
			toast.error(t('export.notSaved'), { description: String(error) });
		} else if (error.message) toast(error.message);
	}
}
