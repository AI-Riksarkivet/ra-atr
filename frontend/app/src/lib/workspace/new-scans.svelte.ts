/**
 * Reads the scans of a folder as they come into it, as from a scanner, and puts the text of each beside it. In the
 * desktop app only, with a folder that was opened in this visit: a browser gives a page no folder to look into again.
 * The folder is looked into every few seconds, since a drive in the network does not tell what is new on it.
 */
import { SvelteMap } from 'svelte/reactivity';
import {
	EXPORT_FORMATS,
	exportPages,
	hasContentFor,
	plainName,
	type FormatId,
} from '@ra-atr/document';
import { toast } from '@ui-kit/core/toast';
import { lookAgain, putBeside } from '#lib/computer.ts';
import type { AnyFile } from '#lib/disk-file.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { t } from '#lib/i18n.svelte.ts';
import { library, type OpenedFile, type Volume } from '#lib/library/library.svelte.ts';
import { plain } from '#lib/library/plain.ts';
import { note } from '#lib/log/note.ts';
import { lookInto } from '#lib/paged-files/index.ts';
import type { ImageDocument } from '#lib/types.ts';
import { acceptsFile } from '#lib/ui/drop-zone/files.ts';
import { readPages } from './read.ts';
import { withText } from './save-pages.svelte.ts';

/** What a scan can be, as it is opened. */
export const SCANS = '.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp,.tif,.tiff,.pdf';
/** The texts that the app finds again when the folder is opened once more. */
export const BESIDE = ['txt', 'page', 'alto'] as const satisfies readonly FormatId[];
export type Beside = (typeof BESIDE)[number];

/** Between two looks, in milliseconds, and so many times as long as a look takes: a slow drive has others to serve. */
const EVERY = 5000;
const REST = 10;
/** A file that cannot be opened may not be whole yet, however long it has had the same size. */
const TRIES = 5;

/** A file of the folder, and the scans that are in it. */
interface Source {
	path: string;
	first: number;
	pages: number;
}

interface Folder {
	place: string;
	/** The files that are in the volume, or that are not to be. */
	known: Set<string>;
	sources: Source[];
}

/** One whose new scans are read. */
interface Watch {
	/** How the text of each is put beside it. */
	beside: Beside | null;
	/** So many have come since. */
	came: number;
	/** The folder cannot be looked into just now. */
	isAway: boolean;
}

class NewScans {
	#folders = new Map<string, Folder>();
	#on = new SvelteMap<string, Watch>();

	/** The volume was made of the folder there, and of these files in it. */
	remember(
		{ id }: Volume,
		place: string,
		files: readonly OpenedFile[],
		paths: ReadonlyMap<AnyFile, string> = new Map(),
	): void {
		const folder: Folder = { place, known: new Set(paths.values()), sources: [] };
		addSources(folder, files, paths, 1);
		this.#folders.set(id, folder);
		library.growing.add(id);
	}

	/** Whether the app knows where its folder is. */
	canRead({ id }: Volume): boolean {
		return this.#folders.has(id);
	}

	/** How it goes, where the volume's new scans are read. */
	of({ id }: Volume): Watch | undefined {
		return this.#on.get(id);
	}

