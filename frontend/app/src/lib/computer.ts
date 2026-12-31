/**
 * What a browser does by itself, and the desktop app's window has to ask the computer for: a place for a file, files or
 * a folder to open, and what is dropped on the window. The app reads and writes only what the person has named in the
 * computer's own dialog, or dropped.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { toast } from '@ui-kit/core/toast';
import type { ExportedFile } from '@ra-atr/document';
import { DiskFile } from '#lib/disk-file.ts';
import { t } from '#lib/i18n.svelte.ts';
import { inLanes } from '#lib/lanes.ts';
import { typeOf } from '#lib/library/pictures.ts';
import {
	acceptsFile,
	chosenFiles,
	inOrder,
	isLeftThere,
	type Dropped,
	type Found,
} from '#lib/ui/drop-zone/files.ts';

const dialogs = () => import('@tauri-apps/plugin-dialog');
const files = () => import('@tauri-apps/plugin-fs');

/** So much of a file goes to the computer or comes from it at one time, in bytes: some gigabytes at once are too much. */
const PIECE = 2 ** 24;

/** `bytes` may be what makes them, which begins once it is known where the file goes. */
export type NewFile = Omit<ExportedFile, 'bytes'> & {
	bytes: ExportedFile['bytes'] | Blob | (() => Promise<Blob>);
};

/** A file that was saved. */
export interface Saved {
	/** For a notice of it: the button that shows it in its folder. A browser shows its downloads itself. */
	action: { label: string; onClick: () => void } | undefined;
}

/**
 * Save it as the person says; in a browser it is a download. Null when they were asked where to and gave it up. The app
 * says that it is there where the browser does not, unless `quietly`.
 */
export async function saveFile(
	{ name, type, bytes }: NewFile,
	{ quietly = false }: { quietly?: boolean } = {},
): Promise<Saved | null> {
	const made = async () =>
		new Blob([typeof bytes === 'function' ? await bytes() : bytes], { type });
	if (isTauri()) {
		const saved = await saveOnComputer(name, made);
		if (!saved) return null;
		const action = { label: t('file.show'), onClick: () => void showInFolder(saved.id) };
		if (!quietly)
			toast.success(t('file.saved'), { description: saved.path, action, duration: 10_000 });
		return { action };
	}
	const address = URL.createObjectURL(await made());
	Object.assign(document.createElement('a'), { href: address, download: name }).click();
	// The browser reads the address after the click has returned.
	setTimeout(() => URL.revokeObjectURL(address), 60_000);
	return { action: undefined };
}

/** The computer knows by its number which file that is: a page cannot name one (src-tauri/src/saving.rs). */
const showInFolder = (id: number): Promise<void> =>
	invoke<void>('save_show', { id }).catch((error: unknown) => {
		toast.error(t('file.notShown'), { description: String(error) });
	});

/**
 * Where it is then, and its number; null when the person gave it up. A file that is there already stays whole until this
 * one is (src-tauri/src/saving.rs).
 */
async function saveOnComputer(
	name: string,
	made: () => Promise<Blob>,
): Promise<{ id: number; path: string } | null> {
	const begun = await invoke<[id: number, path: string] | null>('save_begin', { name });
	if (!begun) return null;
	const [id, path] = begun;
	try {
		const file = await made();
		for (let at = 0; at < file.size; at += PIECE) {
			const piece = await file.slice(at, at + PIECE).arrayBuffer();
			await invoke('save_piece', piece, { headers: { file: String(id) } });
		}
		await invoke('save_end', { id, isWhole: true });
	} catch (error) {
		await invoke('save_end', { id, isWhole: false }).catch(() => {});
		throw error;
	}
	return { id, path };
}

/** Reads the file that lies there and was so large, for a `DiskFile`. */
async function* readFrom(
	path: string,
	size: number,
	from = 0,
	to = Infinity,
): AsyncGenerator<Uint8Array<ArrayBuffer>> {
	const { open, readFile, SeekMode } = await files();
	if (from === 0 && to === Infinity && size <= PIECE) {
		yield await readFile(path);
		return;
	}
	const file = await open(path, { read: true });
	try {
		if (from > 0) await file.seek(from, SeekMode.Start);
		for (let at = from; at < to;) {
			const piece = new Uint8Array(Math.min(PIECE, to - at));
			const read = await file.read(piece);
			if (read === null) {
				// As a browser does with a file that has changed: whoever asks for a part of it reckons with all of that.
				if (to < Infinity) throw new Error(`The file ends at byte ${at}, not at ${to}.`);
				return;
			}
			yield piece.subarray(0, read);
			at += read;
		}
	} finally {
		await file.close();
	}
}

