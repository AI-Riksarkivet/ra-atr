/** Opening pages and going to them, from wherever a person does it. */
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { toast } from '@ui-kit/core/toast';
import { pagePath, volumePath } from '#lib/addresses.ts';
import { amountOf, listOf, partOf } from '#lib/amounts.ts';
import { askForFiles } from '#lib/computer.ts';
import type { AnyFile } from '#lib/disk-file.ts';
import { getLocale, t } from '#lib/i18n.svelte.ts';
import { inLanes } from '#lib/lanes.ts';
import { library, titleOf, type OpenedFile, type Volume } from '#lib/library/library.svelte.ts';
import { VolumeFileError, VOLUME_FILE } from '#lib/library/volume-file.ts';
import { unpackZips, ZIP_FILE } from '#lib/library/zip-files.ts';
import { note } from '#lib/log/note.ts';
import { opened } from '#lib/opened.ts';
import { canBeShown, lookInto, PagesError } from '#lib/paged-files/index.ts';
import { openVolume } from '#lib/shell/volume-files.svelte.ts';
import { whileOpening } from '#lib/shell/while-opening.ts';
import {
	ImportError,
	importFiles,
	importWith,
	type NewVolume,
} from '#lib/transcriptions/import.ts';
import { takeOwnTexts } from '#lib/transcriptions/own-text.ts';
import { TEXT_FILES, textsIn } from '#lib/transcriptions/take.ts';
import {
	acceptsFile,
	isEmptyFolder,
	WithheldError,
	type SortedOut,
} from '#lib/ui/drop-zone/index.ts';
import { tellOfLinks } from './links.ts';
import { newScans, SCANS } from '#lib/workspace/new-scans.svelte.ts';
import { describeOpen } from './list-for-open.ts';
import { LIST_FILES, whatPicturesAre } from './picture-lists.ts';
import { staysHere } from './still-here.ts';

/** Pictures that a browser can show, and files that hold pages. */
const PICTURES =
	`${SCANS},` + 'image/jpeg,image/png,image/webp,image/avif,image/tiff,application/pdf';

/** What can be opened without being unpacked: those, volumes that were saved as files, transcriptions, and lists. */
const SINGLE = `${PICTURES},${VOLUME_FILE},${TEXT_FILES},${LIST_FILES}`;
/** What can be opened: that, and ZIP files with it. */
export const OPENED = `${SINGLE},${ZIP_FILE}`;

const leftWords = (lists: readonly AnyFile[]): string =>
	amountOf('list.left', lists.length, { name: lists[0].name });

/** To the page with that number, or the only one there is; else to all of them. */
const goTo = (volume: Volume, page?: number): Promise<void> => {
	const asked = library.page(`${volume.id}/${page}`);
	const shown = asked ?? (library.isOnePage(volume) ? volume.pages[0] : undefined);
	return goto(resolve(shown ? pagePath(shown) : volumePath(volume.id)));
};

/**
 * Lead to volumes that were just opened. A person who has gone on with something else meanwhile stays with that
 * (`isHere`), and is told that they are open.
 */
export async function leadTo(
	volumes: readonly Volume[],
	isHere: boolean,
	page?: number,
): Promise<void> {
	const go = (): Promise<void> =>
		volumes.length === 1 ? goTo(volumes[0], page) : goto(resolve('/volumes'));
	if (isHere) return go();
	const names = listOf(volumes.map(titleOf));
	toast(amountOf('add.opened', volumes.length, { names }), {
		duration: 10_000,
		action: { label: t('show'), onClick: () => void go() },
	});
}

/**
 * Open the files, each volume that was saved as the one that it was. Transcriptions go to their pages, of those that are
 * opened with them or else of those that are here, and what a list says goes to the pictures that it is opened with. A ZIP is
 * the folder that it holds. An empty folder of the desktop app is one that scans will come into. Leads to what was opened, and rejects where nothing could be.
 */
