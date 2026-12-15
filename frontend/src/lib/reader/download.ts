/**
 * The files of a pack as bytes: all files at once, each large file in parallel HTTP range chunks, and kept in the
 * browser's Cache Storage so that the next visit reads them from disk.
 *
 * - One pool of connections for the whole load (CONNECTIONS); a file larger than one chunk is fetched as
 *   `Range: bytes=a-b` chunks of CHUNK bytes into one buffer. A server that sends no `Accept-Ranges: bytes` or no
 *   `Content-Length`, or answers a range with anything but 206, gets one plain fetch instead.
 * - Kept in the Origin Private File System (OPFS), one file per pack file, named by pack, file, size and version
 *   (a hash of the server's ETag, else its Last-Modified): a file of another size or version on the server is
 *   fetched again, and the other copies of it are deleted. Each visit asks the
 *   server for the size (HEAD, no body); a refused write (quota, full disk) is no error, the file is then simply
 *   not kept and the reason is reported. (Not Cache Storage: Chrome refused to keep its 380 MB and 881 MB
 *   responses in the test container, while it kept the 149 MB one.)
 * - The bytes go to onnxruntime-web as buffers (model and `externalData`), so nothing is downloaded twice.
 */

/** The OPFS folder of the kept files. */
export const STORE_DIR = 'htr-packs';
/** Concurrent HTTP requests of one load, over all files. */
export const CONNECTIONS = 6;
/** Bytes of one range request. */
export const CHUNK = 32 * 2 ** 20;

export interface Download {
	data: Uint8Array<ArrayBuffer>;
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
}

