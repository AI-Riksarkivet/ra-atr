/**
 * The volumes that are open and their pages: pictures from this computer, volumes of the archive's, or the app's own
 * examples; the pictures of the last two are fetched page by page. What was read on them is kept in the browser
 * (shelf.ts) and is there at the next visit.
 *
 * Every picture is a scan. It is one page, or two where it was cut at the fold of an opening; a page can also be a part
 * of its scan that was cropped, or turned. The first page of a scan stands for it and has its id.
 *
 * A page is one object for as long as its volume is open, and it is reactive in every part: whoever reads or edits it
 * changes it in place and says so with `changed`, which is what keeps it.
 *
 * The app may be open in more than one window. Each has the volumes in its own memory: what one has kept, the others take
 * from the shelf at once.
 */
import { untrack } from 'svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import {
	isSamePart,
	partSize,
	plainName,
	readTranscription,
	wholeOf,
	type About,
	type Part,
	type Size,
	type Transcription,
} from '@ra-atr/document';
import {
	ArchiveError,
	fetchPageImage,
	fetchPageText,
	fetchPicture,
	givesPictures,
	LibraryError,
	pageImageUrl,
	pageThumbUrl,
	pictureAddress,
	smallAddress,
	type ArchiveVolume,
	type LibraryVolume,
} from '@ra-atr/reading';
import type { CatalogResult } from '#lib/api.ts';
import { asBlob, DamagedError, isReadable, type AnyBlob, type AnyFile } from '#lib/disk-file.ts';
import { t } from '#lib/i18n.svelte.ts';
import { keep, recall } from '#lib/kept.ts';
import { note } from '#lib/log/note.ts';
import {
	letGo,
	ownTextIn,
	PagesError,
	pictureOf,
	sizeIn,
	smallOf,
	type Contents,
} from '#lib/paged-files/index.ts';
import { moveText, type Reading } from '#lib/scans/move-text.ts';
import { byScan, documentOf } from '#lib/scans/pages.ts';
import type { ImageDocument, TextVersion } from '#lib/types.ts';
import { contentOf, freezeLists, putBack, type Content } from './content.ts';
import {
	EXAMPLES,
	EXAMPLES_ID,
	exampleThumbUrl,
	exampleTitle,
	exampleUrl,
	fetchExample,
	fetchReading,
} from './examples.ts';
import { libraryId } from './library-id.ts';
import { otherWindows, type News } from './other-windows.ts';
import { partOf, sizeOf, THUMB_HEIGHT, withinOutline } from './pictures.ts';
import { plain } from './plain.ts';
import {
	Shelf,
	type KeptMeaning,
	type KeptPage,
	type KeptScan,
	type KeptSuggestions,
	type KeptVolume,
	type Origin,
} from './shelf.ts';
import { isOn, versionOf } from './versions.ts';
import type { SavedScan, SavedText, SavedVolume } from './volume-file.ts';
import { volumeName } from './volume-name.ts';

export interface Volume extends Omit<KeptVolume, 'pages'> {
	/** Those of an opening that was cut follow each other, the left one first. */
	pages: ImageDocument[];
}

/** A file that a person opens, and what it holds: one page, but for some PDFs and TIFFs. */
export interface OpenedFile extends Contents {
	file: AnyFile;
	/** What a list that was opened with it says that it is. */
	about?: About | undefined;
}

/** What a volume is called. */
export const titleOf = ({ kind, title }: Volume): string =>
	title || (kind === 'examples' ? t('examples.title') : '');

/** What a file with something of the volume is called: many of an archive's volumes have the same title. */
export const nameOfFile = (volume: Volume): string =>
	[titleOf(volume), volume.reference].filter(Boolean).join(' ');

/** Whether its scans are the pages of one file, as of a PDF. */
export const isOneFile = ({ documents, pages }: Volume): boolean =>
	documents?.length === 1 && documents[0].pages === pages.at(-1)?.pageNumber;

/**
 * What a scan is called besides its number: its title, or else its file. An archive's scans have nothing else, nor have
 * the pages of a PDF.
 */
export function scanName(
	{ name, source, pageNumber, about }: ImageDocument,
	volume: Volume,
): string | undefined {
	if (volume.kind === 'examples') return exampleTitle(pageNumber);
	if (volume.origin) return pictureIn(volume.origin, pageNumber)?.label;
	return source || isOneFile(volume) ? undefined : (about?.title ?? name);
}

/** The pages that a scan is made into, with what is on them. */
export type ScanState = readonly { page: ImageDocument; content: Content }[];

/** The fetched pictures that are held at one time; an archive's page is some megabytes. */
const HELD = 10;
/** So many others tell whether an archive is away that has not answered about a page. */
const OTHERS = 3;
/** How long to wait for a small picture, in milliseconds: scans are looked at one after another. */
const PATIENCE = 30_000;
/** Changes are kept this often while a page is being written. */
const KEEP_EVERY = 1000;
/** So many scans at a time: the window stands still meanwhile, and a volume that was opened from a file has hundreds. */
const AT_A_TIME = 8;
/** What the browser did not take is tried again after this long: somebody may have made room for it. */
const AGAIN_AFTER = 10_000;
/** Noted once the app's examples are there: whoever removes them is not given them again. */
const EXAMPLES_GIVEN = 'ra-atr-examples';

type Scan = Pick<ImageDocument, 'volumeId' | 'pageNumber'>;

/** The file that a scan is in, and which of its pages it is. */
interface InFile {
	file?: AnyBlob | undefined;
	page: number;
}

const NONE: InFile = { page: 1 };

const scanId = (volumeId: string, number: number): string => `${volumeId}/${number}`;
/** Held by the window that copies the files of a volume, for as long as it does. */
const copyingOf = (volumeId: string): string => `ra-atr-copies ${volumeId}`;
/** Of the right page of an opening; the left one has the scan's own. */
const rightId = (volumeId: string, number: number): string => `${scanId(volumeId, number)}-right`;

/** What an opened file is, by its first scan, among the things to be kept. */
const fileAt = (id: string): string => `${id} file`;
const isFile = (what: string): boolean => what.endsWith(' file');

const versionId = (at: number): string => `v-${at.toString(36)}`;

const blankPage = (volumeId: string, pageNumber: number, name: string): ImageDocument => ({
	id: scanId(volumeId, pageNumber),
	volumeId,
	pageNumber,
	name,
	imageUrl: '',
	lines: [],
	lineCounter: 0,
	groups: [],
	groupCounter: 0,
});

/** A copy of a scan's picture, for an `<img>`. */
export interface LargerPicture {
	src: string;
	free: () => void;
}

/** What rows are kept of, each in a place of its own: those of pictures by who made them, this browser or a server. */
type MeaningOf = 'text' | 'pictures' | 'served pictures';
const meaningId = (page: string, of: MeaningOf): string => (of === 'text' ? page : `${page} ${of}`);

class Library {
	volumes = $state<Volume[]>([]);
	/** False until what earlier visits left has been taken from the shelf. */
	restored = $state(false);
	/** False where this browser keeps nothing: closing the tab loses what was read. */
	keeps = $state(true);
	/** The browser has not promised to leave it when space runs out. Safari clears it after a week without a visit, too. */
	mayBeCleared = $state(false);
	/** The app's own examples are on their way. */
	examplesComing = $state(false);
	/** Other windows have an older version of the app, and what is kept can be had only once they are closed. */
	waits = $state(false);
	/** Another window has a newer version of the app: nothing that is new in this one is kept any more. */
	outdated = $state(false);
	/** Something is new in it since: closing it loses that. */
	isAhead = $state(false);