export async function openFiles(given: SortedOut): Promise<void> {
	const isHere = staysHere();
	if (isEmptyFolder(given)) {
		const volume = library.addFiles([], given.folder);
		newScans.remember(volume, given.place!, []);
		return leadTo([volume], isHere());
	}
	const {
		files: all,
		paths,
		refused,
		links,
		parts,
		failures: left,
	} = await unpackZips(given, SINGLE);
	const isList = (file: AnyFile) => acceptsFile(file, LIST_FILES);
	const [lists, files] = [all.filter(isList), all.filter((file) => !isList(file))];
	if (files.length === 0 && left.length > 0) throw left[0];
	if (files.length === 0) {
		const strangers = opened.volume ? await describeOpen(opened.volume, lists) : lists;
		if (strangers.length === 0) return;
		const say = opened.volume ? leftWords(strangers) : t('list.alone', { name: lists[0].name });
		throw new ImportError(say);
	}
	const [first] = refused;
	if (first) toast.warning(amountOf('add.skipped', refused.length, { name: first.name }));
	const { abouts, others: strange } = await whatPicturesAre(lists, files, paths);
	const unused = strange.length > 0 ? leftWords(strange) : undefined;
	tellOfLinks(links);
	const isSaved = ({ name }: AnyFile) => name.toLowerCase().endsWith(VOLUME_FILE);
	const isText = (file: AnyFile) => acceptsFile(file, TEXT_FILES);
	const texts = { files: files.filter(isText), paths };
	if (texts.files.length === files.length) {
		tellOf(left);
		const { volume, page } = await importFiles(texts);
		const strangers = lists.length > 0 ? await describeOpen(volume, lists) : [];
		if (strangers.length > 0) toast.warning(leftWords(strangers));
		if (volume.id !== opened.volumeId && isHere()) await goTo(volume, page?.pageNumber);
		return;
	}
	const began = performance.now();
	const failures: unknown[] = [];
	const fail = (error: unknown) => {
		failures.push(error);
		const { why = 'failed' } = error as Partial<PagesError | VolumeFileError>;
		note('warning', 'files.open', 'A file could not be opened', { facts: { outcome: why }, error });
	};
	for (const why of left) fail(why);
	// Before the pictures are: a scan that has its text is left as it is, and not cut into pages by itself.
	const found = await textsIn(texts);
	const made: NewVolume[] = [];
	for (const file of files.filter(isSaved)) {
		try {
			const volume = await openVolume(file);
			if (volume) made.push({ volume });
		} catch (why) {
			fail(why);
		}
	}
	const others = files.filter((file) => !isSaved(file) && !isText(file));
	const inFiles = await lookIntoAll(others, fail);
	const known = ((await isAnyShown(inFiles)) ? inFiles : []).map((each) => {
		const about = abouts.get(each.file);
		return about ? { ...each, about } : each;
	});
	if (known.length === 0) for (const { file } of inFiles) fail(new PagesError('noPicture', file));
	for (const { files, folder } of parts) {
		const own = new Set(files);
		const here = known.filter(({ file }) => own.has(file));
		for (const its of folder ? [here] : volumesOf(here))
			if (its.length > 0) {
				const volume = library.addFiles(its, folder);
				made.push({ volume, files: its, paths });
				// What comes into it later can be read as it comes.
				if (given.place && folder === given.folder)
					newScans.remember(volume, given.place, its, paths);
			}
	}
	const volumes = made.map(({ volume }) => volume);
	if (volumes.length > 0)
		note('info', 'files.open', 'Files were opened', {
			facts: {
				outcome: 'opened',
				files: files.length + left.length - failures.length,
				pages: volumes.reduce((sum, { pages }) => sum + pages.length, 0),
			},
			took: performance.now() - began,
		});
	if (volumes.length === 0 && failures.length > 0) throw failures[0];
	tellOf(failures);
	tellOfLists(
		lists.filter((file) => !strange.includes(file)),
		known,
		unused,
	);
	if (texts.files.length > 0 && volumes.length > 0) await importWith(found, made);
	void tellOfOwnTexts(volumes);
	if (volumes.length > 0) await leadTo(volumes, isHere());
}

/** Have a person choose the files that a volume is missing once more, and put them back in their places. */
export async function chooseMissing(volume: Volume): Promise<void> {
	const chosen = await askForFiles(`${PICTURES},${ZIP_FILE}`, t('add.filter'));
	if (!chosen) return;
	const { files: all, failures: left } = await unpackZips({ ...chosen, refused: [] }, PICTURES);
	const failures: unknown[] = [...left];
	const files = await lookIntoAll(all, (why) => failures.push(why));
	tellOf(failures);
	if (library.bringBack(volume, files) === 0) toast.warning(t('kept.left.none'));
}

