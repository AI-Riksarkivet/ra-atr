/**
 * The files of the line models: downloaded once, and kept on this computer.
 *
 * A file is fetched and kept in parts, several at a time. So a download that breaks off goes on with the parts that are
 * missing, and no browser is asked to keep a gigabyte in one piece: Chromium refuses finished bytes over some 500 MB,
 * and WebKit takes minutes over a file of that size and holds it in memory several times meanwhile.
 */
import { note } from './log/note.ts';
import { modelFolder, modelStore, type ModelFolder, type ModelStore } from './model-store.ts';
import { head, Pool, versionTag, type Head } from './reader/download.ts';
import { CUT_OFF, named } from './trouble.ts';

export interface DownloadProgress {
	model: string;
	loaded: number;
	total: number;
	percent: number;
}

/** Bytes of a part. */
export const PART = 32 * 2 ** 20;
/** The parts under way at the same time, of all files that this worker loads: few, so that a slow line finishes some. */
const pool = new Pool(4);
/** How often a part is asked for before the download is given up. */
const TRIES = 4;
/** How long nothing at all may come of a part, in milliseconds, before it is asked for again. */
const SILENCE = 30_000;

/** What stands beside the parts of a file as soon as its download begins: their names, in the order of their bytes. */
interface Index {
	/** Of all parts together. */
	size: number;
	parts: string[];
	/** Until all of them are here. */
	unfinished?: true;
}

const indexOf = (url: string): string => `${url}?parts`;

/** The name a part is kept under. It says all that the bytes depend on, and is never asked for on the network. */
const partOf = ({ url, size, version }: Head, from: number): string =>
	`${url}?bytes=${from}-${Math.min(size, from + PART)}&of=${size}&version=${versionTag(version)}`;

const startsOf = (size: number): number[] =>
	Array.from({ length: Math.ceil(size / PART) }, (_, i) => i * PART);

/** How many bytes the part has that begins at `from`. */
const lengthOf = (size: number, from: number): number => Math.min(PART, size - from);

/** What is kept of a file, if anything is. */
async function indexIn(store: ModelStore, url: string): Promise<Index | null> {
	const kept = await store.get(indexOf(url));
	if (kept) return JSON.parse(new TextDecoder().decode(kept)) as Index;
	if (!(await store.has(url))) return null;
	// An earlier version of the app kept the file whole, under its address: that is its one part from now on.
	const index: Index = { size: 0, parts: [url] };
	await write(store, url, index).catch(() => {});
	return index;
}

const write = (store: ModelStore, url: string, index: Index): Promise<void> =>
	store.put(indexOf(url), new TextEncoder().encode(JSON.stringify(index)));

/**
 * The whole file as it is kept; null when it is not, or when a part of it is gone or damaged: a model that is put
 * together from such parts would be broken at every start.
 */
async function keptFile(store: ModelStore, url: string): Promise<ArrayBuffer | null> {
	const index = await indexIn(store, url);
	if (!index || index.unfinished) return null;
	const { size, parts } = index;
	if (parts.length === 1) {
		const whole = await store.get(parts[0]);
		// Of a file that an earlier version kept, the size is not known.
		return size === 0 || whole?.byteLength === size ? whole : null;
	}
	const bytes = new Uint8Array(size);
	let at = 0;
	for (const name of parts) {
		const part = await store.get(name);
		if (!part || at + part.byteLength > size) return null;
		bytes.set(new Uint8Array(part), at);
		at += part.byteLength;
	}
	return at === size ? bytes.buffer : null;
}

const telling =
	(model: string, onProgress: (p: DownloadProgress) => void): Tell =>
	(loaded, total) =>
		onProgress({
			model,
			loaded,
			total,
			percent: total > 0 ? Math.round((loaded / total) * 100) : 0,
		});

export async function downloadAndCacheModel(
	url: string,
	modelName: string,
	onProgress: (p: DownloadProgress) => void,
	headers: Record<string, string> = {},
): Promise<ArrayBuffer> {
	const tell = telling(modelName, onProgress);
	const store = await modelStore();
	const here = await keptFile(store, url);
	if (here) {
		tell(here.byteLength, here.byteLength);
		return here;
	}
	// Asked without the headers: a file that needs a key says nothing here, and comes in one stream.
	const file = await head(url);
	try {
		if (file.ranges) {
			const bytes = new Uint8Array(file.size);
			await inParts(store, file, together(store, bytes), { headers, tell });
			return bytes.buffer;
		}
	} catch (error) {
		// 200: the server, or something between, gives the whole file whatever part is asked for.
		if (!(error instanceof Refused) || error.status !== 200) throw failed(modelName, error);
	}
	return inOneStream(store, file, headers, tell).catch((error: unknown) => {
		throw failed(modelName, error);
	});
}