export async function head(url: string): Promise<Head> {
	const absolute = new URL(url, globalThis.location?.href).href;
	const res = await fetch(absolute, { method: 'HEAD' }).catch(() => undefined);
	const size = res?.ok ? Number(res.headers.get('content-length') ?? 0) : 0;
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
const baseName = (file: Head) => new URL(file.url).pathname.split('/').slice(-2).join('__');
const nameOf = (file: Head) =>
	`${baseName(file)}__${file.size}${file.version ? `__${versionTag(file.version)}` : ''}`;

/** The folder of kept files, or undefined where OPFS is missing. */
export async function openStore(): Promise<FileSystemDirectoryHandle | undefined> {
	try {
		const root = await navigator.storage.getDirectory();
		return await root.getDirectoryHandle(STORE_DIR, { create: true });
	} catch {
		return undefined;
	}
}

/** Writes `data` as this file's kept copy (in a worker: a sync access handle); returns an error text or undefined. */
async function keep(
	store: FileSystemDirectoryHandle,
	file: Head,
	data: Uint8Array,
): Promise<string | undefined> {
	const name = nameOf(file);
	try {
		for await (const old of (store as unknown as { keys(): AsyncIterable<string> }).keys())
			if (old.startsWith(`${baseName(file)}__`) && old !== name)
				await store.removeEntry(old).catch(() => undefined);
		const handle = await store.getFileHandle(`${name}.part`, { create: true });
		const access = await (
			handle as unknown as {
				createSyncAccessHandle(): Promise<{
					truncate(n: number): void;
					write(d: Uint8Array, o: { at: number }): number;
					flush(): void;
					close(): void;
				}>;
			}
		).createSyncAccessHandle();
		try {
			access.truncate(0);
			let at = 0;
			while (at < data.byteLength) at += access.write(data.subarray(at, at + 64 * 2 ** 20), { at });
			access.flush();
		} finally {
			access.close();
		}
		// Named for its size only once complete, so that a half-written file is never read as kept.
		await (handle as unknown as { move(name: string): Promise<void> }).move(name);
		return undefined;
	} catch (e) {
		await store.removeEntry(`${name}.part`).catch(() => undefined);
		return `${(e as Error).name}: ${(e as Error).message}`;
	}
}

/** Copies a response's body into `data` from `offset`, `expected` bytes; returns the bytes read. */
async function into(
	res: Response,
	data: Uint8Array,
	offset: number,
	expected: number,
	onBytes: (n: number) => void,
): Promise<number> {
	if (!res.body) throw new Error(`${res.url}: no body`);
	const stream = res.body.getReader();
	let at = offset;
	for (;;) {
		const { done, value } = await stream.read();
		if (done) break;
		if (at + value.byteLength > offset + expected)
			throw new Error(`${res.url} sent more than ${expected} bytes.`);
		data.set(value, at);
		at += value.byteLength;
		onBytes(value.byteLength);
	}
	if (at - offset !== expected)
		throw new Error(`${res.url} ended after ${at - offset} of ${expected} bytes.`);
	return expected;
}

class NoRanges extends Error {}

export interface DownloadOptions {
	pool: Pool;
	store: FileSystemDirectoryHandle | undefined;
	allocate: (size: number) => ArrayBuffer;
	onBytes: (n: number) => void;
	chunk?: number;
}

export async function download(file: Head, options: DownloadOptions): Promise<Download> {
	const started = performance.now();
	const { pool, store, onBytes } = options;
	const chunk = options.chunk ?? CHUNK;
	const done = (
		data: Uint8Array<ArrayBuffer>,
		fromCache: boolean,
		chunks: number,
		kept: boolean,
		keepError?: string,
	): Download => ({
		data,
		fromCache,
		chunks,
		kept,
		keepError,
		cacheError,
		seconds: (performance.now() - started) / 1000,
	});
	let cacheError: string | undefined;

	if (store && file.size > 0) {
		const kept = await store
			.getFileHandle(nameOf(file))
			.then((h) => h.getFile())
			.catch(() => undefined);
		if (kept && kept.size === file.size) {
			const data = new Uint8Array(options.allocate(file.size), 0, file.size);
			let counted = 0;
			try {
				await into(new Response(kept.stream()), data, 0, file.size, (n) => {
					counted += n;
					onBytes(n);
				});
				return done(data, true, 0, true);
			} catch (e) {
				// Fetched again below. Deleted only when its bytes are wrong (short or long): a read refused for
				// another reason (NotReadableError, a busy file) leaves the copy for the next visit.
				onBytes(-counted);
				cacheError = `${(e as Error).name}: ${(e as Error).message}`.slice(0, 200);
				if (/ended after|sent more than/.test(cacheError))
					await store.removeEntry(nameOf(file)).catch(() => undefined);
			}
		}
	}

	let data: Uint8Array<ArrayBuffer> | undefined;
	let chunks = 0;
	if (file.ranges && file.size > chunk) {
		data = new Uint8Array(options.allocate(file.size), 0, file.size);
		const target = data;
		const parts: [number, number][] = [];
		for (let a = 0; a < file.size; a += chunk) parts.push([a, Math.min(file.size, a + chunk) - 1]);
		let counted = 0;
		const count = (n: number) => {
			counted += n;
			onBytes(n);
		};
		let refused = false;
		// Settled, not raced: no chunk may still be writing when the fallback starts.
		const settled = await Promise.allSettled(
			parts.map(([a, b]) =>
				pool.run(async () => {
					if (refused) return;
					const res = await fetch(file.url, { headers: { Range: `bytes=${a}-${b}` } });
					if (res.status !== 206) {
						refused = true;
						await res.body?.cancel();
						throw new NoRanges(`${file.url}: a range was answered with ${res.status}`);
					}
					await into(res, target, a, b - a + 1, count);
				}),
			),
		);
		const failed = settled.find((s): s is PromiseRejectedResult => s.status === 'rejected');
		if (failed && !(failed.reason instanceof NoRanges)) throw failed.reason;
		if (refused) {
			onBytes(-counted);
			data = undefined;
		} else chunks = parts.length;
	}
	if (!data) {
		data = await pool.run(async () => {
			const res = await fetch(file.url);
			if (!res.ok) throw new Error(`Could not load ${file.url} (${res.status} ${res.statusText}).`);
			const length = Number(res.headers.get('content-length') ?? 0);
			if (length > 0) {
				const bytes = new Uint8Array(options.allocate(length), 0, length);
				await into(res, bytes, 0, length, onBytes);
				return bytes;
			}
			const bytes = new Uint8Array(await res.arrayBuffer());
			onBytes(bytes.byteLength);
			return bytes;
		});
	}

	let keepError: string | undefined;
	if (store && file.size > 0 && data.byteLength === file.size) keepError = await keep(store, file, data);
	return done(data, false, chunks, Boolean(store) && !keepError, keepError);
}