/**
 * Ask for files, or for a folder. Not in a browser, whose file inputs do it. The web view on Linux has none for a
 * folder, and does not show a file there whose kind the computer does not know, as that of a saved volume.
 */
export const pick = isTauri() ? askComputer : undefined;

/**
 * Ask for files where the page has no place for them, as from a menu; null when nothing was chosen. `name`: what they
 * are, for the computer's dialog.
 */
export const askForFiles = (accept: string, name: string): Promise<Dropped | null> =>
	isTauri() ? askComputer(accept, false, name) : askBrowser(accept);

function askBrowser(accept: string): Promise<Dropped | null> {
	const input = document.createElement('input');
	// In the page for as long as it asks: Safari may forget one that is not.
	Object.assign(input, { type: 'file', accept, multiple: true, hidden: true });
	document.body.append(input);
	return new Promise<Dropped | null>((done) => {
		input.addEventListener('change', () => done(chosenFiles(input.files)));
		input.addEventListener('cancel', () => done(null));
		input.click();
	}).finally(() => input.remove());
}

/** The files, or what is in the folder; null when nothing was chosen. */
async function askComputer(
	accept: string,
	isFolder: boolean,
	name = t('add.filter'),
): Promise<Dropped | null> {
	const { open } = await dialogs();
	const chosen = isFolder
		? await open({ directory: true, recursive: true })
		: await open({
				multiple: true,
				filters: [{ name, extensions: extensionsIn(accept) }],
			});
	return chosen === null ? null : filesAt([chosen].flat(), accept);
}

/** Both as `jpg` and as `JPG`: on Linux the dialog takes them for two. */
const extensionsIn = (accept: string): string[] =>
	accept
		.split(',')
		.filter((kind) => kind.startsWith('.'))
		.flatMap((kind) => [kind.slice(1).toLowerCase(), kind.slice(1).toUpperCase()]);

/** The picture that was copied. The web view on Linux does not give it with the paste, but does when it is asked. */
export const copiedPicture = isTauri() ? pictureOnClipboard : undefined;

async function pictureOnClipboard(): Promise<File[]> {
	const items = await navigator.clipboard.read();
	const pictures = items.map(async (item) => {
		const type = item.types.find((each) => each.startsWith('image/'));
		// Named as a browser does it: `image.png`.
		return type ? [new File([await item.getType(type)], type.replace('/', '.'), { type })] : [];
	});
	return (await Promise.all(pictures)).flat();
}

/**
 * Have a person asked who is about to close the window, until the returned function is called. A browser does so in its
 * own words, and only where something in the page was pressed before; the desktop app's window closes if they `mayClose`.
 */
export const askBeforeClosing: (mayClose: () => Promise<boolean>) => () => void = isTauri()
	? askInWindow
	: askInBrowser;

function askInBrowser(): () => void {
	const ask = (e: Event): void => e.preventDefault();
	addEventListener('beforeunload', ask);
	return () => removeEventListener('beforeunload', ask);
}

/** Whoever wants a person asked just now. */
const asking = new Set<() => Promise<boolean>>();
let listening: Promise<unknown> | undefined;

function askInWindow(mayClose: () => Promise<boolean>): () => void {
	asking.add(mayClose);
	listening ??= listenToWindow();
	void listening.then(tellWindow);
	return () => {
		asking.delete(mayClose);
		void listening!.then(tellWindow);
	};
}

/**
 * The window waits for the page's question for as long as there is somebody who asks, and closes by itself when nobody
 * does (src-tauri/src/closing.rs).
 */
const tellWindow = (): Promise<void> => invoke('ask_before_closing', { on: asking.size > 0 });