/** A file of a model, for whoever wants some of its bytes at a time. */
export interface ModelFile {
	size: number;
	/** Whether it was on this computer before it was asked for. */
	fromCache: boolean;
	read(from: number, to: number): Promise<Uint8Array<ArrayBuffer>>;
	/** The same for whoever cannot wait. Only a worker can do that. */
	readNow(from: number, to: number): Uint8Array<ArrayBuffer>;
}

/**
 * A file in the desktop app's folder, downloaded first if it is not there: of one that is larger than the memory that
 * the computer has for it, only the parts are in memory that are on their way. Null where it cannot be had so: there is
 * no such folder, it has no room, or the server gives no parts.
 */
export async function downloadToFolder(
	url: string,
	modelName: string,
	onProgress: (p: DownloadProgress) => void,
): Promise<ModelFile | null> {
	const folder = await modelFolder();
	if (!folder) return null;
	const tell = telling(modelName, onProgress);
	const here = await indexIn(folder, url);
	if (here && !here.unfinished && (await isWhole(folder, here))) {
		tell(here.size, here.size);
		return { ...inFolder(folder, here), fromCache: true };
	}
	const file = await head(url);
	if (!file.ranges) return null;
	try {
		const index = await inParts(folder, file, onlyKept(folder), { headers: {}, tell });
		return index && { ...inFolder(folder, index), fromCache: false };
	} catch (error) {
		if (error instanceof Refused && error.status === 200) return null;
		throw failed(modelName, error);
	}
}

const isWhole = async (folder: ModelFolder, { size, parts }: Index): Promise<boolean> =>
	(
		await Promise.all(
			startsOf(size).map((from, i) => isThere(folder, parts[i]!, lengthOf(size, from))),
		)
	).every(Boolean);

/** Whether a part has so many bytes: its last one is there, and none after it. */
const isThere = async (folder: ModelFolder, part: string, length: number): Promise<boolean> =>
	(await folder.get(part, length - 1, length + 1))?.byteLength === 1;

function inFolder(folder: ModelFolder, { size, parts }: Index): Omit<ModelFile, 'fromCache'> {
	/** What to ask for, to have the bytes from one place up to another: some of each part that they lie in. */
	const wanted = (from: number, to: number) =>
		startsOf(size).flatMap((start, i) => {
			const [first, end] = [Math.max(from, start), Math.min(to, start + PART)];
			return first < end
				? [{ part: parts[i]!, from: first - start, to: end - start, at: first - from }]
				: [];
		});
	const put = (
		bytes: Uint8Array,
		{ from, to, at }: { from: number; to: number; at: number },
		got: ArrayBuffer | null,
	) => {
		if (got?.byteLength !== to - from) throw new Error('A part of a file of the model is gone');
		bytes.set(new Uint8Array(got), at);
	};
	return {
		size,
		read: async (from, to) => {
			const bytes = new Uint8Array(to - from);
			for (const some of wanted(from, to))
				// oxlint-disable-next-line no-await-in-loop -- all at once, they would be in memory twice
				put(bytes, some, await folder.get(some.part, some.from, some.to));
			return bytes;
		},
		readNow: (from, to) => {
			const bytes = new Uint8Array(to - from);
			for (const some of wanted(from, to))
				put(bytes, some, folder.getNow(some.part, some.from, some.to));
			return bytes;
		},
	};
}

function failed(modelName: string, cause: unknown): Error {
	const error = new Error(`Failed to download ${modelName}: ${(cause as Error).message}`, {
		cause,
	});
	return cause instanceof Refused ? error : named(CUT_OFF, error);
}

/** An answer other than the bytes that were asked for. */
class Refused extends Error {
	constructor(readonly status: number) {
		super(`${status}`);
	}
	/** Whether asking again can help. */
	get passing(): boolean {
		return this.status >= 500 || this.status === 429;
	}
}

type Tell = (loaded: number, total: number) => void;