	/** Read what is unread in the volume, and what comes into its folder from now on. */
	async start(volume: Volume, beside: Beside | null): Promise<void> {
		const folder = this.#folders.get(volume.id);
		if (!folder || this.#on.has(volume.id)) return;
		const unread = reading.unread(volume.pages);
		// Where a model has to be downloaded first, the person is asked now, while they are here.
		if (!(await readPages(unread)) || this.#on.has(volume.id)) return;
		const watch = $state<Watch>({ beside, came: 0, isAway: false });
		this.#on.set(volume.id, watch);
		const numbers = new Set(unread.map(({ pageNumber }) => pageNumber));
		const due = folder.sources.filter((source) => numbersOf(source).some((n) => numbers.has(n)));
		void this.#watch(volume, folder, watch, due);
	}

	/** What has come is read all the same, and its text is put beside it. */
	stop({ id }: Volume): void {
		this.#on.delete(id);
	}

	/** `due`: the files whose texts are to be put beside them, once they are read. */
	async #watch(volume: Volume, folder: Folder, watch: Watch, due: Source[]): Promise<void> {
		const isOpen = () => library.volume(volume.id) === volume;
		const isOn = () => this.#on.get(volume.id) === watch && isOpen();
		/** Those that were not there before, by their places, with the size that each had then. */
		let sizes = new Map<string, number>();
		const tries = new Map<string, number>();
		while (isOn() || (isOpen() && due.length > 0)) {
			const began = performance.now();
			if (isOn())
				try {
					const { files, paths = new Map<AnyFile, string>() } = await lookAgain(
						folder.place,
						SCANS,
					);
					watch.isAway = false;
					const fresh = files.filter(
						(file) => acceptsFile(file, SCANS) && !folder.known.has(paths.get(file)!),
					);
					// One that is still being written grows from one look to the next.
					const whole = fresh.filter(
						(file) => file.size > 0 && sizes.get(paths.get(file)!) === file.size,
					);
					sizes = new Map(fresh.map((file) => [paths.get(file)!, file.size]));
					if (isOn()) due.push(...(await this.#take(volume, folder, watch, whole, paths, tries)));
				} catch (error) {
					// Once, and not at each look.
					if (!watch.isAway)
						note('warning', 'files.open', 'A folder could not be looked into', { error });
					watch.isAway = true;
				}
			due = watch.beside ? await putReadOnes(volume, due, watch.beside) : [];
			const rest = Math.max(EVERY, REST * (performance.now() - began));
			await new Promise((done) => setTimeout(done, rest));
		}
		if (this.#on.get(volume.id) === watch) this.#on.delete(volume.id);
	}

	/** Those that can be opened, as pages of the volume that are read. */
	async #take(
		volume: Volume,
		folder: Folder,
		watch: Watch,
		files: readonly AnyFile[],
		paths: ReadonlyMap<AnyFile, string>,
		tries: Map<string, number>,
	): Promise<Source[]> {
		const opened: OpenedFile[] = [];
		for (const file of files) {
			const path = paths.get(file)!;
			try {
				opened.push({ file, ...(await lookInto(file)) });
			} catch (error) {
				const n = (tries.get(path) ?? 0) + 1;
				tries.set(path, n);
				if (n < TRIES) continue;
				note('warning', 'files.open', 'A file could not be opened', { error });
				toast.warning(t('newScans.broken', { name: file.name }));
			}
			folder.known.add(path);
		}
		// Closed while they were looked into.
		if (opened.length === 0 || library.volume(volume.id) !== volume) return [];
		const pages = library.addMoreFiles(volume, opened);
		watch.came += pages.length;
		reading.readPages(pages);
		return addSources(folder, opened, paths, pages[0].pageNumber);
	}
}

/**
 * Put the texts of those files beside them of which nothing is waited for any more, and give the others. Of one that was
 * not read, or has nothing on it, there is no text.
 */
async function putReadOnes(
	volume: Volume,
	due: readonly Source[],
	format: Beside,
): Promise<Source[]> {
	const byNumber = Map.groupBy(volume.pages, ({ pageNumber }) => pageNumber);
	const left: Source[] = [];
	for (const source of due) {
		const pages = numbersOf(source).flatMap((n) => byNumber.get(n) ?? []);
		if (pages.some((page) => reading.isAsked(page))) left.push(source);
		else await putBesideScan(source, pages, format);
	}
	return left;
}

async function putBesideScan(
	{ path }: Source,
	pages: readonly ImageDocument[],
	format: Beside,
): Promise<void> {
	const read = withText(pages).filter((page) => hasContentFor(page, format));
	if (read.length === 0) return;
	try {
		for (const { name, text } of await textsOf(read, path, format))
			if (!(await putBeside(path, name, text))) toast.warning(t('newScans.isThere', { name }));
	} catch (error) {
		note('error', 'volume.export', 'A text could not be put beside its scan', {
			facts: { format, pages: read.length, outcome: 'failed' },
			error,
		});
		toast.error(t('newScans.notPut', { name: nameAt(path) }), { description: String(error) });
	}
}

const nameAt = (path: string): string => path.split(/[/\\]/).at(-1)!;

const numbersOf = ({ first, pages }: Source): number[] =>
	Array.from({ length: pages }, (_, i) => first + i);

function addSources(
	folder: Folder,
	files: readonly OpenedFile[],
	paths: ReadonlyMap<AnyFile, string>,
	from: number,
): Source[] {
	let first = from;
	const added = files.flatMap(({ file, pages }) => {
		const path = paths.get(file);
		const source = path === undefined ? [] : [{ path, first, pages }];
		first += pages;
		return source;
	});
	folder.sources.push(...added);
	return added;
}

/** One file for all of a scan's pages where the format can hold them, or else one for each. */
async function textsOf(
	pages: readonly ImageDocument[],
	path: string,
	format: Beside,
): Promise<{ name: string; text: string }[]> {
	const { extension, joins } = EXPORT_FORMATS.find(({ id }) => id === format)!;
	const scan = plainName(nameAt(path));
	const decoder = new TextDecoder();
	const files = joins ? [pages] : pages.map((page) => [page]);
	return Promise.all(
		files.map(async (some) => {
			const given = some.map((page) => plain(page));
			const { name, bytes } = await exportPages(given, { format, name: scan, joined: true });
			// As its scan is called, so that the two are found together.
			return { name: joins ? `${scan}${extension}` : name, text: decoder.decode(bytes) };
		}),
	);
}

export const newScans = new NewScans();
