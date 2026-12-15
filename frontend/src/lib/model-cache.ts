import { getCacheName } from './model-config';
import { STORE_DIR } from './reader/download';

export interface DownloadProgress {
	model: string;
	loaded: number;
	total: number;
	percent: number;
}

export async function requestPersistentStorage(): Promise<boolean> {
	if (navigator.storage?.persist) {
		return navigator.storage.persist();
	}
	return false;
}

export async function getStorageEstimate(): Promise<{
	used: number;
	quota: number;
}> {
	if (navigator.storage?.estimate) {
		const est = await navigator.storage.estimate();
		return { used: est.usage ?? 0, quota: est.quota ?? 0 };
	}
	return { used: 0, quota: 0 };
}

export async function getCachedModel(url: string): Promise<ArrayBuffer | null> {
	const cache = await caches.open(getCacheName());
	const response = await cache.match(url);
	if (response) {
		return response.arrayBuffer();
	}
	return null;
}

export async function downloadAndCacheModel(
	url: string,
	modelName: string,
	onProgress: (p: DownloadProgress) => void,
	headers?: Record<string, string>,
): Promise<ArrayBuffer> {
	const cached = await getCachedModel(url);
	if (cached) {
		onProgress({
			model: modelName,
			loaded: cached.byteLength,
			total: cached.byteLength,
			percent: 100,
		});
		return cached;
	}

	const response = await fetch(
		url,
		headers && Object.keys(headers).length > 0 ? { headers } : undefined,
	);
	if (!response.ok) {
		throw new Error(`Failed to download ${modelName}: ${response.status}`);
	}

	if (!response.body) throw new Error(`Failed to download ${modelName}: empty response`);

	const stored = store(url, response.clone(), modelName);
	const bytes = await readBody(response, (loaded, total) =>
		onProgress({
			model: modelName,
			loaded,
			total,
			percent: total > 0 ? Math.round((loaded / total) * 100) : 0,
		}),
	);
	await stored;
	return bytes.buffer as ArrayBuffer;
}

/**
 * A response's body in one buffer of its own, filled as it arrives.
 *
 * Not collected in a Blob: the browser has a limit on the Blob data it holds at one time (2 GB in Chromium),
 * and reading a Blob made past it fails with "The requested file could not be read". A profile whose files
 * are downloaded together passes that limit.
 */
async function readBody(
	response: Response,
	onLoaded: (loaded: number, total: number) => void,
): Promise<Uint8Array> {
	const total = Number(response.headers.get('Content-Length') ?? 0);
	const reader = response.body!.getReader();
	let bytes = new Uint8Array(total);
	let loaded = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		if (loaded + value.length > bytes.length) {
			// No length was given, or it was the length of a compressed transfer.
			const grown = new Uint8Array(Math.max(bytes.length * 2, loaded + value.length));
			grown.set(bytes.subarray(0, loaded));
			bytes = grown;
		}
		bytes.set(value, loaded);
		loaded += value.length;
		onLoaded(loaded, total);
	}
	return loaded === bytes.length ? bytes : bytes.slice(0, loaded);
}

/**
 * Keep a download in the browser's cache, as it arrives; a failure only means it is downloaded again next
 * time (a private window keeps nothing large).
 *
 * The cache takes the download's own stream. Given the finished bytes instead, Chromium stores nothing over
 * about 500 MB ("Unexpected internal error").
 */
async function store(url: string, copy: Response, modelName: string): Promise<void> {
	try {
		const cache = await caches.open(getCacheName());
		await cache.put(url, new Response(copy.body));
	} catch (e) {
		console.warn(`[model-cache] Failed to cache ${modelName}, continuing without cache:`, e);
		// Let go of what the copy still holds of the download.
		await copy.body?.cancel().catch(() => {});
	}
}

export async function isModelCached(url: string): Promise<boolean> {
	const cache = await caches.open(getCacheName());
	const response = await cache.match(url);
	return response !== null;
}

export async function areAllModelsCached(urls: string[]): Promise<boolean> {
	const cache = await caches.open(getCacheName());
	const results = await Promise.all(urls.map((url) => cache.match(url)));
	return results.every((r) => r !== null);
}

export async function clearModelCache(): Promise<void> {
	await caches.delete(getCacheName());
	// The page reader's packs are kept in the origin's private file system, not in Cache Storage.
	try {
		const root = await navigator.storage.getDirectory();
		await root.removeEntry(STORE_DIR, { recursive: true });
	} catch {
		// Nothing stored there, or no private file system in this browser.
	}
}
