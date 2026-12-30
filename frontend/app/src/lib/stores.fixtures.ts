/** Stand-ins for the places in which the files of the models are kept on a computer. */

/** One of the browser's private files. It can be read for as long as it is there under this name. */
class PrivateFile extends File {
	#read: () => void;
	constructor(bytes: BlobPart, name: string, read: () => void) {
		super([bytes], name);
		this.#read = read;
	}
	override slice(from?: number, to?: number): Blob {
		const part = super.slice(from, to);
		const all = part.arrayBuffer.bind(part);
		part.arrayBuffer = async () => {
			this.#read();
			return all();
		};
		return part;
	}
}

/** A folder of the browser's private files, as far as the app uses one. */
export class PrivateFolder {
	files = new Map<string, Uint8Array<ArrayBuffer>>();
	/** The most bytes that a file may have; with `later`, more are refused only when they are written. */
	room = { most: Infinity, later: false };
	/** A file cannot be given another name. */
	isFixed = false;
	/** Names of the files that cannot be read. */
	unreadable = new Set<string>();
	/** Names of the files that are being written: nobody else gets at them meanwhile. */
	#busy = new Set<string>();
	#mayTouch(name: string): void {
		if (this.#busy.has(name))
			throw new DOMException('It is being written', 'NoModificationAllowedError');
	}
	async *keys(): AsyncGenerator<string> {
		yield* this.files.keys();
	}
	async *entries() {
		for (const name of this.files.keys()) yield [name, await this.getFileHandle(name)] as const;
	}
	async removeEntry(name: string): Promise<void> {
		this.#mayTouch(name);
		this.files.delete(name);
	}
	async getFileHandle(name: string, { create = false } = {}) {
		const { files } = this;
		if (!files.has(name)) {
			if (!create) throw new DOMException('Not there', 'NotFoundError');
			files.set(name, new Uint8Array());
		}
		return {
			getFile: async () =>
				new PrivateFile(files.get(name)!, name, () => {
					if (!files.has(name) || this.unreadable.has(name))
						throw new DOMException('It cannot be read', 'NotReadableError');
				}),
			createSyncAccessHandle: async () => {
				this.#mayTouch(name);
				this.#busy.add(name);
				return this.#access(name);
			},
			move: async (to: string) => {
				this.#mayTouch(name);
				if (this.isFixed) throw new DOMException('It stays', 'InvalidStateError');
				files.set(to, files.get(name)!);
				files.delete(name);
			},
		};
	}
	/** What writes a file, until it is closed. */
	#access(name: string) {
		const { files } = this;
		return {
			truncate: (size: number) => {
				if (size > this.room.most && !this.room.later)
					throw new DOMException('No room', 'QuotaExceededError');
				const now = new Uint8Array(size);
				now.set(files.get(name)!.subarray(0, size));
				files.set(name, now);
			},
			write: (bytes: Uint8Array, { at }: { at: number }) => {
				const taken = bytes.subarray(0, Math.max(0, this.room.most - at));
				const before = files.get(name)!;
				const now = new Uint8Array(Math.max(before.length, at + taken.length));
				now.set(before);
				now.set(taken, at);
				files.set(name, now);
				return taken.length;
			},
			getSize: () => files.get(name)!.length,
			read: (into: Uint8Array, { at }: { at: number }) => {
				const some = files.get(name)!.subarray(at, at + into.length);
				into.set(some);
				return some.length;
			},
			flush() {},
			close: () => void this.#busy.delete(name),
		};
	}
	get names(): string[] {
		return [...this.files.keys()];
	}
}

/** All of them, as `navigator.storage.getDirectory()` gives them. */
export class PrivateFiles {
	folders = new Map<string, PrivateFolder>();
	async *keys(): AsyncGenerator<string> {
		yield* this.folders.keys();
	}
	async getDirectoryHandle(name: string, { create = false } = {}): Promise<PrivateFolder> {
		const folder = this.folders.get(name) ?? (create ? new PrivateFolder() : undefined);
		if (!folder) throw new DOMException('Not there', 'NotFoundError');
		this.folders.set(name, folder);
		return folder;
	}
	async removeEntry(name: string, { recursive = false } = {}): Promise<void> {
		const folder = await this.getDirectoryHandle(name);
		if (folder.files.size > 0 && !recursive)
			throw new DOMException('Not empty', 'InvalidModificationError');
		this.folders.delete(name);
	}
}

/** A browser's caches: names with what was put under them. They cannot be listed: that is slow in WebKit. */
export function browserCaches() {
	const stored = new Map<string, Map<string, Uint8Array<ArrayBuffer>>>();
	const full = { after: Infinity };
	const cacheOf = (name: string) => {
		const entries = stored.get(name) ?? new Map<string, Uint8Array<ArrayBuffer>>();
		stored.set(name, entries);
		return {
			put: async (url: string, response: Response) => {
				if (entries.size >= full.after) throw new DOMException('no room', 'QuotaExceededError');
				entries.set(url, new Uint8Array(await response.arrayBuffer()));
			},
			delete: async (url: string) => entries.delete(url),
		};
	};
	return {
		stored,
		full,
		names: () => [...stored.values()].flatMap((entries) => [...entries.keys()]),
		api: {
			keys: async () => [...stored.keys()],
			open: async (name: string) => cacheOf(name),
			match: async (url: string) => {
				for (const entries of stored.values())
					if (entries.has(url)) return new Response(entries.get(url));
				return undefined;
			},
		},
	};
}

/** The desktop app's folder, as src-tauri/src/models.rs answers for it. */
export function desktopFolder() {
	const files = new Map<string, ArrayBuffer>();
	const room = { left: Infinity };
	/** The most bytes that were given at once. */
	const given = { most: 0 };
	const read = (url: string): ArrayBuffer | undefined => {
		const { origin, pathname, searchParams, protocol, host } = new URL(url);
		const [from, to] = ['from', 'to'].map((name) => searchParams.get(name));
		const file = files.get(`${origin === 'null' ? `${protocol}//${host}` : origin}${pathname}`);
		const bytes = file?.slice(Number(from ?? 0), Number(to ?? file.byteLength));
		given.most = Math.max(given.most, bytes?.byteLength ?? 0);
		return bytes;
	};
	const answer = async (url: string, { method = 'GET', body }: RequestInit = {}) => {
		if (url === 'models://localhost/') {
			if (method === 'DELETE') files.clear();
			return new Response();
		}
		if (method === 'PUT') {
			if (room.left-- <= 0) return new Response('No space left on device', { status: 500 });
			files.set(url, await new Response(body).arrayBuffer());
			return new Response();
		}
		const file = read(url);
		if (!file) return new Response(null, { status: 404 });
		if (method === 'DELETE') files.delete(url);
		return new Response(method === 'GET' ? file : null);
	};
	/** What a worker asks with that cannot wait. */
	class Request {
		#url = '';
		status = 0;
		response: ArrayBuffer | null = null;
		open(_method: string, url: string): void {
			this.#url = url;
		}
		send(): void {
			this.response = read(this.#url) ?? null;
			this.status = this.response ? 200 : 404;
		}
	}
	return { files, room, given, answer, Request };
}