	#pages = new SvelteMap<string, ImageDocument>();
	#shelf: Shelf | null = null;
	/** The volumes whose files are still being copied. */
	#taking = new SvelteSet<Volume>();
	/** The ids of those that are a folder into which more scans may come: that is offered in the gallery. */
	readonly growing = new SvelteSet<string>();
	/** The files of this visit, by their first scans, until they are on the shelf. They are where the person has them. */
	#files = new SvelteMap<string, AnyFile>();
	/** Those of them that could not be read when they were to be copied. */
	#lost = new SvelteSet<string>();
	/** The files that are not here, and that nobody can fetch but the person, by their first scans. */
	#missing = new SvelteSet<string>();
	/** The person's own scans that are no picture that can be shown, by their ids. One that is shown after all is none. */
	#unreadable = new SvelteSet<string>();
	/** The volumes whose files are on their way to the shelf, and when that is done. */
	#copying = new Map<Volume, Promise<void>>();
	/** Those whose scans are being asked for, for a file of their own: each until it has the last one. */
	#asked = new Set<Promise<void>>();
	/** The small pictures that are being made, by the first pages of their scans. */
	#making = new Map<ImageDocument, Promise<void>>();
	/** Done once those are made that a person waits for. */
	#awaited: Promise<void> = Promise.resolve();
	/** Those of several pages that were taken from the shelf: what is known of one goes by the object. */
	#documents = new Map<string, Blob>();
	/** Larger copies of these are made one after the other: each holds the window a little. */
	#enlarging: Promise<{ picture: Blob } | null> = Promise.resolve(null);
	/** The last fetched pictures of pages. */
	#fetched = new Map<string, Promise<Blob | null>>();
	/** Those that the archive has not answered about, when it was asked for their pictures last. */
	#unanswered = new WeakSet<ImageDocument>();
	/** Pages with a picture address, the last shown at the end. */
	#shown = new Set<string>();
	/** What stood on the pages that are being read, before that; nothing where one is read for the first time. */
	#former = new SvelteMap<string, Content>();
	/** Those of them that have it on the page meanwhile. */
	readonly #paused = new SvelteSet<string>();
	/** By their scans, what stands in the versions that the shelf has not got yet; null for one that it is to let go of. */
	#texts = new Map<string, Map<string, Content | null>>();
	/** So many versions of opened volumes have yet to be taken from their files. */
	#textsLeft = $state(0);
	#dirty = new Set<string>();
	#timer: ReturnType<typeof setTimeout> | undefined;
	/** What the browser did not take, by what it is of. */
	#unkept = new Map<string, (shelf: Shelf) => Promise<void>>();
	#again: ReturnType<typeof setTimeout> | undefined;
	/** The scans that another window has kept last, by their ids. */
	#theirs = new Set<string>();
	/** How often what is on a page has changed since it was opened. */
	readonly #changes = new WeakMap<ImageDocument, number>();
	/** Tells the other windows what this one has kept. */
	#tell: (news: News) => void = () => {};

	/** Called with a page after each change of what is on it (the server's copy of an archive volume). */
	onchange: ((page: ImageDocument) => void) | null = null;
	/** Called with a page that has the text of another window now, in place of its own. */
	ontaken: ((page: ImageDocument) => void) | null = null;
	/** Called with a volume when what `lostOf` says of it may be new. */
	onlost: ((volume: Volume) => void) | null = null;

	page(id: string): ImageDocument | undefined {
		return this.#pages.get(id);
	}

	volume(id: string): Volume | undefined {
		return this.volumes.find((volume) => volume.id === id);
	}

	/** It is shown as that page, and has no gallery. */
	isOnePage({ id, pages }: Volume): boolean {
		return pages.length === 1 && !this.growing.has(id);
	}

	volumeOf(page: ImageDocument): Volume | undefined {
		return this.volume(page.volumeId);
	}

	/** The volume's files are still being copied: some of its pages have no small picture yet. */
	isTakingIn(volume: Volume): boolean {
		return this.#taking.has(volume);
	}

	/** The volume's files that could not be read when they were to be copied. `copyAgain` tries them once more. */
	lostOf(volume: Volume): AnyFile[] {
		if (this.#lost.size === 0) return [];
		return volume.pages.flatMap(({ id }) => (this.#lost.has(id) && this.#files.get(id)) || []);
	}

	/**
	 * The volume's files that are not here, each by its first page: an earlier visit had not copied them yet when it ended,
	 * or the file of the volume was without them. Only a person can bring them back (`bringBack`): nobody else knows where
	 * they are.
	 */
	missingOf(volume: Volume): ImageDocument[] {
		if (this.#missing.size === 0) return [];
		return volume.pages.filter(({ id }) => this.#missing.has(id));
	}

	/** Whether the file that the scan is in is one of either. */
	isLost(scan: Scan): boolean {
		if (this.#lost.size + this.#missing.size === 0) return false;
		const id = this.#firstOfFile(scan);
		return this.#lost.has(id) || this.#missing.has(id);
	}

	/**
	 * Whether there is nothing of the scan to read: its file is gone, or is no picture that can be shown here. One that did
	 * not come over the network may come the next time.
	 */
	hasNoPicture(scan: Scan): boolean {
		return this.#unreadable.has(scanId(scan.volumeId, scan.pageNumber)) || this.isLost(scan);
	}

	/** Its picture was shown, or could not be, for this reason. */
	#noteShown({ volumeId, pageNumber }: Scan, error?: unknown): void {
		const id = scanId(volumeId, pageNumber);
		if (error === undefined) this.#unreadable.delete(id);
		// What an archive sends may have been broken off on the way.
		else if (error instanceof UnreadableError && this.volume(volumeId)?.kind === 'files')
			this.#unreadable.add(id);
	}

	/** What was opened in this visit is still being copied: the next one finds only what is. */
	get isCopying(): boolean {
		return this.keeps && (this.#files.size > this.#lost.size || this.#textsLeft > 0);
	}

	/** The pages of the scan that this one is a page of, the first of them first; none when its volume was closed. */
	pagesBeside({ volumeId, pageNumber: n }: ImageDocument): ImageDocument[] {
		return [scanId(volumeId, n), rightId(volumeId, n)].flatMap((id) => this.#pages.get(id) ?? []);
	}

	/** Take what earlier visits left from the shelf; the first visit finds the app's examples. Once, when it starts. */
	async restore(): Promise<void> {
		// What the others keep meanwhile is taken after that, one thing after the other.
		const { promise: isBack, resolve } = Promise.withResolvers<void>();
		let taken = isBack;
		this.#tell = otherWindows((news) => (taken = taken.then(() => this.#hear(news))));
		this.#shelf = await Shelf.open({
			onwait: () => (this.waits = true),
			onoutdated: () => void this.#giveWay(),
		});
		this.waits = false;
		this.keeps = this.#shelf !== null;
		this.#noteIfPromised(navigator.storage?.persisted?.());
		try {
			const kept = (await this.#shelf?.volumes()) ?? [];
			// The last opened one comes last here, too.
			for (const volume of kept.toSorted((a, b) => a.addedAt - b.addedAt))
				await this.#open(volume, true);
		} catch (error) {
			note('error', 'shelf.read', 'What this browser kept could not be read', { error });
		}
		void this.#finishSmall();
		const isFirstVisit = this.volumes.length === 0 && recall(EXAMPLES_GIVEN) === null;
		const examples = isFirstVisit ? this.addExamples() : null;
		this.restored = true;
		resolve();
		addEventListener('pagehide', () => void this.keepNow());
		// On a phone, a window that was put away is ended without another word.
		addEventListener('visibilitychange', () => void (document.hidden && this.keepNow()));
		await examples;
	}

	/** A newer version of the app waits for the shelf in another window. */
	async #giveWay(): Promise<void> {
		this.outdated = true;
		await this.keepNow();
		this.isAhead ||= this.isCopying;
		this.letGo();
	}

	/** Everything on the shelf is to go: nothing more is put there. */
	letGo(): void {
		this.#shelf?.close();
		this.#shelf = null;
		this.keeps = false;
	}

	/** Open a volume that is on the shelf. `isAtStart`: no other window has told of it just now. */
	async #open(kept: KeptVolume, isAtStart = false): Promise<void> {
		const [scans, thumbs] = await Promise.all([
			this.#shelf!.scans(kept.id),
			this.#shelf!.thumbs(kept.id),
		]);
		const left = isAtStart && kept.kind === 'examples' ? await this.#examplesLeft(kept, scans) : [];
		if (this.volume(kept.id)) return;
		const volume = this.#add(kept, pagesOf(kept, [...scans, ...left], thumbs));
		for (const { pageNumber } of left)
			for (const page of volume.pages) if (page.pageNumber === pageNumber) this.keep(page);
		void this.#lookForFiles(volume);
	}

	/** The examples whose text was not kept: whoever leaves the first visit at once has the volume and not its pages. */
	async #examplesLeft(kept: KeptVolume, scans: readonly KeptScan[]): Promise<KeptScan[]> {
		const has = new Set(scans.map(({ pageNumber }) => pageNumber));
		const left = kept.pages.filter(({ number }) => !has.has(number) && EXAMPLES[number - 1]);
		return this.#readExamples(left.map(({ number }) => number));
	}

	/** What was read on the examples with these numbers. One whose text cannot be had is left out, and opens unread. */
	async #readExamples(numbers: readonly number[]): Promise<KeptScan[]> {
		const read = await Promise.all(
			numbers.map(async (number) => {
				const reading = await fetchReading(EXAMPLES[number - 1]);
				return reading && { ...examplePage(EXAMPLES_ID, number), ...reading };
			}),
		);
		return read.filter((scan) => scan !== null);
	}

	/** Find out which files of a volume from the shelf are not there. */
	async #lookForFiles(volume: Volume): Promise<void> {
		if (volume.kind !== 'files') return;
		// Another window may be copying them now.
		await navigator.locks?.request(copyingOf(volume.id), () => {});
		const here = await this.#shelf?.files(volume.id).catch(() => null);
		// Closed meanwhile; there may be another one with its id by now.
		if (!here || this.volume(volume.id) !== volume) return;
		this.#findMissing(volume, new Set(here));
	}

	/** Those of its files are missing that are not `here`, by their first scans. */
	#findMissing(volume: Volume, here: { has: (first: number) => boolean }): void {
		for (const [{ id, pageNumber: n }] of byScan(volume.pages)) {
			const isFirst = (documentOf(volume, n)?.first ?? n) === n;
			if (isFirst && !here.has(n) && !this.#files.has(id)) this.#missing.add(id);
		}
		for (const page of volume.pages) if (this.isLost(page)) page.imageError = t('page.noFile');
	}

	/** Another window has kept or removed something: have it here as it is there. */
	async #hear(news: News): Promise<void> {
		try {
			if ('removed' in news) this.#close(news.removed);
			else if ('scans' in news)
				for (const { volumeId, number } of news.scans) await this.#take(volumeId, number);
			else {
				const kept = await this.#shelf?.volume(news.volume);
				const open = this.volume(news.volume);
				if (kept && open) {
					open.title = kept.title;
					if (open.kind !== 'files') this.#addScans(open, kept);
				} else if (kept) await this.#open(kept);
			}
		} catch (error) {
			note('error', 'shelf.read', 'What another window of the app kept could not be read', {
				error,
			});
		}
	}

