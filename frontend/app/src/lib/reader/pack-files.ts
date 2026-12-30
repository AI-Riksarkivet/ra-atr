/**
 * ra-atr's own: where a page reader's files come from, and where they are kept on this computer.
 *
 * A browser keeps them whole, in its private file system (download.ts). WebKitGTK, the desktop app's window on Linux,
 * gives a page one gigabyte for all that it keeps, and one model is larger. There they are in the app's own folder, in
 * parts, as the line models' are (model-cache.ts). In both the runtime reads them from the disk piece by piece: beside
 * its own copy there is not always room for another.
 */
import {
	bytesOf,
	downloadAndCacheModel,
	downloadToFolder,
	forget,
	howMuchIsKept,
	keepText,
	keptSize,
	keptText,
	type ModelFile,
} from '../model-cache';
import { modelFolder } from '../model-store';
import {
	CONNECTIONS,
	Pool,
	STORE_DIR,
	cameFrom,
	download,
	head,
	keptJson,
	openStore,
	type Download,
	type Head,
} from './download';
import { PACKS, type InitializeOptions } from './types';

/** What says where the files of a model are fetched from. */
export type Addresses = Pick<
	InitializeOptions,
	'modelBase' | 'packFolders' | 'tokenizerBase' | 'own'
>;

/** What came with the app is not kept a second time. */
const isFetched = (url: string): boolean =>
	/^https?:/.test(url) && new URL(url).origin !== globalThis.location?.origin;

const folderOf = (url: string): string => new URL('.', url).href;

/** The folders that this version of a model has files in. Another version has others: they are named for it. */
function foldersOf({ modelBase, packFolders, tokenizerBase, own }: Addresses): Set<string> {
	const packs = PACKS.map(({ name }) => `${modelBase}${packFolders?.[name] ?? name}/`);
	const files = Object.values(own?.files ?? {}).flatMap((graph) => Object.values(graph));
	return new Set([...packs, tokenizerBase, ...files].filter(isFetched).map(folderOf));
}

export interface PackFiles {
	/**
	 * Told before the first download: the addresses of all files that the model takes. Those of another version of it
	 * make room.
	 */
	expect(urls: readonly string[]): Promise<void>;
	json(url: string): Promise<object>;
	/** What is known of a file before its bytes are fetched. */
	head(url: string): Promise<Head>;
	/** It, from this computer if it is here; `onBytes` is told how many bytes have come since the last time. */
	get(file: Head, onBytes: (n: number) => void): Promise<Download>;
}

/** The files of the model that is kept as `name`; with `keeps` off, they are fetched each time. */
export async function packFiles(
	name = STORE_DIR,
	how: { keeps: boolean; allocate: (size: number) => ArrayBuffer; from: Addresses },
): Promise<PackFiles> {
	const { keeps, allocate, from } = how;
	const pool = new Pool(CONNECTIONS);
	const isInFolder = keeps && (await modelFolder()) !== null;
	const store = keeps && !isInFolder ? await openStore(name) : undefined;
	const asUsual: PackFiles = {
		async expect() {
			if (!store) return;
			const folders = foldersOf(from);
			for (const file of await namesIn(store))
				if (cameFrom(file, folders) === false) await store.removeEntry(file).catch(() => undefined);
		},
		json: (url) => keptJson(url, store),
		head: (url) => head(url, store),
		get: (file, onBytes) =>
			download(file, {
				pool,
				allocate,
				onBytes,
				// The browser may have the app's own file of an earlier version of the app.
				...(isFetched(file.url) ? { store } : { store: undefined, cache: 'no-cache' }),
			}),
	};
	return isInFolder ? inFolder(name, asUsual) : asUsual;
}

/** Listed first, for a folder that changes meanwhile may leave some out. */
const namesIn = (store: FileSystemDirectoryHandle): Promise<string[]> =>
	Array.fromAsync((store as unknown as { keys(): AsyncIterable<string> }).keys());

/** A file that the folder does not take. */
function inMemory(buffer: ArrayBuffer): ModelFile {
	const bytes = new Uint8Array(buffer);
	const some = (from: number, to: number) => bytes.subarray(from, to);
	return { size: bytes.length, fromCache: false, read: async (from, to) => some(from, to), readNow: some };
}