/** What becomes of a file's parts beside being kept. */
interface Destination {
	/** Take a part that is here already; whether it was, with so many bytes. */
	take(name: string, from: number, length: number): Promise<boolean>;
	/** Where the bytes go of one that is not. */
	roomFor(from: number, length: number): Uint8Array<ArrayBuffer>;
	/** Nothing: a file for which there is no room is not fetched to its end. */
	isOnlyKept: boolean;
}

/** They are put together. */
const together = (store: ModelStore, bytes: Uint8Array<ArrayBuffer>): Destination => ({
	take: async (name, from, length) => {
		const here = await store.get(name);
		if (here?.byteLength !== length) return false;
		bytes.set(new Uint8Array(here), from);
		return true;
	},
	roomFor: (from, length) => bytes.subarray(from, from + length),
	isOnlyKept: false,
});

/** They are let go of. */
const onlyKept = (folder: ModelFolder): Destination => ({
	take: (name, _, length) => isThere(folder, name, length),
	roomFor: (_, length) => new Uint8Array(length),
	isOnlyKept: true,
});

/** Take a file's parts, download those that are not here yet, and keep them. What is kept then, or null. */
async function inParts(
	store: ModelStore,
	file: Head,
	to: Destination,
	{ headers, tell }: { headers: Record<string, string>; tell: Tell },
): Promise<Index | null> {
	const keeper = await keeperOf(store, file);
	const stop = new AbortController();
	let loaded = 0;
	const count = (n: number) => tell((loaded += n), file.size);
	const load = async (from: number) => {
		if (to.isOnlyKept && keeper.isFull) return;
		const length = lengthOf(file.size, from);
		if (await to.take(partOf(file, from), from, length)) return count(length);
		const part = to.roomFor(from, length);
		const { browserCache: cache } = store;
		await fetchPart(file.url, from, part, { headers, count, cache, signal: stop.signal });
		await keeper.keep(from, part);
	};
	try {
		await Promise.all(startsOf(file.size).map((from) => pool.run(() => load(from))));
	} catch (error) {
		// What is here already stays, for the next try.
		stop.abort();
		throw error;
	}
	return keeper.finish();
}

/** Fetch one part into its place, and again when the connection breaks. */
async function fetchPart(
	url: string,
	from: number,
	part: Uint8Array,
	{
		headers,
		count,
		cache,
		signal,
	}: {
		headers: Record<string, string>;
		count: (n: number) => void;
		cache: RequestCache;
		signal: AbortSignal;
	},
): Promise<void> {
	const Range = `bytes=${from}-${from + part.length - 1}`;
	for (let attempt = 1; ; attempt++) {
		let at = 0;
		const silent = new AbortController();
		let timer: ReturnType<typeof setTimeout> | undefined;
		const listen = () => {
			clearTimeout(timer);
			timer = setTimeout(() => silent.abort(new Error('nothing more came')), SILENCE);
		};
		try {
			listen();
			const either = AbortSignal.any([signal, silent.signal]);
			const response = await fetch(url, { headers: { ...headers, Range }, cache, signal: either });
			if (response.status !== 206) throw new Refused(response.status);
			for await (const chunk of chunksOf(response)) {
				part.set(chunk, at);
				at += chunk.length;
				count(chunk.length);
				listen();
			}
			if (at < part.length) throw new Error('the connection broke off');
			return;
		} catch (error) {
			count(-at);
			const hopeless = error instanceof Refused && !error.passing;
			if (signal.aborted || hopeless || attempt === TRIES) throw error;
			await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
		} finally {
			clearTimeout(timer);
		}
	}
}

/** The way with a server that gives no parts. */
async function inOneStream(
	store: ModelStore,
	file: Head,
	headers: Record<string, string>,
	tell: Tell,
): Promise<ArrayBuffer> {
	const response = await fetch(file.url, { headers, cache: store.browserCache });
	if (!response.ok) throw new Refused(response.status);
	const total = Number(response.headers.get('Content-Length') ?? 0);
	let bytes = new Uint8Array(total);
	let loaded = 0;
	for await (const chunk of chunksOf(response)) {
		if (loaded + chunk.length > bytes.length) {
			// No length was given, or it was the length of a compressed transfer.
			const grown = new Uint8Array(Math.max(bytes.length * 2, loaded + chunk.length));
			grown.set(bytes.subarray(0, loaded));
			bytes = grown;
		}
		bytes.set(chunk, loaded);
		loaded += chunk.length;
		tell(loaded, total);
	}
	if (loaded === 0) throw new Error('empty response');
	if (loaded < bytes.length) bytes = bytes.slice(0, loaded);
	await keepWhole(store, { ...file, size: loaded }, bytes);
	return bytes.buffer;
}