	/** Have a scan as another window has kept it. */
	async #take(volumeId: string, number: number): Promise<void> {
		const id = scanId(volumeId, number);
		const first = this.#pages.get(id);
		if (!first || !this.#shelf) return;
		this.#theirs.add(id);
		const [kept, thumb] = await Promise.all([
			this.#shelf.scan(volumeId, number),
			first.thumbUrl ? undefined : this.#shelf.thumb(volumeId, number),
		]);
		// Closed since, or changed here: that is kept after it, and is the newer one.
		if (!kept || !this.#theirs.has(id)) return;
		const { right, ...left } = kept;
		// With what stands in them: what this window had still to keep is of no list any more.
		first.versions = left.versions;
		first.mayHoldText = left.mayHoldText;
		this.#texts.delete(id);
		const theirs: KeptPage[] = right ? [left, right] : [left];
		for (const { lines } of theirs) freezeLists(lines);
		const pages = this.pagesBeside(first);
		const isSame =
			theirs.length === pages.length &&
			theirs.every(({ part }, i) => isSamePart(part, pages[i].part));
		if (!isSame) {
			// The reading under way is of the pages as they are here.
			if (this.isRead(first)) return;
			const page = [first, pages[1] ?? rightOf(first)];
			this.#make(theirs.map((content, i) => ({ page: page[i], content: contentOf(content) })));
		}
		const thumbUrl = thumb ? URL.createObjectURL(thumb) : first.thumbUrl;
		// It was made of its file, which that window has copied.
		if (thumb) {
			this.#missing.delete(this.#firstOfFile(first));
			this.#noteShown(first);
		}
		for (const [i, page] of this.pagesBeside(first).entries()) {
			const content = contentOf(theirs[i]);
			content.imageSize ??= $state.snapshot(page.imageSize);
			// What is being read here comes after it, and has it as what was there before.
			if (this.#former.has(page.id)) {
				this.#former.set(page.id, content);
				if (this.showsFormer(page)) this.showFormer(page);
			} else Object.assign(page, theirs[i], content);
			page.thumbUrl = thumbUrl;
			if (thumb) page.imageError = undefined;
			this.#count(page);
			this.ontaken?.(page);
		}
	}

	/** Open files from this computer as one volume. A picture that cannot be shown becomes a page that says so. */
	addFiles(
		opened: readonly OpenedFile[],
		title = volumeName(opened.map(({ file }) => file.name)),
	): Volume {
		const id = this.#newId();
		const { files, documents, scans } = scansIn(opened, id);
		const about = { id, title, kind: 'files', addedAt: Date.now() } as const;
		const volume = this.#add({ ...about, ...(documents.length > 0 && { documents }) }, scans);
		this.#askToLast();
		// An empty folder is nothing to keep until a scan has come into it.
		if (scans.length > 0) void this.#takeIn(volume, files);
		return volume;
	}

	/** Add files to a volume of such, after those that it has. Their pages. */
	addMoreFiles(volume: Volume, opened: readonly OpenedFile[]): ImageDocument[] {
		const last = volume.pages.at(-1)?.pageNumber ?? 0;
		const { files, documents, scans } = scansIn(opened, volume.id, last + 1);
		if (documents.length > 0) volume.documents = [...(volume.documents ?? []), ...documents];
		for (const [number, file] of files) this.#files.set(scanId(volume.id, number), file);
		volume.pages = [...volume.pages, ...scans];
		// Through the state, whose objects are the reactive ones.
		const added = volume.pages.slice(-scans.length);
		for (const page of added) this.#pages.set(page.id, page);
		this.#taking.add(volume);
		const isKept = this.#keepVolume(volume);
		for (const page of added) this.keep(page);
		void this.#copy(volume, [...files.keys()], isKept).then(() => this.#makeSmall(volume));
		return added;
	}

	/** Several volumes may be opened in the same moment. */
	#newId(): string {
		for (let at = Date.now(); ; at++) {
			const id = `files-${at.toString(36)}`;
			if (!this.volume(id)) return id;
		}
	}

	/** Open a volume that was saved as a file. The one that it was saved from is closed for it, where that is open. */
	addSaved({ volume: saved, scans, pictures, texts }: SavedVolume): Volume {
		this.remove(saved.id);
		const about: KeptVolume = { ...saved, addedAt: Date.now() };
		const volume = this.#add(about, pagesOf(about, scans, new Map()));
		if (volume.kind === 'files') this.#findMissing(volume, pictures);
		this.#askToLast();
		void this.#takeIn(volume, pictures, texts);
		return volume;
	}

	/** The volume as it is kept. */
	keptVolume({ pages, ...about }: Volume): KeptVolume {
		return {
			...$state.snapshot(about),
			pages: byScan(pages).map(([{ pageNumber, part, imageSize }]) => ({
				number: pageNumber,
				size: $state.snapshot(part?.scan ?? imageSize),
			})),
		};
	}

	/**
	 * Its scans as they are kept, one by one, each with what stands in its versions, and with the file that was opened where
	 * that is the person's own.
	 */
	async *scansOf(volume: Volume): AsyncGenerator<SavedScan> {
		const { promise: isDone, resolve } = Promise.withResolvers<void>();
		this.#asked.add(isDone);
		try {
			// From the shelf a picture is given without being in memory.
			await this.#copying.get(volume);
			let isThere = false;
			for (const [first] of byScan(volume.pages)) {
				const isOwn = volume.kind === 'files';
				const { file, page } = isOwn ? await this.#fileOf(first).catch(() => NONE) : NONE;
				const picture = page === 1 && file ? await asBlob(file).catch(() => null) : null;
				// The other pages of a file come after its first one.
				if (page === 1) isThere = !!picture;
				const texts: SavedScan['texts'] = [];
				for (const version of $state.snapshot(first.versions) ?? []) {
					const text = await this.versionText(first, version);
					if (text) texts.push({ version, text });
				}
				if (this.#pages.get(first.id) !== first) throw new Error(t('volume.notHere'));
				yield {
					scan: this.#keptScan(first),
					picture,
					isMissing: isOwn && !isThere,
					texts,
				};
			}
		} finally {
			this.#asked.delete(isDone);
			resolve();
		}
	}

	/** Have the browser promise to clear nothing by itself. Once there is something to lose: Firefox asks the person. */
	#askToLast(): void {
		this.#noteIfPromised(navigator.storage?.persist?.());
	}

