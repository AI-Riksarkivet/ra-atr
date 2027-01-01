/**
 * What this browser keeps of the volumes between visits: the text read on their pages, and the pictures that came
 * from this computer (the others are fetched again from where they are published). Nothing of it leaves the browser.
 */
import type { Size } from '@ra-atr/document';
import type { LibraryVolume, PictureSource } from '@ra-atr/reading';
import type { CatalogResult } from '#lib/api.ts';
import type { Answered, Suggested } from '#lib/tagger/suggestions.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import type { Content } from './content.ts';

/** What a library's manifest says of a volume. */
export type Origin = Omit<LibraryVolume, 'title' | 'pages'> & {
	readonly pictures: readonly (PictureSource & {
		readonly number: number;
		readonly label?: string;
	})[];
};

export interface KeptVolume {
	id: string;
	/** Empty for the app's examples until a person names them: they are called what the app calls them. */
	title: string;
	/** Whether its pictures are this computer's, an archive's, another library's, or the app's own examples. */
	kind: 'files' | 'archive' | 'library' | 'examples';
	/** Where the volume of another library is, and its pictures: nothing of that can be told from its id. */
	origin?: Origin;
	/** What an archive calls it: `SE/RA/310187/1`. */
	reference?: string;
	date?: string;
	info?: CatalogResult;
	addedAt: number;
	/** Every scan of it; the numbers are the pictures' own and may have holes. */
	pages: { number: number; size?: Size }[];
	/** Where scans that follow each other are the pages of one file, as a PDF's: the first of them, and how many. */
	documents?: { first: number; pages: number }[];
}

/** A page without what only this window has: its id is made from the two keys, its addresses from the pictures. */
export type KeptPage = Omit<ImageDocument, 'id' | 'imageUrl' | 'imageError' | 'thumbUrl' | 'gap'>;

/** A scan, which is its page, and the right one beside it where it was cut into the two of an opening. */
export type KeptScan = KeptPage & { right?: KeptPage };

/** What stands in one of the other texts of a scan's pages. */
export interface KeptText {
	volumeId: string;
	pageNumber: number;
	/** Of the version that it is of. */
	id: string;
	text: Content;
}

/** What a page is about, passage by passage, for the search by meaning. */
export interface KeptMeaning {
	volumeId: string;
	pageNumber: number;
	/** Of the page, for a scan can have two; or of its pictures, whose passages are their places. */
	id: string;
	passages: readonly { readonly text: string; readonly row: Int8Array<ArrayBuffer> }[];
}

/**
 * What a model suggests to tag on a page, until a person has answered. It has a store of its own: what is written into a
 * file is made of the volume and its pages, and never has any of it.
 */
export interface KeptSuggestions extends Answered {
	volumeId: string;
	pageNumber: number;
	/** Of the page: a scan can have two. */
	id: string;
	found: readonly Suggested[];
}

/** What is left where two windows have each answered some of the same suggestions. */
export function leftInBoth(own: KeptSuggestions, other?: KeptSuggestions): KeptSuggestions {
	const answerOf = ({ kinds, lines }: Answered) => JSON.stringify([kinds, lines]);
	// The page was asked anew: those are others.
	if (!other || answerOf(own) !== answerOf(other)) return own;
	const nameOf = ({ line, tag }: Suggested) => JSON.stringify([line, tag.kind, tag.from, tag.to]);
	const theirs = new Set(other.found.map(nameOf));
	return { ...own, found: own.found.filter((one) => theirs.has(nameOf(one))) };
}

/** The app is open in windows of different versions, whose shelves are not alike. */
export interface Windows {
	/** Others hold it as it was: this one waits until they are closed. */
	onwait: () => void;
	/** A newer one is to change it, and waits until this one has let go of it (`close`), or has done so already. */
	onoutdated: () => void;
}

const NAME = 'ra-atr';
const VERSION = 5;

/**
 * The stores and their keys. Pictures have stores of their own, where each is written once: Safari drops the file
 * behind a picture when its record is written over, and then refuses every later write that holds that picture.
 */