async function listenToWindow(): Promise<void> {
	const { getCurrentWindow } = await import('@tauri-apps/api/window');
	const window = getCurrentWindow();
	await window.listen('closing', async () => {
		// First, that it was heard: the window closes over a page that does not answer.
		await tellWindow();
		for (const mayClose of asking) if (!(await mayClose())) return;
		await window.destroy();
	});
}

/**
 * Watch what is held over the window and dropped on it. Not in a browser, whose pages see that for themselves. In the
 * desktop app the window takes it, since its web view on Linux keeps files from the page (WebKitGTK from 2.50.3 on, for
 * CVE-2025-13947) and shows a dropped picture in place of the app.
 */
export const watchDrops = isTauri() ? dropsOnWindow : undefined;

/** Where a link leads that is dragged about in the page. The window calls it a path, too. */
const ADDRESS = /^[a-z][a-z\d+.-]+:\/\//i;

function dropsOnWindow(
	accept: string,
	{
		onheld,
		ondropped,
	}: { onheld: (isHeld: boolean) => void; ondropped: (files: Promise<Dropped>) => void },
): () => void {
	const watching = import('@tauri-apps/api/webview').then(({ getCurrentWebview }) =>
		getCurrentWebview().onDragDropEvent(({ payload }) => {
			if (payload.type === 'over') return;
			const paths =
				payload.type === 'leave' ? [] : payload.paths.filter((path) => !ADDRESS.test(path));
			onheld(payload.type === 'enter' && paths.length > 0);
			if (payload.type === 'drop' && paths.length > 0) ondropped(filesAt(paths, accept));
		}),
	);
	return () => void watching.then((stop) => stop());
}

/**
 * Watch for saved volumes that a person opens from outside the app, as by a double click: those that it was started with,
 * and any that come while it runs. A browser has no such files.
 */
export const watchOpened = isTauri() ? openedOutside : undefined;

function openedOutside(accept: string, onopened: (files: Promise<Dropped>) => void): () => void {
	let isWatching = true;
	// The computer gives each of them once (src-tauri/src/opening.rs).
	const take = async (): Promise<void> => {
		if (!isWatching) return;
		const paths = await invoke<string[]>('take_opened');
		if (paths.length > 0) onopened(filesAt(paths, accept));
	};
	const watching = import('@tauri-apps/api/window').then(({ getCurrentWindow }) =>
		getCurrentWindow().listen('opened', take),
	);
	void watching.then(take);
	return () => {
		isWatching = false;
		void watching.then((stop) => stop());
	};
}

/** The files that lie there, and all that are in the folders. Nothing of them is read yet. */
async function filesAt(paths: readonly string[], accept: string): Promise<Dropped> {
	const [{ readDir, stat }, { basename, sep }] = await Promise.all([
		files(),
		import('@tauri-apps/api/path'),
	]);
	const found: Found[] = [];
	const addFile = (path: string, name: string, size: number): void => {
		const file = new DiskFile({ name, type: typeOf(name), size }, (from, to) =>
			readFrom(path, size, from, to),
		);
		found.push({ path, file });
	};
	const listed: { path: string; name: string }[] = [];
	const links: string[] = [];
	const addFolder = async (folder: string): Promise<void> => {
		const within = folder.endsWith(sep()) ? folder : folder + sep();
		for (const { name, isDirectory, isFile, isSymlink } of await readDir(folder)) {
			// The app may not even look into a hidden folder.
			if (isLeftThere(name)) continue;
			if (isDirectory) await addFolder(within + name);
			else if (isFile) listed.push({ path: within + name, name });
			else if (isSymlink) links.push(name);
		}
	};
	let folder: string | undefined;
	for (const path of paths) {
		const [name, { isDirectory, size }] = await Promise.all([basename(path), stat(path)]);
		if (isDirectory) await addFolder(path);
		else addFile(path, name, size);
		if (isDirectory && paths.length === 1) folder = name;
	}
	await inLanes(listed, async ({ path, name }) => {
		// Of a file that is not wanted only the name is.
		const isWanted = acceptsFile({ name, type: '' }, accept);
		// Whoever reads one that is gone by now is told so.
		const { size } = isWanted ? await stat(path).catch(() => GONE) : GONE;
		addFile(path, name, size);
	});
	return { ...inOrder(found), folder, links };
}

const GONE = { size: 0 };
