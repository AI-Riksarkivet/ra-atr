/** Stand-ins for the places in which the files of the models are kept on a computer. */

/** A folder of the browser's private files, as far as the app uses one. */
export class PrivateFolder {
	files = new Map<string, Uint8Array<ArrayBuffer>>();
	async *keys(): AsyncGenerator<string> {
		yield* this.files.keys();
	}
	async *entries() {
		for (const name of this.files.keys()) yield [name, await this.getFileHandle(name)] as const;
	}
	async removeEntry(name: string): Promise<void> {
		this.files.delete(name);
	}
	async getFileHandle(name: string, { create = false } = {}) {
		const { files } = this;
		if (!files.has(name)) {
			if (!create) throw new DOMException('Not there', 'NotFoundError');
			files.set(name, new Uint8Array());
		}
		return {
			getFile: async () => new File([files.get(name)!], name),
			createSyncAccessHandle: async () => ({
				truncate() {},
				write(bytes: Uint8Array, { at }: { at: number }) {
					files.set(name, new Uint8Array([...files.get(name)!.subarray(0, at), ...bytes]));
					return bytes.byteLength;
				},
				flush() {},
				close() {},
			}),
			move: async (to: string) => {
				files.set(to, files.get(name)!);
				files.delete(name);
			},
		};
	}
	get names(): string[] {
		return [...this.files.keys()];
	}
}

/** All of them, as `navigator.storage.getDirectory()` gives them. */
export class PrivateFiles {
	folders = new Map<string, PrivateFolder>();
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
	const answer = async (url: string, { method = 'GET', body }: RequestInit = {}) => {
		if (url === 'models://localhost/') return new Response();
		const file = files.get(url);
		if (method === 'PUT') {
			if (room.left-- <= 0) return new Response('No space left on device', { status: 500 });
			files.set(url, await new Response(body).arrayBuffer());
		} else if (!file) return new Response(null, { status: 404 });
		else if (method === 'DELETE') files.delete(url);
		return new Response(method === 'GET' ? file : null);
	};
	return { files, room, answer };
}