	/** A browser that refuses to answer has promised nothing. */
	#noteIfPromised(answer: Promise<boolean> | undefined): void {
		void answer?.catch(() => false).then((isPromised) => (this.mayBeCleared = !isPromised));
	}

	/** Open a volume of the archive with these pages, or add those of them that the open one has not. */
	addArchive(found: ArchiveVolume, info?: CatalogResult): Volume {
		const open = this.volume(found.id);
		if (open) {
			const added = found.pages.filter(({ number }) => !this.#pages.has(scanId(open.id, number)));
			this.#addTo(open, found);
			this.#mayHoldTexts(open, added);
			return open;
		}
		const { id, title, reference, date } = found;
		const volume = this.#add(
			{ id, title, reference, date, info, kind: 'archive', addedAt: Date.now() },
			found.pages.map(({ number, size }) => archivePage(id, number, size)),
		);
		this.#mayHoldTexts(volume, found.pages);
		this.#askToLast();
		void this.#keepVolume(volume);
		return volume;
	}

	/** Open the volume of another library with these pages, or add those of them that the open one has not. */
	addLibrary({ title, pages, ...about }: LibraryVolume): Volume {
		const id = libraryId(about.address);
		const pictures = pages.map(({ size: _, ...picture }) => picture);
		const origin: Origin = { ...about, pictures };
		const open = this.volume(id);
		if (open) return this.#addTo(open, { pages, origin });
		const volume = this.#add(
			{ id, title, kind: 'library', origin, addedAt: Date.now() },
			pages.map(({ number, size }, i) => libraryPage(id, number, size, pictures[i])),
		);
		this.#askToLast();
		void this.#keepVolume(volume);
		return volume;
	}

	/** Keep of which of these pages the archive has a text, which is fetched when it is wanted. */
	#mayHoldTexts({ id }: Volume, pages: ArchiveVolume['pages']): void {
		for (const { number, hasText } of pages) {
			const page = hasText && this.#pages.get(scanId(id, number));
			if (!page) continue;
			page.mayHoldText = true;
			this.keep(page);
		}
	}

	#addTo(volume: Volume, more: MoreScans): Volume {
		if (this.#addScans(volume, more)) void this.#keepVolume(volume);
		return volume;
	}

	/** Add the scans that the volume has not yet, each where its number belongs. Whether there were any. */
	#addScans(volume: Volume, { pages, origin }: MoreScans): boolean {
		const added = pages.filter(({ number }) => !this.#pages.has(scanId(volume.id, number)));
		if (added.length === 0) return false;
		if (volume.origin && origin) {
			const isNew = new Set(added.map(({ number }) => number));
			const pictures = origin.pictures.filter(({ number }) => isNew.has(number));
			volume.origin = { ...volume.origin, pictures: [...volume.origin.pictures, ...pictures] };
		}
		const made = pagesOf({ ...volume, pages: added }, [], new Map());
		// The two pages of an opening have the same number, and stay in their order.
		volume.pages = [...volume.pages, ...made].toSorted((a, b) => a.pageNumber - b.pageNumber);
		// Through the state, whose objects are the reactive ones.
		for (const page of volume.pages) this.#pages.set(page.id, page);
		return true;
	}

	/** Open the app's examples, which have been read already, or give them as they are open. */
	async addExamples(): Promise<Volume> {
		const id = EXAMPLES_ID;
		const open = this.volume(id);
		if (open) return open;
		this.examplesComing = true;
		const scans = await this.#readExamples(EXAMPLES.map((_, i) => i + 1));
		this.examplesComing = false;
		const meanwhile = this.volume(id);
		if (meanwhile) return meanwhile;
		const about: KeptVolume = {
			id,
			title: '',
			kind: 'examples',
			addedAt: Date.now(),
			pages: EXAMPLES.map(({ size }, i) => ({ number: i + 1, size })),
		};
		const volume = this.#add(about, pagesOf(about, scans, new Map()));
		void this.#takeIn(volume);
		await this.keepNow();
		// Only now: whoever leaves before that is given them again.
		keep(EXAMPLES_GIVEN, 'given');
		return volume;
	}

	rename(volume: Volume, title: string): void {
		volume.title = title;
		void this.#keepVolume(volume);
	}

	/** About how many bytes of this computer it takes. */
	async sizeOf({ id }: Volume): Promise<number> {
		return (await this.#shelf?.sizeOf(id).catch(() => 0)) ?? 0;
	}

	/** Close a volume and forget all that was read on it. */
	remove(volumeId: string): void {
		if (!this.volume(volumeId)) return;
		this.#close(volumeId);
		this.#tell({ removed: volumeId });
		void this.#put(volumeId, (shelf) => shelf.remove(volumeId));
	}

	#close(volumeId: string): void {
		const volume = this.volume(volumeId);
		if (!volume) return;
		for (const page of volume.pages) {
			if (page.imageUrl) URL.revokeObjectURL(page.imageUrl);
			if (page.thumbUrl?.startsWith('blob:')) URL.revokeObjectURL(page.thumbUrl);
			for (const files of [this.#files, this.#documents]) letGo(files.get(page.id));
			for (const at of [
				this.#pages,
				this.#files,
				this.#lost,
				this.#missing,
				this.#unreadable,
				this.#documents,
				this.#fetched,
				this.#shown,
				this.#dirty,
				this.#former,
				this.#texts,
				this.#theirs,
			])
				at.delete(page.id);
		}
		for (const what of this.#unkept.keys())
			if (what === volumeId || what.startsWith(`${volumeId}/`)) this.#unkept.delete(what);
		this.#noteIfKept();
		this.volumes = this.volumes.filter(({ id }) => id !== volumeId);
		this.onlost?.(volume);
	}

	/** What is read on the page changed. */
	changed(page: ImageDocument): void {
		if (this.outdated) this.isAhead = true;
		this.#count(page);
		this.keep(page);
		this.onchange?.(page);
	}

	#count(page: ImageDocument): void {
		this.#changes.set(page, this.changesOf(page) + 1);
	}

	/** Another number each time that something else stands on the page. */
	changesOf(page: ImageDocument): number {
		return this.#changes.get(page) ?? 0;
	}

	/**
	 * What an earlier visit has made of the page's text for the search by meaning, or of its pictures to tell which are
	 * alike; none where nothing is kept.
	 */
	async meaningOf(
		{ volumeId, pageNumber, id }: ImageDocument,
		of: MeaningOf = 'text',
	): Promise<KeptMeaning['passages']> {
		const kept = await this.#shelf
			?.meaning({ volumeId, pageNumber, id: meaningId(id, of) })
			.catch(() => undefined);
		return kept?.passages ?? [];
	}

	/** It can be made again: where the browser does not take it, nothing is lost, and nothing is said. */
	keepMeaning(
		page: ImageDocument,
		passages: KeptMeaning['passages'],
		of: MeaningOf = 'text',
	): void {
		const { id, volumeId, pageNumber } = page;
		if (this.page(id) !== page) return;
		const all = { volumeId, pageNumber, id: meaningId(id, of), passages };
		void this.#shelf?.keepMeaning(all).catch(() => undefined);
	}

	/** What earlier visits have left of the suggestions in the volume; none where nothing is kept. */
	async suggestionsIn({ id }: Volume): Promise<KeptSuggestions[]> {
		return (await this.#shelf?.suggestions(id).catch(() => undefined)) ?? [];
	}

	/** They can be looked for again, as `keepMeaning` has it. `areNew`: else they are what is left of those kept before. */
	keepSuggestions(
		page: ImageDocument,
		kept: Omit<KeptSuggestions, keyof Scan | 'id'>,
		areNew: boolean,
	): void {
		const { id, volumeId, pageNumber } = page;
		if (this.page(id) !== page) return;
		const all = { volumeId, pageNumber, id, ...kept };
		const how = areNew ? 'keepSuggestions' : 'leaveSuggestions';
		void this.#shelf?.[how](all).catch(() => undefined);
	}

	/** The page is about to be read: what stands on it is what is kept, until its new text is whole. */
	hold(page: ImageDocument): void {
		this.#former.set(page.id, contentOf(page));
	}

	/** What stood on the page before the reading that is under way; undefined where none is. */
	formerOf(page: ImageDocument): Content | undefined {
		return this.#former.get(page.id);
	}

	/** The reading waits, which may take hours: the page has its former text until it goes on. */
	showFormer(page: ImageDocument): void {
		const former = this.#former.get(page.id);
		if (!former) return;
		putBack(page, former);
		this.#paused.add(page.id);
	}

	/** It goes on. */
	hideFormer({ id }: ImageDocument): void {
		this.#paused.delete(id);
	}

	/** Whether the page has its former text while its reading waits. */
	showsFormer = ({ id }: ImageDocument): boolean => this.#paused.has(id);

	/** The reading has ended. */
	release(page: ImageDocument): void {
		this.hideFormer(page);
		this.#former.delete(page.id);
	}

	/** Whether a page of the scan that this one is on is being read. */
	isRead(page: ImageDocument): boolean {
		return this.pagesBeside(page).some(({ id }) => this.#former.has(id));
	}

	/**
	 * The page with the text that there is of it: while it is read again that is its former one, until the new one is whole.
	 * Null while it is read for the first time.
	 */
	finished(page: ImageDocument): ImageDocument | null {
		const former = this.#former.get(page.id);
		if (!former) return page;
		// Who asks is not told of each word that is written on it meanwhile.
		return former.groups.length > 0 ? untrack(() => ({ ...page, ...former })) : null;
	}

	/** The page as it is kept: also what there is so far of its first text. */
	settled(page: ImageDocument): ImageDocument {
		return this.finished(page) ?? page;
	}

	/** The other texts of the page, the last one first. */
	versionsOf(page: ImageDocument): TextVersion[] {
		const [first] = this.pagesBeside(page);
		const own = (first?.versions ?? []).filter(({ part }) => isOn(part, page));
		return own.toSorted((a, b) => (b.made?.at ?? 0) - (a.made?.at ?? 0));
	}

	/**
	 * What stands in one of them, as it was: the page may be another part of its scan now (`textOn`). Null where it cannot
	 * be had any more.
	 */
	async versionText(
		{ volumeId, pageNumber }: ImageDocument,
		{ id }: Pick<TextVersion, 'id'>,
	): Promise<Content | null> {
		const isNew = this.#texts.get(scanId(volumeId, pageNumber))?.get(id);
		if (isNew !== undefined) return isNew;
		return (await this.#shelf?.text(volumeId, pageNumber, id).catch(() => null)) ?? null;
	}

	/** The same for all versions of several pages of a volume, given in their order: asked for one by one they take long. */
	async versionTexts(
		pages: readonly ImageDocument[],
	): Promise<(page: ImageDocument, version: Pick<TextVersion, 'id'>) => Content | null> {
		const [first, last] = [pages[0], pages.at(-1)];
		if (!first || !last) return () => null;
		// Those that are not kept yet may be by the time that the others are here.
		const texts = new Map(
			pages.map((page) => {
				const scan = scanId(page.volumeId, page.pageNumber);
				return [scan, new Map(this.#texts.get(scan))];
			}),
		);
		const kept = this.#shelf?.texts(first.volumeId, first.pageNumber, last.pageNumber);
		for (const { volumeId, pageNumber, id, text } of (await kept?.catch(() => null)) ?? []) {
			const its = texts.get(scanId(volumeId, pageNumber));
			if (its && !its.has(id)) its.set(id, text);
		}
		return ({ volumeId, pageNumber }, { id }) =>
			texts.get(scanId(volumeId, pageNumber))?.get(id) ?? null;
	}

	/**
	 * Keep the text as one of the page's other texts, in place of `old` where that is given; with no text, that is gone.
	 * Whoever calls this says that the page has changed: it is kept with it.
	 */
	putVersion(
		page: ImageDocument,
		text: Content | null,
		old?: Pick<TextVersion, 'id'>,
	): TextVersion | undefined {
		const [first] = this.pagesBeside(page);
		if (!first) return;
		const texts = this.#texts.get(first.id) ?? new Map<string, Content | null>();
		this.#texts.set(first.id, texts);
		const versions = first.versions ?? [];
		// Of no other one, though that is gone: what stands in a version is known by its id.
		const taken = new Set([...versions.map(({ id }) => id), ...texts.keys()]);
		let at = Date.now();
		while (taken.has(versionId(at))) at++;
		const version = text ? versionOf(text, versionId(at)) : undefined;
		if (old) texts.set(old.id, null);
		if (version) texts.set(version.id, text);
		first.versions = [
			...versions.filter(({ id }) => id !== old?.id),
			...(version ? [version] : []),
		];
		return version;
	}

	/** What was read on the pages of the page's scan, whose size has to be known. */
	readings(page: ImageDocument): (Reading & { part: Part })[] {
		return this.pagesBeside(page).map((page) => {
			const { part = wholeOf(page.imageSize!), ...reading } = plain(page);
			return { ...reading, part };
		});
	}

	/**
	 * Make the scan that the page is on into the pages that these parts of it are, or with none into one page, the scan
	 * as it is. What was read on it goes along, each line to the page that it stands on, if there is one.
	 */
	arrange(page: ImageDocument, parts: readonly Part[]): void {
		const [first, right = rightOf(first)] = this.pagesBeside(page);
		const before = this.readings(page);
		const whole = wholeOf(before[0].part.scan);
		this.putScan(
			moveText(before, parts.length > 0 ? parts : [whole]).map((reading, i) => ({
				page: [first, right][i],
				content: {
					...reading,
					part: parts[i],
					imageSize: partSize(parts[i] ?? whole),
					nothingFound: undefined,
					failure: undefined,
				},
			})),
		);
	}

	/** The pages that the page's scan is made into now; for `putScan`. */
	scanState(page: ImageDocument): ScanState {
		return this.pagesBeside(page).map((page) => ({ page, content: contentOf(page) }));
	}

	/** Have a scan made into these pages, with this on them, in place of those that it is made into now. */
	putScan(state: ScanState): void {
		for (const page of this.#make(state)) this.changed(page);
	}

	#make(state: ScanState): ImageDocument[] {
		const [{ page: first }] = state;
		const volume = this.volumeOf(first);
		if (!volume) return [];
		const before = this.pagesBeside(first);
		for (const { id, imageUrl } of before) {
			if (imageUrl) URL.revokeObjectURL(imageUrl);
			for (const at of [this.#pages, this.#fetched, this.#shown, this.#former, this.#paused])
				at.delete(id);
		}
		const at = volume.pages.findIndex(({ id }) => id === first.id);
		volume.pages.splice(at, before.length, ...state.map(({ page }) => page));
		return state.map(({ content }, i) => {
			// Through the state, whose objects are the reactive ones.
			const page = volume.pages[at + i];
			this.#pages.set(page.id, page);
			page.imageUrl = '';
			putBack(page, content);
			return page;
		});
	}

	/** Something about the page is new, and it is kept shortly. */
	keep(page: ImageDocument): void {
		this.#theirs.delete(scanId(page.volumeId, page.pageNumber));
		this.#dirty.add(page.id);
		this.#timer ??= setTimeout(() => void this.keepInTurn(), KEEP_EVERY);
	}

	/**
	 * The same for what was found out without a person, and can be found out again. Of a scan that another window has kept
	 * last this is left to that one: what a person writes there could be gone with it.
	 */
	keepFound(page: ImageDocument): void {
		if (!this.#theirs.has(scanId(page.volumeId, page.pageNumber))) this.keep(page);
	}

	/**
	 * Keep what is new without waiting: the window may be gone in a moment. Resolves when that is done, with whether the
	 * browser has it.
	 */
	keepNow(): Promise<boolean> {
		return this.#keep();
	}

	/** Keep what is new, a few scans at a time, so that the window goes on. */
	async keepInTurn(): Promise<void> {
		while (this.#dirty.size > 0) await this.#keep(AT_A_TIME);
	}

	/**
	 * The page's picture as its file, with the page's `imageSize` set to its size; null, and the page's `imageError`
	 * set, when it cannot be had or this browser cannot show it.
	 */
	async picture(page: ImageDocument): Promise<Blob | null> {
		const fetching = this.#fetched.get(page.id) ?? this.#fetch(page);
		// Asked for again: the last to go.
		this.#fetched.delete(page.id);
		this.#fetched.set(page.id, fetching);
		for (const id of this.#fetched.keys()) {
			if (this.#fetched.size <= HELD) break;
			this.#fetched.delete(id);
		}
		const picture = await fetching;
		// A failure is not held: the next ask tries again.
		if (!picture) this.#fetched.delete(page.id);
		return picture;
	}

	async #fetch(page: ImageDocument): Promise<Blob | null> {
		page.imageError = undefined;
		const { part } = page;
		try {
			const picture = await (part ? this.#part(page, part) : this.#whole(page));
			if (!picture) throw new Error(t(this.isLost(page) ? 'page.noFile' : 'page.missing'));
			const size = part ? partSize(part) : await sizeOf(picture);
			if (!size) throw new UnreadableError(t('page.unreadable'));
			// Its scan was made into other pages meanwhile.
			if (page.part !== part) return await this.#fetch(page);
			page.imageSize = size;
			this.#unanswered.delete(page);
			this.#noteShown(page);
			return picture;
		} catch (error) {
			const isUnanswered = error instanceof ArchiveError;
			// One that is away is asked again and again: once is enough to be told.
			if (!isUnanswered || !this.#unanswered.has(page)) noPicture(error);
			this.#unanswered[isUnanswered ? 'add' : 'delete'](page);
			page.imageError = whyNotFetched(error);
			this.#noteShown(page, error);
			return null;
		}
	}

	/**
	 * Fetch the page's picture, and say whether that is still to come: the archive gives none at all now. Where it gives
	 * those of other pages it is asked once more for this one, which it may never be able to give.
	 */
	async isStillToCome(page: ImageDocument): Promise<boolean> {
		if ((await this.picture(page)) || !this.#unanswered.has(page)) return false;
		if (!(await givesPictures(page.volumeId, this.#someBeside(page)))) return true;
		await this.picture(page);
		return false;
	}

	/** Whether the archive gives pictures again: this page's, or that of another one. */
	givesAgain(page: ImageDocument): Promise<boolean> {
		return givesPictures(page.volumeId, [page.pageNumber, ...this.#someBeside(page)]);
	}

	/** The numbers of a few other scans of the page's volume. */
	#someBeside(page: ImageDocument): number[] {
		const numbers = this.volumeOf(page)?.pages.map(({ pageNumber }) => pageNumber) ?? [];
		const others = numbers.filter((number) => number !== page.pageNumber);
		return Array.from(
			{ length: others.length && OTHERS },
			() => others[Math.floor(Math.random() * others.length)],
		);
	}

	/**
	 * The size of the scan that the page is on, by its file and sooner than its picture; null where that is not here or
	 * cannot be read. The page has it from then on (`imageSize`).
	 */
	async sizeOfScan(page: ImageDocument): Promise<Size | null> {
		const { file, page: number } = await this.#fileOf(page);
		const size = file ? await sizeIn(file, number).catch(() => null) : null;
		// The page may be a part of its scan by now, and no longer as large.
		if (size && !page.part) page.imageSize ??= size;
		return size;
	}

	/**
	 * The text that the file of the page's scan holds for it, or the archive has of it, and what its file is called; null
	 * where there is none. Rejects where the file cannot be had.
	 */
	async ownText(page: ImageDocument): Promise<{ text: Transcription; file: string } | null> {
		const { volumeId, pageNumber } = page;
		if (this.volume(volumeId)?.kind === 'archive') {
			const bytes = await fetchPageText(volumeId, pageNumber);
			const [text] = bytes ? readTranscription(bytes) : [];
			return text ? { text, file: page.name.replace(/\.jpg$/, '.xml') } : null;
		}
		const { file, page: number } = await this.#fileOf(page);
		if (!file) throw new PagesError('gone', new Blob());
		const text = await ownTextIn(file, number);
		return text && { text, file: 'name' in file ? file.name : page.name };
	}

	/** The scan's picture as its owner has it. */
	async #whole({ volumeId, pageNumber }: ImageDocument): Promise<Blob | null | undefined> {
		switch (this.volume(volumeId)?.kind) {
			case 'archive':
				return fetchPageImage(volumeId, pageNumber);
			case 'library':
				return this.#ofLibrary({ volumeId, pageNumber });
			case 'examples':
				return fetchExample(pageNumber);
			default: {
				const { file, page } = await this.#fileOf({ volumeId, pageNumber });
				if (!file) return null;
				const picture = await pictureOf(file, page).catch((cause: unknown) => {
					throw whyNotDrawn(cause);
				});
				// It can be read again, and so can the others that lie beside it.
				const volume = this.volume(volumeId);
				if (volume && this.isLost({ volumeId, pageNumber })) void this.copyAgain(volume);
				return picture;
			}
		}
	}

	/** A picture of a library's, or a part of it where the library's server cuts it out; else null. */
	async #ofLibrary({ volumeId, pageNumber }: Scan, part?: Part): Promise<Blob | null> {
		const { origin } = this.volume(volumeId) ?? {};
		const picture = origin && pictureIn(origin, pageNumber);
		const address = picture && pictureAddress(picture, part);
		if (!address) return null;
		return fetchPicture(address).catch((cause: unknown) => {
			throw new LibraryError('away', address, { cause });
		});
	}

	/** Where the scan is among the files that the person opened. */
	async #fileOf({ volumeId, pageNumber: n }: Scan): Promise<InFile> {
		const volume = this.volume(volumeId);
		const its = volume && documentOf(volume, n);
		const first = its?.first ?? n;
		const id = scanId(volumeId, first);
		let file: AnyBlob | undefined = this.#files.get(id) ?? this.#documents.get(id);
		if (!file) {
			file = await this.#shelf?.picture(volumeId, first);
			if (its && file && this.#pages.has(id)) this.#documents.set(id, file);
		}
		return { file, page: n - first + 1 };
	}

	/** The part of the scan's picture that the page is, upright. */
	async #part(page: ImageDocument, part: Part): Promise<Blob | null | undefined> {
		if (this.volumeOf(page)?.kind === 'archive') {
			// The archive cuts it out itself, which is half as much to fetch.
			const cut = await fetchPageImage(page.volumeId, page.pageNumber, part).catch(() => null);
			if (cut && isSize(await sizeOf(cut), partSize(part))) return withinOutline(cut, part);
		} else if (this.volumeOf(page)?.kind === 'library') {
			const cut = await this.#ofLibrary(page, part).catch(() => null);
			if (cut && isSize(await sizeOf(cut), partSize(part))) return withinOutline(cut, part);
		}
		const whole = await this.#whole(page);
		return whole && partOf(whole, part);
	}

	/** The scan that the page is on, whole and turned; null when it cannot be had. */
	async scanPicture(page: ImageDocument, turn: Part['turn']): Promise<Blob | null> {
		const scan = page.part?.scan ?? page.imageSize;
		const whole = await this.#whole(page).catch(() => null);
		if (!whole || !scan || turn === 0) return whole ?? null;
		return partOf(whole, wholeOf($state.snapshot(scan), turn));
	}

	/** The small picture of the scan that the page is on, or the whole one where there is none. */
	async smallPicture(page: ImageDocument): Promise<Blob | null> {
		if (!page.thumbUrl) return (await this.#whole(page).catch(() => null)) ?? null;
		try {
			const answer = await fetch(page.thumbUrl, { signal: AbortSignal.timeout(PATIENCE) });
			if (answer.ok) return await answer.blob();
		} catch {
			// It did not come, or not all of it.
		}
		// The whole one may be here meanwhile. It is not waited for.
		const whole = page.part ? null : this.#fetched.get(page.id);
		return (await Promise.race([whole, null])) ?? null;
	}

	/**
	 * A copy of the scan that the page is on, about so many pixels high, for a place that its small picture is too coarse
	 * for. `free` it once it is not shown any more. Null where there is none, or when it was given up (`signal`) meanwhile.
	 */
	async largerPicture(
		{ volumeId, pageNumber, part, imageSize }: ImageDocument,
		height: number,
		signal: AbortSignal,
	): Promise<LargerPicture | null> {
		const full = (part?.scan ?? imageSize)?.height ?? height;
		if (full <= THUMB_HEIGHT) return null;
		switch (this.volume(volumeId)?.kind) {
			case 'archive':
				// It gives none that is larger than what it has.
				return { src: pageThumbUrl(volumeId, pageNumber, Math.min(height, full)), free: () => {} };
			case 'library': {
				const { origin } = this.volume(volumeId)!;
				const picture = origin && pictureIn(origin, pageNumber);
				return picture
					? { src: smallAddress(picture, Math.min(height, full)), free: () => {} }
					: null;
			}
			case 'examples': {
				const src = exampleUrl(pageNumber);
				return src ? { src, free: () => {} } : null;
			}
			default: {
				const making = this.#enlarging.then(async () => {
					if (signal.aborted) return null;
					const { file, page } = await this.#fileOf({ volumeId, pageNumber });
					return file ? smallOf(file, page, height) : null;
				});
				const copy = await (this.#enlarging = making.catch(() => null));
				if (!copy || signal.aborted) return null;
				const src = URL.createObjectURL(copy.picture);
				return { src, free: () => URL.revokeObjectURL(src) };
			}
		}
	}

	/** Give the page an address for its picture (`imageUrl`), and take the address of the page shown longest ago. */
	async show(page: ImageDocument): Promise<void> {
		if (!page.imageUrl) {
			const picture = await this.picture(page);
			if (!picture || page.imageUrl || !this.#pages.has(page.id)) return;
			page.imageUrl = URL.createObjectURL(picture);
		}
		this.#shown.delete(page.id);
		this.#shown.add(page.id);
		for (const id of this.#shown) {
			if (this.#shown.size <= HELD) break;
			this.#shown.delete(id);
			const old = this.#pages.get(id);
			if (!old) continue;
			URL.revokeObjectURL(old.imageUrl);
			old.imageUrl = '';
		}
	}

	#add(about: Omit<Volume, 'pages'>, pages: ImageDocument[]): Volume {
		this.volumes.push({ ...about, pages });
		// Through the state, whose objects are the reactive ones.
		const volume = this.volumes.at(-1)!;
		for (const page of volume.pages) this.#pages.set(page.id, page);
		return volume;
	}

	/**
	 * Keep a volume that was opened just now with what is on its scans, its files, by their first scans, and what stands in
	 * the versions that it was saved with.
	 */
	#takeIn(
		volume: Volume,
		files: ReadonlyMap<number, AnyFile> = new Map(),
		texts: readonly SavedText[] = [],
	): Promise<void> {
		this.#taking.add(volume);
		for (const [number, file] of files) this.#files.set(scanId(volume.id, number), file);
		return this.#keepAll(volume, [...files.keys()], texts);
	}

	/** `first`: the scans that its files begin with. */
	async #keepAll(
		volume: Volume,
		first: readonly number[],
		texts: readonly SavedText[],
	): Promise<void> {
		const isKept = this.#keepVolume(volume);
		for (const [page] of byScan(volume.pages)) this.keep(page);
		await this.#copy(volume, first, isKept);
		await this.#takeTexts(volume, texts);
		await this.#makeSmall(volume);
	}

	/**
	 * Have the files on the shelf before anything is made of them: whatever is not there is gone if the visit breaks off,
	 * and the small pictures of a thousand scans take minutes, their files a few seconds. One after the other: each is in
	 * memory until it is there. Those that are tried again come after the ones that are being copied already.
	 */
	async #copy(volume: Volume, first: readonly number[], isKept?: Promise<void>): Promise<void> {
		const before = this.#copying.get(volume);
		const { promise: isDone, resolve: done } = Promise.withResolvers<void>();
		this.#copying.set(volume, isDone);
		// Those who hear of the volume now do not take the rest for missing (`#lookForFiles`).
		void navigator.locks?.request(copyingOf(volume.id), () => isDone);
		// Its pictures come after the volume itself, which would not have them else at the next visit.
		await isKept;
		await before;
		for (const number of first) {
			const id = scanId(volume.id, number);
			const file = this.#files.get(id);
			// Closed meanwhile; there may be another one with its id by now.
			if (!file || this.volume(volume.id) !== volume) break;
			const isWanted = () => this.#files.get(id) === file;
			await this.#put(fileAt(id), async (shelf) => {
				const came = await copyTo(shelf, volume.id, number, file, isWanted);
				if (!isWanted()) return;
				if (came === 'kept') {
					// It is had from the shelf from now on.
					this.#files.delete(id);
					letGo(file);
					// Another disk would not help one that is damaged: its page says what it is.
				} else if (came === 'gone') this.#lost.add(id);
				// There was no room for it before, and it is tried again by itself.
				if (!this.#copying.has(volume)) this.onlost?.(volume);
			});
		}
		if (this.#copying.get(volume) === isDone) this.#copying.delete(volume);
		done();
		this.onlost?.(volume);
	}

	/**
	 * Put files that a person has chosen once more where they are missing in the volume, and say how many those are. The
	 * others are left alone: a whole folder may be chosen for the few that are missing in it.
	 */
	bringBack(volume: Volume, opened: readonly OpenedFile[]): number {
		const first: number[] = [];
		/** So many were there before it with its name, as in the folders of a folder. */
		const before = new Map<string, number>();
		for (const { file, pages, size } of opened) {
			const name = nameIn(file, 1, pages);
			const nth = before.get(name) ?? 0;
			before.set(name, nth + 1);
			const page = byScan(volume.pages)
				.map(([page]) => page)
				.filter((page) => page.name === name)[nth];
			if (!page || !this.#missing.has(page.id)) continue;
			const { pageNumber: n, part, imageSize } = page;
			const was = part?.scan ?? imageSize;
			const isIt =
				(documentOf(volume, n)?.pages ?? 1) === pages && (!was || !size || isSize(size, was));
			if (!isIt) continue;
			this.#files.set(page.id, file);
			this.#missing.delete(page.id);
			first.push(n);
		}
		if (first.length === 0) return 0;
		for (const page of volume.pages)
			if (page.imageError && !this.isLost(page)) page.imageError = undefined;
		void this.#copy(volume, first).then(() => this.#makeSmall(volume));
		return first.length;
	}

	/** Try those files of the volume once more that could not be read. */
	async copyAgain(volume: Volume): Promise<void> {
		const lost = volume.pages.filter(({ id }) => this.#lost.has(id));
		// Wherever a person looks at one of them, its picture is asked for anew.
		for (const page of volume.pages) if (this.isLost(page)) page.imageError = undefined;
		for (const { id } of lost) this.#lost.delete(id);
		this.onlost?.(volume);
		await this.#copy(
			volume,
			lost.map(({ pageNumber }) => pageNumber),
		);
		await this.#makeSmall(volume);
	}

	/**
	 * Keep what stands in the versions of a volume that was opened from its file, one after the other. The scans have them
	 * as they come: none is there that has no text, whenever the visit ends.
	 */
	async #takeTexts(volume: Volume, texts: readonly SavedText[]): Promise<void> {
		this.#textsLeft += texts.length;
		for (const [i, { pageNumber, version, open }] of texts.entries()) {
			const text = await open().catch((error: unknown) => {
				note('warning', 'shelf.read', 'A version of a text could not be read', { error });
			});
			const first = this.#pages.get(scanId(volume.id, pageNumber));
			// Closed meanwhile; there may be another one with its id by now.
			if (!first || this.volume(volume.id) !== volume) {
				this.#textsLeft -= texts.length - i;
				return;
			}
			if (text) {
				const own = this.#texts.get(first.id) ?? new Map<string, Content | null>();
				this.#texts.set(first.id, own.set(version.id, text));
				first.versions = [...(first.versions ?? []), version];
				await this.#put(first.id, this.#putScans([first]));
			}
			this.#textsLeft--;
		}
	}

	/** The last visit may have ended before all scans had their small pictures. */
	async #finishSmall(): Promise<void> {
		// Not of those that are opened meanwhile.
		for (const volume of this.volumes.slice()) await this.#makeSmall(volume);
	}

	/** Make the small picture of each scan that has none, one after the other. */
	async #makeSmall(volume: Volume): Promise<void> {
		this.#taking.add(volume);
		// Some are made into two pages while this goes on.
		for (const [scan] of byScan(volume.pages)) {
			if (scan.thumbUrl) continue;
			// Files that were opened just now go first, of whichever volume: they can be lost. Then what a person waits for,
			// which would take many times as long beside this.
			await Promise.all([...this.#copying.values(), ...this.#asked, this.#awaited]);
			if (this.#pages.get(scan.id) !== scan) break;
			await this.#makeSmallOf(scan);
		}
		this.#taking.delete(volume);
	}

	/**
	 * A person looks at the place of the page's small picture, which is still to come: make it before the others, also
	 * while files are being copied. `signal`: they look elsewhere.
	 */
	hurry(page: ImageDocument, signal: AbortSignal): void {
		this.#awaited = this.#awaited.then(() => {
			const [scan] = this.pagesBeside(page);
			if (scan && !signal.aborted) return this.#makeSmallOf(scan);
		});
	}

	#makeSmallOf(scan: ImageDocument): Promise<void> {
		const making = this.#making.get(scan) ?? this.#small(scan);
		this.#making.set(scan, making);
		return making.finally(() => this.#making.delete(scan));
	}

	/** `scan`: the first of its pages. */
	async #small(scan: ImageDocument): Promise<void> {
		if (scan.thumbUrl) return;
		const { file, page } = await this.#fileOf(scan).catch(() => NONE);
		if (!file) return;
		const small = await smallOf(file, page, THUMB_HEIGHT).catch(whyNotDrawn);
		// Closed meanwhile; there may be another one with its id by now.
		if (this.#pages.get(scan.id) !== scan) return;
		if (small instanceof Error) {
			noPicture(small);
			scan.imageError = small.message;
			this.#noteShown(scan, small);
		} else {
			const { full, picture } = small;
			scan.imageSize ??= full;
			this.#noteShown(scan);
			const thumbUrl = URL.createObjectURL(picture);
			for (const each of this.pagesBeside(scan))
				Object.assign(each, { thumbUrl, imageError: undefined });
			await this.#put(`${scan.id} small`, (shelf) =>
				shelf.keepThumb(scan.volumeId, scan.pageNumber, picture),
			);
		}
		this.keepFound(scan);
	}

	async #keepVolume(volume: Volume): Promise<void> {
		const kept = this.keptVolume(volume);
		await this.#put(volume.id, async (shelf) => {
			await shelf.keepVolume(kept);
			this.#tell({ volume: kept.id });
		});
	}

	/** Keep what is new, or as many of its pages. */
	async #keep(most = Infinity): Promise<boolean> {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		const ids = [...this.#dirty].slice(0, most);
		for (const id of ids) this.#dirty.delete(id);
		const scans = [...new Set(ids.flatMap((id) => this.#firstBeside(id) ?? []))];
		// All at once is what a window that is being closed gets done still. Then each by itself: one that the browser
		// cannot take keeps none of the others from it.
		if (scans.length > 1 && this.#shelf) {
			const together = this.#putScans(scans)(this.#shelf);
			const isKept = await together.then(
				() => true,
				() => false,
			);
			if (isKept) {
				for (const { id } of scans) this.#unkept.delete(id);
				this.#noteIfKept();
				return true;
			}
		}
		const kept = await Promise.all(scans.map((page) => this.#put(page.id, this.#putScans([page]))));
		return kept.every(Boolean);
	}

	/** Puts scans on the shelf as they are when it is called, by their first pages. */
	#putScans(pages: readonly ImageDocument[]) {
		return async (shelf: Shelf): Promise<void> => {
			// But for those whose volume was closed meanwhile.
			const here = pages.filter((page) => this.#pages.has(page.id));
			// Half a page is nothing to the others; they hear of it when it is read. What a person changes while the reading
			// waits they hear of at once: they would write the former text over it.
			const isHalf = (page: ImageDocument) => this.#former.has(page.id) && !this.showsFormer(page);
			const whole = here.filter((page) => !this.pagesBeside(page).some(isHalf));
			const texts = here.flatMap(({ id, volumeId, pageNumber }) =>
				[...(this.#texts.get(id) ?? [])].map(([version, text]) => ({
					volumeId,
					pageNumber,
					id: version,
					text,
				})),
			);
			if (here.length > 0)
				await shelf.keepScans(
					here.map((page) => this.#keptScan(page)),
					texts,
				);
			for (const { volumeId, pageNumber, id, text } of texts) {
				const its = this.#texts.get(scanId(volumeId, pageNumber));
				// It may have been let go of meanwhile, which is still to be kept.
				if (its?.get(id) === text) its?.delete(id);
			}
			if (whole.length === 0) return;
			this.#tell({
				scans: whole.map(({ volumeId, pageNumber }) => ({ volumeId, number: pageNumber })),
			});
		};
	}

	/** The scan that the file begins with which this one is in. */
	#firstOfFile({ volumeId, pageNumber: n }: Scan): string {
		const volume = this.volume(volumeId);
		return scanId(volumeId, (volume && documentOf(volume, n)?.first) ?? n);
	}

	/** The page that stands for the scan which the one with that id is on. */
	#firstBeside(id: string): ImageDocument | undefined {
		const page = this.#pages.get(id);
		return page && this.pagesBeside(page)[0];
	}

	#keptScan(first: ImageDocument): KeptScan {
		const [scan, right] = this.pagesBeside(first).map((page) => this.#kept(page));
		return { ...scan, ...(right && { right }) };
	}

	/** The page as the shelf takes it: plain data, without the addresses that hold in this window only. */
	#kept(page: ImageDocument): KeptPage {
		const kept: KeptPage & Partial<ImageDocument> = plain(this.settled(page));
		for (const own of ['id', 'imageUrl', 'imageError', 'thumbUrl', 'gap'] as const)
			delete kept[own];
		return kept;
	}

	/**
	 * Put something on the shelf, and say whether it is there. What the browser does not take, which may be full, is tried
	 * again later, and the visit goes on.
	 */
	async #put(what: string, put: (shelf: Shelf) => Promise<void>): Promise<boolean> {
		if (!this.#shelf) return false;
		try {
			await put(this.#shelf);
			this.#unkept.delete(what);
		} catch (error) {
			if (this.keeps)
				note('error', 'shelf.keep', 'Something could not be kept in this browser', { error });
			this.#unkept.set(what, put);
			if (!this.#again) this.#again = setTimeout(() => void this.#putAgain(), AGAIN_AFTER);
		}
		this.#noteIfKept();
		return !this.#unkept.has(what);
	}

	/** Try once more what the browser did not take, one after the other. */
	async #putAgain(): Promise<void> {
		const all = [...this.#unkept];
		let hasRoom = true;
		for (const [what, put] of all) {
			// What is newer was kept meanwhile, or its volume was closed.
			if (this.#unkept.get(what) !== put) continue;
			// Each file is read from the disk for it. Where there is no room for one, there is none for the next.
			if (isFile(what) && !hasRoom) continue;
			const isKept = await this.#put(what, put);
			if (isKept || !isFile(what)) continue;
			hasRoom = false;
			// Another one is the first next time: this one may be larger than the others.
			this.#unkept.delete(what);
			this.#unkept.set(what, put);
		}
		// Only now: with many files it takes longer than the wait.
		this.#again =
			this.#unkept.size > 0 ? setTimeout(() => void this.#putAgain(), AGAIN_AFTER) : undefined;
	}

	#noteIfKept(): void {
		this.keeps = this.#shelf !== null && this.#unkept.size === 0;
	}
}

/** What a page of the file is called: `brev-07.jpg`, as programs name them that make pictures of a PDF. */
const nameIn = ({ name }: AnyFile, page: number, pages: number): string =>
	pages > 1 ? `${plainName(name)}-${String(page).padStart(String(pages).length, '0')}.jpg` : name;

/** The scans that are in the files, numbered from `from` on, and which scans the files begin with. */
function scansIn(opened: readonly OpenedFile[], volumeId: string, from = 1) {
	const files = new Map<number, AnyFile>();
	const documents: NonNullable<Volume['documents']> = [];
	const scans: ImageDocument[] = [];
	for (const { file, pages, size, about, mayHoldText } of opened) {
		const first = from + scans.length;
		files.set(first, file);
		if (pages > 1) documents.push({ first, pages });
		for (let page = 1; page <= pages; page++)
			scans.push({
				...blankPage(volumeId, from + scans.length, nameIn(file, page, pages)),
				imageSize: size,
				...(about && { about }),
				...(mayHoldText && { mayHoldText }),
			});
	}
	return { files, documents, scans };
}

const isSize = (is: Size | null, wanted: Size): boolean =>
	is?.width === wanted.width && is.height === wanted.height;

/** The right page of an opening, with nothing on it, from the page that stands for the scan. */
const rightOf = ({
	volumeId,
	pageNumber,
	name,
	source,
	about,
	thumbUrl,
}: ImageDocument): ImageDocument => ({
	...blankPage(volumeId, pageNumber, name),
	id: rightId(volumeId, pageNumber),
	source,
	...(about && { about }),
	thumbUrl,
});

function archivePage(volumeId: string, number: number, size?: Size): ImageDocument {
	return {
		...blankPage(volumeId, number, `${volumeId}_${String(number).padStart(5, '0')}.jpg`),
		source: pageImageUrl(volumeId, number),
		thumbUrl: pageThumbUrl(volumeId, number, THUMB_HEIGHT),
		imageSize: size,
	};
}

/** Where the picture of a library's scan is. */
const pictureIn = (origin: Origin, number: number): Origin['pictures'][number] | undefined =>
	origin.pictures.find((picture) => picture.number === number);

/** `picture`: where the scan's is; a volume that was kept has one for each of its scans. */
const libraryPage = (
	volumeId: string,
	number: number,
	size?: Size,
	picture?: Origin['pictures'][number],
): ImageDocument => ({
	...blankPage(volumeId, number, `${picture?.label ?? number}.jpg`),
	source: picture?.image,
	thumbUrl: picture && smallAddress(picture, THUMB_HEIGHT),
	imageSize: size,
});

const examplePage = (volumeId: string, number: number, size?: Size): ImageDocument => ({
	...blankPage(volumeId, number, `${EXAMPLES[number - 1]?.name ?? number}.jpg`),
	thumbUrl: exampleThumbUrl(number),
	imageSize: size,
});

const noPicture = (error: unknown): void =>
	note('warning', 'page.picture', 'The picture of a page could not be had', { error });

/** Why a page has no picture, as the person is told it. */
function whyNotFetched(error: unknown): string {
	if (error instanceof LibraryError && navigator.onLine !== false)
		return t('page.library.unsent', { host: error.host });
	const isUnanswered = error instanceof ArchiveError || error instanceof LibraryError;
	// The browser knows it when the person's own network is gone.
	if (isUnanswered && navigator.onLine !== false) return t('page.unsent');
	return isUnanswered || error instanceof TypeError
		? t('page.unreachable')
		: (error as Error).message;
}

/** It is here, and is no picture that can be shown. */
class UnreadableError extends Error {}

/** Why the page of a file is not shown, as the person is told it. */
function whyNotDrawn(cause: unknown): Error {
	const why = cause instanceof PagesError ? cause.why : 'broken';
	return why === 'gone' || why === 'unreachable'
		? new Error(t(`page.${why}`), { cause })
		: new UnreadableError(t('page.unreadable'), { cause });
}

/**
 * Copy a file that a person has opened to the shelf, and say what came of it: it is `gone` where it cannot be read, or is not
 * wanted any more by the time it was.
 */
async function copyTo(
	shelf: Shelf,
	volumeId: string,
	number: number,
	file: AnyFile,
	isWanted: () => boolean,
): Promise<'kept' | 'gone' | 'damaged'> {
	const whole = await asBlob(file).catch((why: unknown) => why);
	if (whole instanceof DamagedError) return 'damaged';
	if (!(whole instanceof Blob) || !isWanted()) return 'gone';
	try {
		await shelf.keepPicture(volumeId, number, whole);
		return 'kept';
	} catch (error) {
		// A browser reads its own files only now.
		if (await isReadable(file)) throw error;
		return 'gone';
	}
}

/** Scans of a volume that some others of are open. */
interface MoreScans {
	pages: readonly KeptVolume['pages'][number][];
	origin?: Origin;
}

/** A page with nothing on it, as the volume's kind has them. */
const PAGE_OF = {
	files: (volumeId: string, number: number) => blankPage(volumeId, number, `${number}`),
	archive: archivePage,
	library: libraryPage,
	examples: examplePage,
};

/** A volume's pages from what was kept: every scan of it, those with nothing on them blank. */
function pagesOf(
	volume: KeptVolume,
	kept: readonly KeptScan[],
	thumbs: ReadonlyMap<number, Blob>,
): ImageDocument[] {
	const byNumber = new Map(kept.map((scan) => [scan.pageNumber, scan]));
	const pictures = new Map(volume.origin?.pictures.map((picture) => [picture.number, picture]));
	const pages = volume.pages.flatMap(({ number, size }) => {
		const page = PAGE_OF[volume.kind](volume.id, number, size, pictures.get(number));
		const { right, ...first }: Partial<KeptScan> = byNumber.get(number) ?? {};
		Object.assign(page, first);
		const thumb = thumbs.get(number);
		if (thumb) page.thumbUrl = URL.createObjectURL(thumb);
		return right ? [page, Object.assign(rightOf(page), right)] : [page];
	});
	for (const { lines, reads } of pages) {
		freezeLists(lines);
		// The visit ended while it was read.
		for (const read of reads ?? []) if (read.status === 'reading') read.status = 'stopped';
	}
	return pages;
}

export const library = new Library();
