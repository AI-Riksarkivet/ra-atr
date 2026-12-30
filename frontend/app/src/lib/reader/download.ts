/**
 * The files of a pack as bytes: all files at once, each large file in parallel HTTP range chunks, and kept in the
 * browser's private file system so that the next visit reads them from disk.
 *
 * - One pool of connections for the whole load (CONNECTIONS); a file larger than one chunk is fetched as
 *   `Range: bytes=a-b` chunks of CHUNK bytes. A server that sends no `Accept-Ranges: bytes` or no `Content-Length`, or
 *   answers a range with anything but 206, gets one plain fetch instead.
 *   ra-atr: the chunks go to the disk as they come, each to its place, and whoever wants some of a file's bytes reads
 *   those: a model's largest file has close to a gigabyte, which not every computer has to spare. They are held in
 *   memory where nothing can be kept. What had come when a download broke off stays there, with a record of how far each
 *   chunk is (`recordIn`), and the next download of the same file asks for the rest only.
 * - Kept in the Origin Private File System (OPFS), one file per pack file, named by pack, file, size and version
 *   (a hash of the server's ETag, else its Last-Modified): a file of another size or version on the server is
 *   fetched again, and the other copies of it are deleted. Each visit asks the
 *   server for the size (HEAD, no body); a refused write (quota, full disk) is no error, the file is then simply
 *   not kept and the reason is reported. (Not Cache Storage: Chrome refused to keep its 380 MB and 881 MB
 *   responses in the test container, while it kept the 149 MB one.)
 *   ra-atr: the name also has a hash of the address. The addresses that are not on this site are pinned to a revision,
 *   so what is kept of one is right for good, and is taken when the server does not answer.
 * - The bytes go to onnxruntime-web as buffers (model and `externalData`), so nothing is downloaded twice.
 */

/** The OPFS folder of the kept files, unless a model has one of its own. */
export const STORE_DIR = 'htr-packs';
/** Concurrent HTTP requests of one load, over all files. */
export const CONNECTIONS = 6;
/** Bytes of one range request. */
export const CHUNK = 32 * 2 ** 20;

export interface Download {
	/** ra-atr: in bytes. */
	size: number;
	/**
	 * ra-atr: its bytes, or those from `from` up to `to`. Of a file that is kept they are read anew each time; of another
	 * one they are those that are in memory.
	 */
	read(from?: number, to?: number): Promise<Uint8Array<ArrayBuffer>>;
	/** ra-atr: the same for whoever cannot wait. Only a worker can do that. */
	readNow(from?: number, to?: number): Uint8Array<ArrayBuffer>;
	fromCache: boolean;
	/** Range requests used (0: one plain request, or read from the cache). */
	chunks: number;
	/** Whether the file is kept now (false: the write was refused, or keeping is off). */
	kept: boolean;
	/** Why the file could not be kept. */
	keepError?: string | undefined;
	/** Why the kept copy could not be read, when there was one and the file was fetched again. */
	cacheError?: string | undefined;
	seconds: number;
}