/** The files with what is in each, but for those that `onfailed` is told of. */
function lookIntoAll(files: AnyFile[], onfailed: (why: unknown) => void): Promise<OpenedFile[]> {
	const [first] = files;
	const total = files.length;
	return whileOpening(total === 1 ? first.name : amountOf('add.files', total), async (say) => {
		const opened: (OpenedFile | null)[] = [];
		let n = 0;
		await inLanes(files, async (file, i) => {
			try {
				opened[i] = { file, ...(await lookInto(file)) };
			} catch (why) {
				opened[i] = null;
				onfailed(why);
			}
			if (total > 1) say(t('n.of', { n: ++n, total }));
		});
		return opened.filter((each) => each !== null);
	});
}

/**
 * Whether any of them can be shown. A damaged picture among others is a page that says so, and keeps its number; with
 * nothing else there is nothing to open. Of several, one whose size could be read will do.
 */
async function isAnyShown(files: readonly OpenedFile[]): Promise<boolean> {
	if (files.length > 1 && files.some(({ size }) => size)) return true;
	for (const { file } of files) if (await canBeShown(file)) return true;
	return false;
}

/** So many files are told of one by one. */
const TOLD = 3;

/** Say which files could not be opened, beside those that were. */
function tellOf(failures: readonly unknown[]): void {
	if (failures.length <= TOLD) {
		for (const why of failures) toast.warning(whyFailed(why));
		return;
	}
	const names = failures.flatMap((why) => (why as Partial<PagesError>).file ?? []);
	const n = failures.length.toLocaleString(getLocale());
	toast.warning(t('add.several', { n, names: listOf(names) }));
}

/**
 * Say of how many pages the lists say what they are: a person sees by that whether they were understood. In the same
 * notice, as one lies on top of the other, which files are no such lists (`unused`).
 */
function tellOfLists(
	lists: readonly AnyFile[],
	files: readonly OpenedFile[],
	unused: string | undefined,
): void {
	const pagesOf = (of: readonly OpenedFile[]) => of.reduce((sum, { pages }) => sum + pages, 0);
	const described = pagesOf(files.filter(({ about }) => about));
	if (described === 0) return void (unused && toast.warning(unused));
	const names = listOf(lists.map(({ name }) => name));
	const taken = t('list.taken', { names, pages: partOf('pages', described, pagesOf(files)) });
	if (unused) toast.warning(taken, { description: unused, duration: 10_000 });
	else toast.success(taken);
}

/** Take the texts that PDFs among them hold, while the person looks round already, and say where there are any. */
async function tellOfOwnTexts(volumes: readonly Volume[]): Promise<void> {
	let count = 0;
	for (const volume of volumes) count += await takeOwnTexts(volume);
	const total = volumes.reduce((sum, { pages }) => sum + pages.length, 0);
	if (count > 0) toast.success(t('add.ownText', { pages: partOf('pages', count, total) }));
}

/** Files that were opened together: one of several pages is a volume of its own, the others are one. */
const volumesOf = (opened: readonly OpenedFile[]): OpenedFile[][] => [
	opened.filter(({ pages }) => pages === 1),
	...opened.filter(({ pages }) => pages > 1).map((file) => [file]),
];

/** Why nothing was opened; null where there was nothing to open, as in a text that is dropped. */
export function whyRefused({ refused: [first], folder }: SortedOut): string | null {
	if (first) return t('add.refused', { name: first.name });
	return folder ? t('add.empty', { folder }) : null;
}

export function whyFailed(why: unknown): string {
	if (why instanceof WithheldError) return t('add.withheld');
	if (why instanceof ImportError) return why.message;
	if (why instanceof VolumeFileError || why instanceof PagesError)
		return t(`add.${why.why}`, { name: why.file });
	return t('add.failed', { why: String(why) });
}

/** To the app's own examples, which the person had removed. */
export async function goToExamples(): Promise<void> {
	const isHere = staysHere();
	await leadTo([await library.addExamples()], isHere());
}