async function keepWhole(store: ModelStore, file: Head, bytes: Uint8Array<ArrayBuffer>) {
	const keeper = await keeperOf(store, file);
	for (const from of startsOf(file.size))
		await keeper.keep(from, bytes.subarray(from, from + PART));
	await keeper.finish();
}

async function* chunksOf(response: Response): AsyncGenerator<Uint8Array> {
	const reader = response.body?.getReader();
	while (reader) {
		const { done, value } = await reader.read();
		if (done) return;
		yield value;
	}
}

/**
 * Keeps a file part by part. That it cannot is no fault of the download: the file is then downloaded again next time.
 * What was kept of it until then goes, because the person's own pages need the room.
 */
async function keeperOf(store: ModelStore, file: Head) {
	const parts = startsOf(file.size).map((from) => partOf(file, from));
	const former = await indexIn(store, file.url);
	let full = false;
	const discard = () => remove(store, [indexOf(file.url), ...parts]);
	const unlessFull = async (put: () => Promise<void>): Promise<void> => {
		if (full) return;
		try {
			await put();
		} catch (error) {
			full = true;
			note('warning', 'model.keep', 'A file of a model could not be kept in this browser', {
				error,
			});
			await discard();
		}
	};
	// The parts of another version.
	await remove(store, former?.parts.filter((name) => !parts.includes(name)) ?? []);
	const index = { size: file.size, parts };
	await unlessFull(() => write(store, file.url, { ...index, unfinished: true }));
	return {
		get isFull() {
			return full;
		},
		keep: (from: number, part: Uint8Array<ArrayBuffer>) =>
			unlessFull(() => store.put(partOf(file, from), part)),
		/** What is kept of it now, or null. */
		async finish(): Promise<Index | null> {
			await unlessFull(() => write(store, file.url, index));
			// Again: some parts were on their way when there was no more room.
			if (full) await discard();
			return full ? null : index;
		},
	};
}

async function remove(store: ModelStore, names: readonly string[]): Promise<void> {
	await Promise.all(names.map((name) => store.delete(name)));
}

/** The text of a small file as it is kept, or null. */
export async function keptText(url: string): Promise<string | null> {
	const bytes = await keptFile(await modelStore(), url);
	return bytes && new TextDecoder().decode(bytes);
}

/** Keep a text as if it were the file at that address. */
export async function keepText(url: string, text: string): Promise<void> {
	const bytes = new TextEncoder().encode(text);
	const file = { url, size: bytes.length, ranges: false, version: '' };
	await keepWhole(await modelStore(), file, bytes);
}

/** How many bytes a file has that is kept here whole; null where it is not. */
export async function keptSize(url: string): Promise<number | null> {
	const index = await indexIn(await modelStore(), url);
	return index && !index.unfinished ? index.size : null;
}

/** How much of these files is on this computer: the whole of every one, some of it, or nothing. */
export async function howMuchIsKept(urls: readonly string[]): Promise<'all' | 'some' | 'none'> {
	const store = await modelStore();
	const found = await Promise.all(urls.map((url) => indexIn(store, url)));
	if (found.every((index) => index && !index.unfinished)) return 'all';
	return found.some(Boolean) ? 'some' : 'none';
}

/** How many bytes of these files are on this computer, also of those whose download broke off. */
export async function bytesOf(urls: readonly string[]): Promise<number> {
	const store = await modelStore();
	const sizes = urls.map(async (url) => {
		const index = await indexIn(store, url);
		if (!index) return 0;
		// Of a file that an earlier version kept, the size is not known.
		if (index.size === 0) return (await store.get(url))?.byteLength ?? 0;
		if (!index.unfinished) return index.size;
		const parts = startsOf(index.size).map(async (from, i) =>
			(await store.has(index.parts[i]!)) ? lengthOf(index.size, from) : 0,
		);
		return sumOf(await Promise.all(parts));
	});
	return sumOf(await Promise.all(sizes));
}

const sumOf = (amounts: readonly number[]): number => amounts.reduce((sum, one) => sum + one, 0);

/** Remove files from this computer, and what is here of those whose download broke off. */
export async function forget(urls: readonly string[]): Promise<void> {
	const store = await modelStore();
	await Promise.all(
		urls.map(async (url) => {
			const index = await indexIn(store, url);
			if (index) await remove(store, [...index.parts, indexOf(url)]);
		}),
	);
}