/** At most `size` tasks at a time. */
export class Pool {
	#free: number;
	#waiting: (() => void)[] = [];
	constructor(size: number) {
		this.#free = size;
	}
	async run<T>(task: () => Promise<T>): Promise<T> {
		if (this.#free > 0) this.#free--;
		else await new Promise<void>((resolve) => this.#waiting.push(resolve));
		try {
			return await task();
		} finally {
			const next = this.#waiting.shift();
			if (next) next();
			else this.#free++;
		}
	}
}

/** What the server says of a file before its bytes are fetched. */
export interface Head {
	url: string;
	size: number;
	ranges: boolean;
	/** The server's version of the file: ETag, else Last-Modified ('' when it sends neither). */
	version: string;
	/** ra-atr: the name of the copy that is kept of it, where the server says nothing of the file. */
	keptAs?: string;
}

/** ra-atr: how long a server may take to say something of a file that is kept here already, in milliseconds. */
const PATIENCE = 5000;

/** ra-atr: with a `store`, a whole copy in it stands in for a server that does not answer. */
export async function head(url: string, store?: FileSystemDirectoryHandle): Promise<Head> {
	const absolute = new URL(url, globalThis.location?.href).href;
	const copy = store && (await copyOf(absolute, store));
	// ra-atr: a closed network may drop a request without a word.
	const signal = copy ? AbortSignal.timeout(PATIENCE) : undefined;
	const res = await fetch(absolute, { method: 'HEAD', signal }).catch(() => undefined);
	const size = res?.ok ? Number(res.headers.get('content-length') ?? 0) : 0;
	if (copy && !size)
		return { url: absolute, size: copy.file.size, ranges: false, version: '', keptAs: copy.name };
	return {
		url: absolute,
		size,
		ranges: res?.ok === true && size > 0 && res.headers.get('accept-ranges') === 'bytes',
		version: (res?.ok && (res.headers.get('etag') ?? res.headers.get('last-modified'))) || '',
	};
}

/** A short, file-name-safe hash of a version string (FNV-1a, 32 bits, hex). */
export function versionTag(version: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < version.length; i++) h = Math.imul(h ^ version.charCodeAt(i), 0x01000193);
	return (h >>> 0).toString(16).padStart(8, '0');
}

/** pack/file of an address .../<pack>/<file>, as one OPFS file name. */
const baseName = (file: Pick<Head, 'url'>) => new URL(file.url).pathname.split('/').slice(-2).join('__');
/** ra-atr: upstream's name, under which earlier versions of the app kept a file. */
const formerNameOf = (file: Head) =>
	`${baseName(file)}__${file.size}${file.version ? `__${versionTag(file.version)}` : ''}`;
/** ra-atr: the size, the version and the address, each in a place of its own. */
const nameOf = (file: Head) =>
	`${baseName(file)}__${file.size}__${versionTag(file.version)}__${versionTag(file.url)}`;

/**
 * ra-atr: whether what is kept under a name came from one of these folders; undefined where the name does not say it, as
 * upstream's does not.
 */
export function cameFrom(name: string, folders: ReadonlySet<string>): boolean | undefined {
	const parts = name.replace(/\.part$/, '').split('__');
	if (parts.length !== 5) return undefined;
	const [, file, , , address] = parts;
	return [...folders].some((folder) => versionTag(`${folder}${file}`) === address);
}

/**
 * ra-atr: the whole copy that is kept of the file at an address, whatever the server says of it. None of a file of this
 * site: its address stays the same when the file changes.
 */
async function copyOf(
	url: string,
	store: FileSystemDirectoryHandle,
): Promise<{ name: string; file: File } | undefined> {
	if (new URL(url).origin === globalThis.location?.origin) return undefined;
	const start = `${baseName({ url })}__`;
	try {
		for await (const name of (store as unknown as { keys(): AsyncIterable<string> }).keys()) {
			if (!name.startsWith(start) || !name.endsWith(`__${versionTag(url)}`)) continue;
			const file = await (await store.getFileHandle(name)).getFile();
			if (file.size === Number(name.slice(start.length).split('__')[0])) return { name, file };
		}
	} catch {
		// Nothing can be read there.
	}
	return undefined;
}

/**
 * ra-atr: a small JSON file, such as the tokenizer's: the copy that is kept, else from the server, and then kept. The
 * server is not asked for its size, which it gives of the file as it is sent: packed.
 */
export async function keptJson(url: string, store?: FileSystemDirectoryHandle): Promise<object> {
	const absolute = new URL(url, globalThis.location?.href).href;
	const copy = store && (await copyOf(absolute, store));
	const text = await copy?.file.text().catch(() => undefined);
	if (text) return JSON.parse(text) as object;
	const res = await fetch(absolute);
	if (!res.ok) throw new Error(`Could not load ${absolute} (${res.status}).`);
	const data = new Uint8Array(await res.arrayBuffer());
	// Parsed first: what is no JSON is not kept.
	const json = JSON.parse(new TextDecoder().decode(data)) as object;
	const file = { url: absolute, size: data.byteLength, ranges: false, version: '' };
	// What cannot be kept is fetched again next time.
	if (store) await keep(store, file, data).catch(() => undefined);
	return json;
}

/** The folder of kept files, or undefined where OPFS is missing. */
export async function openStore(folder = STORE_DIR): Promise<FileSystemDirectoryHandle | undefined> {
	try {
		const root = await navigator.storage.getDirectory();
		return await root.getDirectoryHandle(folder, { create: true });
	} catch {
		return undefined;
	}
}

/** ra-atr: gives a kept file another name; one that cannot be moved keeps its own. */
const rename = (store: FileSystemDirectoryHandle, from: string, to: string): Promise<void> =>
	store
		.getFileHandle(from)
		.then((h) => (h as unknown as { move(name: string): Promise<void> }).move(to))
		.catch(() => undefined);

/** ra-atr: where the bytes of a download go as they come, in any order. */
interface Target {
	/** How many bytes of the chunk that begins there have come in an earlier download. */
	had(at: number): number;
	write(bytes: Uint8Array, at: number): void;
	/** So many bytes of the chunk that begins at `from` are written: from time to time, that is noted. */
	wrote(from: number, bytes: number): void;
	/** All of them have come. */
	finish(): Promise<Blob | Uint8Array<ArrayBuffer>>;
	/** They will not come. */
	abandon(): Promise<void>;
	/** The rest will not come now, but maybe another time. */
	pause(): Promise<void>;
}

/** ra-atr: the folder does not take a file. */
class NotKept extends Error {
	constructor(cause: unknown) {
		const { name, message } = cause as Error;
		super(`${name}: ${message}`, { cause });
	}
}

/** ra-atr: so many bytes of a chunk are written before that is noted: what a tab that is closed meanwhile loses of each. */
const NOTED = 4 * 2 ** 20;
/** ra-atr: with what a record begins. Raised when it is written in another way. */
const RECORD = 20261230;

/**
 * ra-atr: how much of each chunk of a file has come. It stands behind the file's own bytes for as long as that is
 * arriving, in the same file, so that neither can be there without the other: what a record of ours is, the length of a
 * chunk, and of each chunk the bytes that are there from its beginning on.
 */
function recordIn(access: Access, size: number, chunk: number) {
	const record = new Float64Array(2 + Math.ceil(size / chunk));
	const bytes = new Uint8Array(record.buffer);
	const isWhole =
		access.getSize() === size + bytes.byteLength &&
		access.read(bytes, { at: size }) === bytes.byteLength &&
		record[0] === RECORD &&
		record[1] === chunk &&
		record.subarray(2).every((had, i) => had >= 0 && had <= Math.min(chunk, size - i * chunk));
	if (!isWhole) {
		record.fill(0);
		record.set([RECORD, chunk]);
		access.truncate(0);
	}
	/** Never before what it tells of is on the disk. */
	const save = () => {
		access.flush();
		if (access.write(bytes, { at: size }) < bytes.byteLength) throw new Error('The disk is full');
	};
	// As long as it will be: without the room it is refused now, before anything is fetched.
	access.truncate(size + bytes.byteLength);
	if (!isWhole) save();
	const saved = record.slice();
	return {
		had: (at: number) => record[2 + at / chunk]!,
		wrote(from: number, count: number) {
			const i = 2 + from / chunk;
			record[i] = count;
			if (count - saved[i]! < NOTED && count < Math.min(chunk, size - from)) return;
			save();
			saved.set(record);
		},
		save,
	};
}

/**
 * The file's kept copy (in a worker: written with a sync access handle), in the place of those of other versions.
 * ra-atr: with the length of a chunk, it goes on with what an earlier download has left.
 */
async function onDisk(
	store: FileSystemDirectoryHandle,
	file: Head,
	chunk?: number,
): Promise<Target> {
	const name = nameOf(file);
	const arriving = `${name}.part`;
	const orNotKept = (e: unknown): never => {
		throw new NotKept(e);
	};
	const open = async () => {
		for await (const old of (store as unknown as { keys(): AsyncIterable<string> }).keys())
			if (old.startsWith(`${baseName(file)}__`) && old !== name && old !== arriving)
				await store.removeEntry(old).catch(() => undefined);
		const handle = await store.getFileHandle(arriving, { create: true });
		return { handle, access: await (handle as unknown as WithAccess).createSyncAccessHandle() };
	};
	const { handle, access } = await open().catch(orNotKept);
	const abandon = async () => {
		// Closing it twice is no fault.
		access.close();
		await store.removeEntry(arriving).catch(() => undefined);
	};
	let record: ReturnType<typeof recordIn> | undefined;
	try {
		// Without a version there is no telling whether it is the same file still.
		if (!file.version || !chunk) access.truncate(0);
		if (chunk) record = recordIn(access, file.size, chunk);
		else access.truncate(file.size);
	} catch (e) {
		await abandon();
		throw new NotKept(e);
	}
	return {
		had: (at) => record?.had(at) ?? 0,
		wrote(from, bytes) {
			try {
				record?.wrote(from, bytes);
			} catch (e) {
				throw new NotKept(e);
			}
		},
		async pause() {
			try {
				record?.save();
				access.close();
			} catch {
				await abandon();
			}
		},
		write(bytes, at) {
			try {
				const written = access.write(bytes, { at });
				if (written < bytes.byteLength) throw new Error(`${written} of ${bytes.byteLength} bytes were taken`);
			} catch (e) {
				throw new NotKept(e);
			}
		},
		async finish() {
			try {
				access.truncate(file.size);
				access.flush();
				access.close();
				// Named for its size only once complete, so that a half-written file is never read as kept.
				await (handle as unknown as WithAccess).move(name);
				return await (await store.getFileHandle(name)).getFile();
			} catch (e) {
				await abandon();
				throw new NotKept(e);
			}
		},
		abandon,
	};
}

/** What TypeScript does not know of a file handle yet. */
interface Access {
	getSize(): number;
	truncate(n: number): void;
	read(d: Uint8Array, o: { at: number }): number;
	write(d: Uint8Array, o: { at: number }): number;
	flush(): void;
	close(): void;
}
interface WithAccess {
	createSyncAccessHandle(): Promise<Access>;
	move(name: string): Promise<void>;
}

/** ra-atr: for what cannot be kept. */
function inMemory(size: number, allocate: (size: number) => ArrayBuffer): Target {
	const data = new Uint8Array(allocate(size), 0, size);
	return {
		had: () => 0,
		write: (bytes, at) => data.set(bytes, at),
		wrote() {},
		finish: async () => data,
		abandon: async () => {},
		pause: async () => {},
	};
}

/** Writes `data` as this file's kept copy; rejects with `NotKept`. */
async function keep(store: FileSystemDirectoryHandle, file: Head, data: Uint8Array): Promise<void> {
	const target = await onDisk(store, file);
	try {
		target.write(data, 0);
	} catch (e) {
		await target.abandon();
		throw e;
	}
	await target.finish();
}

/** Copies a response's body to its place from `offset` on, `expected` bytes. */
async function into(
	res: Response,
	{ write }: Pick<Target, 'write'>,
	offset: number,
	expected: number,
	onBytes: (n: number) => void,
): Promise<void> {
	if (!res.body) throw new Error(`${res.url}: no body`);
	const stream = res.body.getReader();
	let at = offset;
	for (;;) {
		const { done, value } = await stream.read();
		if (done) break;
		if (at + value.byteLength > offset + expected)
			throw new Error(`${res.url} sent more than ${expected} bytes.`);
		write(value, at);
		at += value.byteLength;
		onBytes(value.byteLength);
	}
	if (at - offset !== expected)
		throw new Error(`${res.url} ended after ${at - offset} of ${expected} bytes.`);
}

class NoRanges extends Error {}

export interface DownloadOptions {
	pool: Pool;
	store: FileSystemDirectoryHandle | undefined;
	allocate: (size: number) => ArrayBuffer;
	onBytes: (n: number) => void;
	chunk?: number;
	/** ra-atr: how the browser's own cache is asked for what is not kept here; unset: as usual. */
	cache?: RequestCache;
}

/** ra-atr: the chunks of a file to where they belong; how many there were, or null where the server gives no ranges. */
async function inChunks(
	file: Head,
	target: Target,
	chunk: number,
	cache: RequestCache,
	{ pool, onBytes }: Pick<DownloadOptions, 'pool' | 'onBytes'>,
): Promise<number | null> {
	const parts: [number, number][] = [];
	for (let a = 0; a < file.size; a += chunk) parts.push([a, Math.min(file.size, a + chunk) - 1]);
	let counted = 0;
	const count = (n: number) => {
		counted += n;
		onBytes(n);
	};
	const had = parts.map(([a]) => target.had(a));
	const before = had.reduce((sum, n) => sum + n, 0);
	if (before > 0) count(before);
	let isOver = false;
	// Settled, not raced: no chunk may still be writing when the fallback starts.
	const settled = await Promise.allSettled(
		parts.map(([a, b], i) =>
			pool.run(async () => {
				const from = a + had[i]!;
				if (isOver || from > b) return;
				try {
					const res = await fetch(file.url, { headers: { Range: `bytes=${from}-${b}` }, cache });
					if (res.status !== 206) {
						await res.body?.cancel();
						throw new NoRanges(`${file.url}: a range was answered with ${res.status}`);
					}
					let at = from;
					const told = (n: number) => {
						at += n;
						target.wrote(a, at - a);
						count(n);
					};
					await into(res, target, from, b - from + 1, told);
				} catch (e) {
					isOver = true;
					throw e;
				}
			}),
		),
	);
	const failures = settled.flatMap((s) => (s.status === 'rejected' ? [s.reason as unknown] : []));
	if (failures.length === 0) return parts.length;
	onBytes(-counted);
	const failed = failures.find((e) => !(e instanceof NoRanges));
	// A server that cannot be reached, or stops in the middle, gives the rest another time.
	const isCutOff = !failures.some((e) => e instanceof NoRanges || e instanceof NotKept);
	await (isCutOff ? target.pause() : target.abandon());
	if (failed) throw failed;
	return null;
}

/** Known in workers only. */
declare const FileReaderSync: new () => { readAsArrayBuffer(blob: Blob): ArrayBuffer };

export async function download(file: Head, options: DownloadOptions): Promise<Download> {
	const started = performance.now();
	const { pool, store, allocate, onBytes } = options;
	const chunk = options.chunk ?? CHUNK;
	let cacheError: string | undefined;
	const done = (
		source: Blob | Uint8Array<ArrayBuffer>,
		{ keepError, ...how }: Pick<Download, 'fromCache' | 'chunks' | 'kept' | 'keepError'>,
	): Download => ({
		...how,
		size: source instanceof Blob ? source.size : source.byteLength,
		read: async (from = 0, to) =>
			source instanceof Blob
				? new Uint8Array(await source.slice(from, to).arrayBuffer())
				: source.subarray(from, to),
		readNow: (from = 0, to) =>
			source instanceof Blob
				? new Uint8Array(new FileReaderSync().readAsArrayBuffer(source.slice(from, to)))
				: source.subarray(from, to),
		keepError,
		cacheError,
		seconds: (performance.now() - started) / 1000,
	});

	if (store && file.size > 0) {
		// ra-atr: by the name that it has now, or had in an earlier version of the app.
		let keptAs = file.keptAs ?? nameOf(file);
		const open = () =>
			store
				.getFileHandle(keptAs)
				.then((h) => h.getFile())
				.catch(() => undefined);
		let kept = await open();
		if (!kept && !file.keptAs) {
			keptAs = formerNameOf(file);
			kept = await open();
		}
		if (kept?.size === file.size) {
			try {
				// ra-atr: a byte of it, for a read may be refused (NotReadableError, a busy file).
				await kept.slice(-1).arrayBuffer();
				// ra-atr: from now on it is found without an answer from the server, too.
				if (keptAs === formerNameOf(file)) {
					await rename(store, keptAs, nameOf(file));
					keptAs = nameOf(file);
					kept = (await open()) ?? kept;
				}
				onBytes(file.size);
				return done(kept, { fromCache: true, chunks: 0, kept: true });
			} catch (e) {
				// Fetched again below; the copy is left for the next visit.
				cacheError = `${(e as Error).name}: ${(e as Error).message}`.slice(0, 200);
			}
		}
	}

	// What is kept here is not kept in the browser's own cache as well, where it would push out what other pages keep.
	const cache = store ? 'no-store' : (options.cache ?? 'default');
	let keepError: string | undefined;
	if (file.ranges && file.size > chunk) {
		const ways = [() => inMemory(file.size, allocate)] as (() => Target | Promise<Target>)[];
		if (store) ways.unshift(() => onDisk(store, file, chunk));
		for (const way of ways) {
			try {
				const target = await way();
				const chunks = await inChunks(file, target, chunk, cache, { pool, onBytes });
				if (chunks === null) break;
				const source = await target.finish().catch((e: unknown) => {
					// It is fetched once more, and told of then.
					onBytes(-file.size);
					throw e;
				});
				return done(source, { fromCache: false, chunks, kept: source instanceof Blob, keepError });
			} catch (e) {
				if (!(e instanceof NotKept)) throw e;
				keepError = e.message;
			}
		}
	}
	const data = await pool.run(async () => {
		const res = await fetch(file.url, { cache });
		if (!res.ok) throw new Error(`Could not load ${file.url} (${res.status} ${res.statusText}).`);
		const length = Number(res.headers.get('content-length') ?? 0);
		if (length > 0) {
			const bytes = new Uint8Array(allocate(length), 0, length);
			await into(res, { write: (some, at) => bytes.set(some, at) }, 0, length, onBytes);
			return bytes;
		}
		const bytes = new Uint8Array(await res.arrayBuffer());
		onBytes(bytes.byteLength);
		return bytes;
	});
	if (!store || file.size === 0 || data.byteLength !== file.size)
		return done(data, { fromCache: false, chunks: 0, kept: false });
	keepError = await keep(store, file, data).then(
		() => undefined,
		(e: Error) => e.message,
	);
	return done(data, { fromCache: false, chunks: 0, kept: !keepError, keepError });
}
