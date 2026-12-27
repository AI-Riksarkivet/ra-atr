/**
 * ra-atr's own: where a page reader's files come from, and where they are kept on this computer.
 *
 * A browser keeps them whole, in its private file system (download.ts). WebKitGTK, the desktop app's window on Linux,
 * gives a page one gigabyte for all that it keeps, and one model is larger. There they are in the app's own folder, in
 * parts, as the line models' are (model-cache.ts). In both the runtime reads them from the disk piece by piece: beside
 * its own copy there is not always room for another.
 */
import {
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
	download,
	head,
	keptJson,
	openStore,
	type Download,
	type Head,
} from './download';

export interface PackFiles {
	/** Told before the first download: the addresses of all files that the model takes. */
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
	{ keeps, allocate }: { keeps: boolean; allocate: (size: number) => ArrayBuffer },
): Promise<PackFiles> {
	const pool = new Pool(CONNECTIONS);
	const isInFolder = keeps && (await modelFolder()) !== null;
	const store = keeps && !isInFolder ? await openStore(name) : undefined;
	const asUsual: PackFiles = {
		expect: async () => {},
		json: (url) => keptJson(url, store),
		head: (url) => head(url, store),
		get: (file, onBytes) => download(file, { pool, store, allocate, onBytes }),
	};
	return isInFolder ? inFolder(name, asUsual) : asUsual;
}

/** A file that the folder does not take. */
function inMemory(buffer: ArrayBuffer): ModelFile {
	const bytes = new Uint8Array(buffer);
	const some = (from: number, to: number) => bytes.subarray(from, to);
	return { size: bytes.length, fromCache: false, read: async (from, to) => some(from, to), readNow: some };
}

/** What came with the app is not kept a second time. */
const isFetched = (url: string): boolean => /^https?:/.test(url);

function inFolder(name: string, asUsual: PackFiles): PackFiles {
	return {
		async expect(urls) {
			const fetched = urls.filter(isFetched);
			const former = await listOf(name);
			// Those of another version of the model.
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

/** How much of the model that is kept as `name`, and is so many bytes large, is on this computer. */
export async function howMuchOfPack(name: string, size: number): Promise<'all' | 'some' | 'none'> {
	if (await modelFolder()) {
		const files = await listOf(name);
		return files.length > 0 ? howMuchIsKept(files) : 'none';
	}
	const root = await navigator.storage.getDirectory();
	const folder = await root.getDirectoryHandle(name).catch(() => null);
	let files = 0;
	let bytes = 0;
	if (folder)
		for await (const [file, handle] of folder.entries()) {
			files++;
			// One that is still arriving ends in `.part`.
			if (!file.endsWith('.part')) bytes += (await (handle as FileSystemFileHandle).getFile()).size;
		}
	if (bytes > 0.9 * size) return 'all';
	return files > 0 ? 'some' : 'none';
}

/** Remove the model that is kept as `name` from this computer. */
export async function forgetPack(name: string): Promise<void> {
	if (await modelFolder()) return forget([...(await listOf(name)), nameOfList(name)]);
	const root = await navigator.storage.getDirectory();
	await root.removeEntry(name, { recursive: true }).catch(() => {});
}
