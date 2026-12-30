/** What was read, as a file of the person's: at once, or when the pages that are still unread have been read, too. */
import {
	EXPORT_FORMATS,
	exportPages,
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
import { note } from '#lib/log/note.ts';
import { atWork } from '#lib/shell/at-work.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { withoutPicture } from './export-in-words.ts';
import { pdfPicture, pdfWords } from './pdf-pages.ts';
import { readPages } from './read.ts';

export interface Wanted {
	volume: Volume;
	format: FormatId;
	/** All pages in one file, where the format can hold them. */
	joined: boolean;
}

/** Those that there is a text of: a page that is read again goes into the file with its former one. */
export function withText(some: readonly ImageDocument[]): ImageDocument[] {
	return some.flatMap((each) => {
		const finished = library.finished(each);
		return finished && finished.groups.length > 0 ? finished : [];
	});
}

/** The file, and the pages of it that a PDF has no picture of. */
async function made(
	pages: readonly ImageDocument[],
	{ volume, format, joined }: Wanted,
	more: { onPage?: (n: number) => void; zip?: boolean } = {},
): Promise<{ file: ExportedFile; missing: ImageDocument[] }> {
	const missing: ImageDocument[] = [];
	const began = performance.now();
	const file = await exportPages(
		pages.map((each) => plain(each)),
		{
			format,
			name: nameOfFile(volume),
			joined,
			image: async (each) => {
				const page = each as ImageDocument;
				const picture = await pdfPicture(page.id);
				if (!picture) missing.push(page);
				return picture;
			},
			placed: (each) => pdfWords(each as ImageDocument),
			...more,
		},
	);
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

/** Save them now. The pages that a PDF has no picture of; null when the person gave it up. */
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
function whenRead(pages: readonly ImageDocument[]): Promise<void> {
	const { promise, resolve } = Promise.withResolvers<void>();
	const end = $effect.root(() => {
		$effect(() => {
			if (!pages.some((page) => reading.isAsked(page))) resolve();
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
	const { volume, format, joined } = wanted;
	const { extension, type, joins, alwaysJoined } = EXPORT_FORMATS.find(({ id }) => id === format)!;
	const [only] = given.length === 1 ? given : [];
	const isZip = !only && !alwaysJoined && !(joined && joins);
	let without: ImageDocument[] = [];
	const bytes = async (): Promise<Blob> => {
		const unread = reading.unread(given, picked);
		if (!(await readPages(unread, picked))) throw new NoFile();
		toast(t('export.begun'), { description: amountOf('export.begun.about', unread.length) });
		await whenRead(given);
		if (reading.stopped || engine.phase === 'failed' || library.volume(volume.id) !== volume)
			throw new NoFile(t('export.brokenOff'));
		const pages = withText(given).filter((page) => hasContentFor(page, format));
		if (pages.length === 0) throw new NoFile(t('export.empty'));
		const { file, missing } = await atWork.writing(() => made(pages, wanted, { zip: isZip }));
		without = missing;
		return new Blob([file.bytes]);
	};
	try {
		const name = `${fileName(only ? pageName(only) : nameOfFile(volume))}${isZip ? '.zip' : extension}`;
		await saveFile({ name, type: isZip ? 'application/zip' : type, bytes });
		if (without.length > 0) toast.warning(withoutPicture(without));
	} catch (error) {
		if (!(error instanceof NoFile)) {
			noteFailure(format, given.length, error);
			toast.error(t('export.notSaved'), { description: String(error) });
		} else if (error.message) toast(error.message);
	}
}
