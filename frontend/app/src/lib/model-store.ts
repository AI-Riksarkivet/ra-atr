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

/**
 * A folder of the desktop app's on Linux (src-tauri/src/models.rs), where the web view keeps a gigabyte at most and one
 * model is larger. A file's parts are the files of a folder there that has its address.
 */
const FOLDER = 'models://localhost/';

const inFolder = (name: string, init?: RequestInit): Promise<Response> => {
	const { host, pathname, search } = new URL(name);
	return fetch(`${FOLDER}${host}${pathname}${search.replace('?', '/')}`, init);
};

const FILES: ModelStore = {
	has: async (name) => (await inFolder(name, { method: 'HEAD' })).ok,
	get: async (name) => {
		const response = await inFolder(name);
		return response.ok ? response.arrayBuffer() : null;
	},
	put: async (name, body) => {
		const response = await inFolder(name, { method: 'PUT', body });
		if (!response.ok) throw new Error(await response.text());
	},
	delete: async (name) => void (await inFolder(name, { method: 'DELETE' })),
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

let folder: Promise<boolean> | undefined;

/** Whether the models have the desktop app's folder; asked once. */
export async function hasFolder(): Promise<boolean> {
	if (globalThis.location?.protocol !== 'tauri:') return false;
	return (folder ??= fetch(FOLDER).then(
		({ ok }) => ok,
		() => false,
	));
}

/** The one that there is on this computer. */
export async function modelStore(): Promise<ModelStore> {
	if (await hasFolder()) return FILES;
	return globalThis.caches ? CACHES : NOWHERE;
}