function inFolder(name: string, asUsual: PackFiles): PackFiles {
	return {
		async expect(urls) {
			const fetched = urls.filter(isFetched);
			const former = await listOf(name);
			await forget(former.filter((url) => !fetched.includes(url)));
			await keepText(nameOfList(name), JSON.stringify(fetched));
		},
		async json(url) {
			const kept = await keptText(url);
			if (kept) return JSON.parse(kept) as object;
			const json = await asUsual.json(url);
			await keepText(url, JSON.stringify(json));
			return json;
		},
		async head(url) {
			const size = isFetched(url) && (await keptSize(url));
			return size ? { url, size, ranges: false, version: '' } : asUsual.head(url);
		},
		async get(file, onBytes) {
			const { url } = file;
			if (!isFetched(url)) return asUsual.get(file, onBytes);
			const started = performance.now();
			let before = 0;
			const count = ({ loaded }: { loaded: number }) => {
				onBytes(loaded - before);
				before = loaded;
			};
			const { size, read, readNow, fromCache } =
				(await downloadToFolder(url, name, count)) ??
				inMemory(await downloadAndCacheModel(url, name, count));
			const kept = (await keptSize(url)) !== null;
			return {
				size,
				read: (from = 0, to = size) => read(from, to),
				readNow: (from = 0, to = size) => readNow(from, to),
				fromCache,
				chunks: 0,
				kept,
				keepError: kept ? undefined : 'The folder has no room for it.',
				seconds: (performance.now() - started) / 1000,
			};
		},
	};
}

/** The folder knows its files by their addresses only, so what belongs to a model is written down beside them. */
const nameOfList = (name: string): string => `https://ra-atr/${name}`;

const listOf = async (name: string): Promise<string[]> =>
	JSON.parse((await keptText(nameOfList(name))) ?? '[]') as string[];

/** How much of a model is on this computer; `former`: only files of another version of it, which are of no use here. */
export type HowMuch = 'all' | 'some' | 'former' | 'none';

/** How much of the model that is kept as `name`, comes from there and is so many bytes large, is on this computer. */
export async function howMuchOfPack(name: string, size: number, from: Addresses): Promise<HowMuch> {
	const folders = foldersOf(from);
	if (await modelFolder()) {
		const files = await listOf(name);
		const much = files.length > 0 ? await howMuchIsKept(files) : 'none';
		return much === 'none' || files.some((url) => folders.has(folderOf(url))) ? much : 'former';
	}
	const root = await navigator.storage.getDirectory();
	const folder = await root.getDirectoryHandle(name).catch(() => null);
	let files = 0;
	let formerFiles = 0;
	let bytes = 0;
	if (folder)
		for await (const [file, handle] of folder.entries()) {
			if (cameFrom(file, folders) === false) {
				formerFiles++;
				continue;
			}
			files++;
			// One that is still arriving ends in `.part`.
			if (!file.endsWith('.part')) bytes += (await (handle as FileSystemFileHandle).getFile()).size;
		}
	if (bytes > 0.9 * size) return 'all';
	if (files > 0) return 'some';
	return formerFiles > 0 ? 'former' : 'none';
}

/** How many bytes of this computer the model takes that is kept as `name`, with what is left of another version of it. */
export async function bytesOfPack(name: string): Promise<number> {
	if (await modelFolder()) return bytesOf(await listOf(name));
	const root = await navigator.storage.getDirectory();
	const folder = await root.getDirectoryHandle(name).catch(() => null);
	let bytes = 0;
	if (folder)
		for await (const [, handle] of folder.entries())
			bytes += (await (handle as FileSystemFileHandle).getFile()).size;
	return bytes;
}

/** Remove the model that is kept as `name` from this computer. */
export async function forgetPack(name: string): Promise<void> {
	if (await modelFolder()) return forget([...(await listOf(name)), nameOfList(name)]);
	const root = await navigator.storage.getDirectory();
	await root.removeEntry(name, { recursive: true }).catch(() => {});
}
