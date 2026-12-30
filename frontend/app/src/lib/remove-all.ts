/**
 * Removes all that the app keeps on this computer. Nothing of it may be open any more: shell/clear-out.svelte.ts sees to
 * that.
 */
import { isTauri } from '@tauri-apps/api/core';
import { modelFolder } from './model-store.ts';

/**
 * What the app has ever called its things: a site can be shared with other apps, whose things stay. `htr-` are models,
 * and `lejonet-` is from before the app had its name; the last two are of what it is built with.
 */
const OURS = /^(ra-atr|htr-|lejonet-|nemotron-parse$|hf_token$|paneforge:|sveltekit:)/;
const isOurs = (name: string): boolean => OURS.test(name);

/** Where a browser does not say what databases there are. */
const DATABASES = ['ra-atr', 'htr-selfcheck'];

/** A private file that was written until a moment ago is let go of only when its worker has ended. */
const TRIES = 20;
const PAUSE = 250;

/** `onwait`: another window has something open, and it goes on once that is closed. */
export async function removeAll(onwait: () => void = () => {}): Promise<void> {
	empty(() => localStorage);
	await Promise.all([
		removeDatabases(onwait),
		removeCaches(),
		removePrivateFiles(),
		removeFolder(),
	]);
	// Also what the window of the desktop app has in its own cache, such as the pictures of an archive.
	if (isTauri())
		await import('@tauri-apps/api/webview').then(({ getCurrentWebview }) =>
			getCurrentWebview().clearAllBrowsingData(),
		);
}

/** Those of this window. */
export const emptyVisit = (): void => empty(() => sessionStorage);

function empty(where: () => Storage): void {
	try {
		const storage = where();
		for (const name of Object.keys(storage)) if (isOurs(name)) storage.removeItem(name);
	} catch {
		// Storage is turned off, and has nothing in it.
	}
}

async function removeDatabases(onwait: () => void): Promise<void> {
	if (!globalThis.indexedDB) return;
	const there = await indexedDB.databases?.().catch(() => null);
	const names = there?.flatMap(({ name }) => name ?? []) ?? DATABASES;
	await Promise.all(
		names.filter(isOurs).map(
			(name) =>
				new Promise<void>((resolve, reject) => {
					const request = indexedDB.deleteDatabase(name);
					request.onsuccess = () => resolve();
					request.onerror = () => reject(request.error);
					request.onblocked = onwait;
				}),
		),
	);
}

async function removeCaches(): Promise<void> {
	const names = (await globalThis.caches?.keys().catch(() => [])) ?? [];
	await Promise.all(names.filter(isOurs).map((name) => caches.delete(name)));
}

async function removePrivateFiles(): Promise<void> {
	const root = await navigator.storage?.getDirectory?.().catch(() => null);
	if (!root) return;
	const names = await Array.fromAsync(root.keys());
	await Promise.all(names.filter(isOurs).map((name) => removeEntry(root, name)));
}

async function removeEntry(root: FileSystemDirectoryHandle, name: string): Promise<void> {
	for (let left = TRIES; ; left--) {
		try {
			return await root.removeEntry(name, { recursive: true });
		} catch (error) {
			if ((error as DOMException).name === 'NotFoundError') return;
			if (left === 0) throw error;
			await new Promise((resolve) => setTimeout(resolve, PAUSE));
		}
	}
}

const removeFolder = async (): Promise<void> => (await modelFolder())?.clear();
