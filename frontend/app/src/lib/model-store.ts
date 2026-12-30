/**
 * Where the files of the models are kept on this computer: bytes under a name, which is an address. (Those of the page
 * readers only in the desktop app's folder: reader/pack-files.ts.)
 *
 * A store is only ever asked by name. To list what one holds, WebKit reads and checks every byte of it: with the models
 * of one engine in it, that took the browser half a minute.
 */
export interface ModelStore {
	has(name: string): Promise<boolean>;
	get(name: string): Promise<ArrayBuffer | null>;
	/** Rejects where there is no room for them. */
	put(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<void>;
	delete(name: string): Promise<void>;
	/**
	 * How the browser's own cache takes what is fetched to be kept here: not at all, or it would keep it a second time and
	 * push out what other pages keep.
	 */
	readonly browserCache: RequestCache;
}

/** The browser's cache that new files go to. Earlier versions of the app had one for each profile. */
const CACHE = 'htr-models-swedish-lion';

const inCache = (name: string): Promise<Response | undefined> =>
	caches.match(name).catch(() => undefined);

const CACHES: ModelStore = {
	has: async (name) => !!(await inCache(name)),
	get: async (name) => (await inCache(name))?.arrayBuffer() ?? null,
	put: async (name, bytes) => (await caches.open(CACHE)).put(name, new Response(bytes)),
	delete: async (name) => {
		for (const cache of await caches.keys())
			// oxlint-disable-next-line no-await-in-loop -- there are one or two
			if (cache.startsWith('htr-models-')) await (await caches.open(cache)).delete(name);
	},
	browserCache: 'no-store',
};

/** One that also gives some of a file's bytes, those from one place up to another. */
export interface ModelFolder extends ModelStore {
	get(name: string, from?: number, to?: number): Promise<ArrayBuffer | null>;
	/** The same for whoever cannot wait. Only a worker can do that. */
	getNow(name: string, from: number, to: number): ArrayBuffer | null;
	/** Remove all that is in it. */
	clear(): Promise<void>;
}

/**
 * A folder of the desktop app's on Linux (src-tauri/src/models.rs), where the web view keeps a gigabyte at most and one
 * model is larger. A file's parts are the files of a folder there that has its address.
 */
const FOLDER = 'models://localhost/';

const inFolder = (name: string, from?: number, to?: number): string => {
	const { host, pathname, search } = new URL(name);
	const some = to === undefined ? '' : `?from=${from}&to=${to}`;
	return `${FOLDER}${host}${pathname}${search.replace('?', '/')}${some}`;
};

const FILES: ModelFolder = {
	has: async (name) => (await fetch(inFolder(name), { method: 'HEAD' })).ok,
	get: async (name, from, to) => {
		const response = await fetch(inFolder(name, from, to));
		return response.ok ? response.arrayBuffer() : null;
	},
	getNow: (name, from, to) => {
		const request = new XMLHttpRequest();
		request.open('GET', inFolder(name, from, to), false);
		request.responseType = 'arraybuffer';
		request.send();
		return request.status === 200 ? (request.response as ArrayBuffer) : null;
	},
	put: async (name, body) => {
		const response = await fetch(inFolder(name), { method: 'PUT', body });
		if (!response.ok) throw new Error(await response.text());
	},
	delete: async (name) => void (await fetch(inFolder(name), { method: 'DELETE' })),
	clear: async () => {
		const response = await fetch(FOLDER, { method: 'DELETE' });
		if (!response.ok) throw new Error(await response.text());
	},
	browserCache: 'no-store',
};

/** On a page that is not served securely: nothing is kept but what the browser's own cache has room for. */
const NOWHERE: ModelStore = {
	has: async () => false,
	get: async () => null,
	put: async () => {},
	delete: async () => {},
	browserCache: 'default',
};

let folder: Promise<ModelFolder | null> | undefined;

/** The desktop app's folder, or null where there is none; asked once. */
export async function modelFolder(): Promise<ModelFolder | null> {
	if (globalThis.location?.protocol !== 'tauri:') return null;
	return (folder ??= fetch(FOLDER).then(
		({ ok }) => (ok ? FILES : null),
		() => null,
	));
}

/** The one that there is on this computer. */
export async function modelStore(): Promise<ModelStore> {
	return (await modelFolder()) ?? (globalThis.caches ? CACHES : NOWHERE);
}
