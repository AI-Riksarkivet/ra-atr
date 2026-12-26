/**
 * What this browser keeps of the volumes between visits: the text read on their pages, and the pictures that came
 * from this computer (the others are fetched again from where they are published). Nothing of it leaves the browser.
 */
import type { Size } from '@ra-atr/document';
import type { CatalogResult } from '#lib/api.ts';
import type { ImageDocument } from '#lib/types.ts';

export interface KeptVolume {
	id: string;
	/** Empty for the app's examples until a person names them: they are called what the app calls them. */
	title: string;
	/** Whether its pictures are this computer's, an archive's, or the app's own examples. */
	kind: 'files' | 'archive' | 'examples';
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

const NAME = 'ra-atr';
const VERSION = 2;

/**
 * The stores and their keys. Pictures have stores of their own, where each is written once: Safari drops the file
 * behind a picture when its record is written over, and then refuses every later write that holds that picture.
 */
const STORES: Readonly<Record<string, IDBObjectStoreParameters>> = {
	volumes: { keyPath: 'id' },
	pages: { keyPath: ['volumeId', 'pageNumber'] },
	/** The files themselves, one of several pages by the first of them, and the small pictures of all scans. */
	pictures: {},
	thumbs: {},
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
	static async open(): Promise<Shelf | null> {
		try {
			const request = indexedDB.open(NAME, VERSION);
			request.onupgradeneeded = () => {
				const db = request.result;
				for (const [name, keys] of Object.entries(STORES))
					if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, keys);
			};
			return new Shelf(await answer(request));
		} catch {
			return null;
		}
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

	picture(volumeId: string, number: number): Promise<Blob | undefined> {
		return answer(this.#store('pictures').get([volumeId, number]));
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

	keepVolume(volume: KeptVolume): Promise<void> {
		return this.#write(['volumes'], ([volumes]) => volumes.put(volume));
	}

	keepScans(scans: readonly KeptScan[]): Promise<void> {
		return this.#write(['pages'], ([store]) => {
			for (const scan of scans) store.put(scan);
		});
	}

	/** Keep a file that was opened, by the first of its scans. */
	keepPicture(volumeId: string, number: number, picture: Blob): Promise<void> {
		return this.#write(['pictures'], ([pictures]) => pictures.put(picture, [volumeId, number]));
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

const everyPageOf = (volumeId: string): IDBKeyRange =>
	IDBKeyRange.bound([volumeId, 0], [volumeId, Infinity]);