const STORES: Readonly<Record<string, IDBObjectStoreParameters>> = {
	volumes: { keyPath: 'id' },
	pages: { keyPath: ['volumeId', 'pageNumber'] },
	versions: { keyPath: ['volumeId', 'pageNumber', 'id'] },
	/** The files themselves, one of several pages by the first of them, and the small pictures of all scans. */
	pictures: {},
	thumbs: {},
	/** What the search by meaning has made of the pages: it can be made again. */
	meanings: { keyPath: ['volumeId', 'pageNumber', 'id'] },
	suggestions: { keyPath: ['volumeId', 'pageNumber', 'id'] },
};

const answer = <T>(request: IDBRequest<T>): Promise<T> =>
	new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});

const ended = (transaction: IDBTransaction): Promise<void> =>
	new Promise((resolve, reject) => {
		transaction.oncomplete = () => resolve();
		// A refused write says why itself; the transaction knows only once it has been given up.
		transaction.onerror = ({ target }) => reject((target as IDBRequest).error);
		transaction.onabort = () => reject(transaction.error);
	});

export class Shelf {
	readonly #db: IDBDatabase;

	private constructor(db: IDBDatabase) {
		this.#db = db;
	}

	/** Null where the browser keeps nothing for this site (storage turned off, some private windows). */
	static async open({ onwait, onoutdated }: Windows): Promise<Shelf | null> {
		try {
			const request = indexedDB.open(NAME, VERSION);
			request.onblocked = onwait;
			request.onupgradeneeded = () => {
				const db = request.result;
				for (const [name, keys] of Object.entries(STORES))
					if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, keys);
			};
			const db = await answer(request);
			db.onversionchange = onoutdated;
			return new Shelf(db);
		} catch (error) {
			if ((error as Partial<DOMException> | null)?.name === 'VersionError') onoutdated();
			return null;
		}
	}

	/** Let go of it: what is written after that is refused. */
	close(): void {
		this.#db.close();
	}

	#store(name: string): IDBObjectStore {
		return this.#db.transaction(name).objectStore(name);
	}

	async #write(names: string[], change: (stores: IDBObjectStore[]) => void): Promise<void> {
		const transaction = this.#db.transaction(names, 'readwrite');
		change(names.map((name) => transaction.objectStore(name)));
		// At once: left to itself it is committed when this window has heard of its last write, and is given up where the
		// window closes before that.
		transaction.commit();
		await ended(transaction);
	}

	volumes(): Promise<KeptVolume[]> {
		return answer(this.#store('volumes').getAll());
	}

	volume(id: string): Promise<KeptVolume | undefined> {
		return answer(this.#store('volumes').get(id));
	}

	/** The scans of a volume that something is kept of, in their order. */
	scans(volumeId: string): Promise<KeptScan[]> {
		return answer(this.#store('pages').getAll(everyPageOf(volumeId)));
	}

	scan(volumeId: string, number: number): Promise<KeptScan | undefined> {
		return answer(this.#store('pages').get([volumeId, number]));
	}

	/** What stands in that version. */
	async text(volumeId: string, number: number, id: string): Promise<Content | undefined> {
		const kept = await answer<KeptText | undefined>(
			this.#store('versions').get([volumeId, number, id]),
		);
		return kept?.text;
	}

	/** All versions of the scans with these numbers and those between them: many come as fast as one. */
	texts(volumeId: string, from: number, to: number): Promise<KeptText[]> {
		// A list is behind every id.
		const range = IDBKeyRange.bound([volumeId, from], [volumeId, to, []]);
		return answer(this.#store('versions').getAll(range));
	}

	picture(volumeId: string, number: number): Promise<Blob | undefined> {
		return answer(this.#store('pictures').get([volumeId, number]));
	}

	/** Which of the volume's files are here, by the first of their scans. */
	async files(volumeId: string): Promise<number[]> {
		const keys = await answer(this.#store('pictures').getAllKeys(everyPageOf(volumeId)));
		return keys.map((key) => (key as [string, number])[1]);
	}

	thumb(volumeId: string, number: number): Promise<Blob | undefined> {
		return answer(this.#store('thumbs').get([volumeId, number]));
	}

	/** The small pictures of a volume's scans, by their numbers. */
	async thumbs(volumeId: string): Promise<Map<number, Blob>> {
		const store = this.#store('thumbs');
		const range = everyPageOf(volumeId);
		const [keys, pictures] = await Promise.all([
			answer(store.getAllKeys(range)),
			answer<Blob[]>(store.getAll(range)),
		]);
		return new Map(pictures.map((picture, i) => [(keys[i] as [string, number])[1], picture]));
	}

	/** About how many bytes a volume takes: all of its files, and its texts as they would be written down. */
	async sizeOf(volumeId: string): Promise<number> {
		let size = 0;
		for (const name of Object.keys(STORES)) {
			if (name === 'volumes') continue;
			const keys = await answer(this.#store(name).getAllKeys(everyPageOf(volumeId)));
			// A long volume is not in memory at once.
			for (let at = 0; at < keys.length; at += AT_ONCE) {
				const [from, to] = [keys[at], keys[Math.min(at + AT_ONCE, keys.length) - 1]];
				const some = await answer<unknown[]>(this.#store(name).getAll(IDBKeyRange.bound(from, to)));
				for (const each of some) size += bytesIn(each);
			}
		}
		return size;
	}

	keepVolume(volume: KeptVolume): Promise<void> {
		return this.#write(['volumes'], ([volumes]) => volumes.put(volume));
	}

	/** `texts`: what is new among the versions of the scans; those with no text are let go of. */
	keepScans(
		scans: readonly KeptScan[],
		texts: readonly (Omit<KeptText, 'text'> & { text: Content | null })[] = [],
	): Promise<void> {
		// Together: a scan has no version whose text is not there.
		return this.#write(['pages', 'versions'], ([pages, versions]) => {
			for (const scan of scans) pages.put(scan);
			for (const { volumeId, pageNumber, id, text } of texts)
				if (text) versions.put({ volumeId, pageNumber, id, text } satisfies KeptText);
				else versions.delete([volumeId, pageNumber, id]);
		});
	}

	/** Keep a file that was opened, by the first of its scans. */
	keepPicture(volumeId: string, number: number, picture: Blob): Promise<void> {
		return this.#write(['pictures'], ([pictures]) => pictures.put(picture, [volumeId, number]));
	}

	meaning({
		volumeId,
		pageNumber,
		id,
	}: Omit<KeptMeaning, 'passages'>): Promise<KeptMeaning | undefined> {
		return answer(this.#store('meanings').get([volumeId, pageNumber, id]));
	}

	keepMeaning(meaning: KeptMeaning): Promise<void> {
		return this.#write(['meanings'], ([meanings]) => meanings.put(meaning));
	}

	suggestions(volumeId: string): Promise<KeptSuggestions[]> {
		return answer(this.#store('suggestions').getAll(everyPageOf(volumeId)));
	}

	keepSuggestions(kept: KeptSuggestions): Promise<void> {
		return this.#write(['suggestions'], ([suggestions]) => suggestions.put(kept));
	}

	/** Keep what is `left` of them: what was answered in another window meanwhile is gone, too. */
	async leaveSuggestions(left: KeptSuggestions): Promise<void> {
		// In one transaction, so that no other window comes in between.
		const transaction = this.#db.transaction('suggestions', 'readwrite');
		const store = transaction.objectStore('suggestions');
		const asked = store.get([left.volumeId, left.pageNumber, left.id]);
		asked.onsuccess = () => store.put(leftInBoth(left, asked.result));
		await ended(transaction);
	}

	keepThumb(volumeId: string, number: number, thumb: Blob): Promise<void> {
		return this.#write(['thumbs'], ([thumbs]) => thumbs.put(thumb, [volumeId, number]));
	}

	remove(volumeId: string): Promise<void> {
		return this.#write(Object.keys(STORES), ([volumes, ...ofPages]) => {
			volumes.delete(volumeId);
			for (const store of ofPages) store.delete(everyPageOf(volumeId));
		});
	}
}

/** So many records are looked at together, to say how large they are. */
const AT_ONCE = 200;

/** Of a file, its own size: it is not read for that. */
export function bytesIn(value: unknown): number {
	if (value instanceof Blob) return value.size;
	if (ArrayBuffer.isView(value)) return value.byteLength;
	if (typeof value === 'string') return value.length;
	if (typeof value !== 'object' || value === null) return 8;
	return Object.entries(value).reduce(
		(sum, [name, each]) => sum + (Array.isArray(value) ? 0 : name.length) + bytesIn(each),
		0,
	);
}

const everyPageOf = (volumeId: string): IDBKeyRange =>
	IDBKeyRange.bound([volumeId, 0], [volumeId, Infinity]);
