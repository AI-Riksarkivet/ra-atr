/** What a drop or a file dialog brings, sorted out. */
import type { AnyFile } from '#lib/disk-file.ts';

/** Whether the file is of a kind in `accept`, which is written as for a file input: `image/*,.pdf`. */
// Adapted from Baby UI's `file-upload` (`core.ts`; Apache-2.0, see THIRD_PARTY.md).
export function acceptsFile({ name, type }: Pick<File, 'name' | 'type'>, accept: string): boolean {
	// `._page 1.jpg` is no picture: macOS leaves one beside every file on a disk that is not its own.
	if (name.startsWith('.')) return false;
	return accept
		.split(',')
		.map((rule) => rule.trim().toLowerCase())
		.some((rule) => {
			if (rule.startsWith('.')) return name.toLowerCase().endsWith(rule);
			if (rule.endsWith('/*')) return type.toLowerCase().startsWith(rule.slice(0, -1));
			return rule !== '' && type.toLowerCase() === rule;
		});
}

export interface Dropped {
	/** Every file, also those in folders, in the order of their names: `page 2` before `page 10`. */
	files: AnyFile[];
	/** The folder's name, where one folder is all there is. */
	folder?: string;
	/** Where that folder is, in the desktop app: it can be looked into again. */
	place?: string;
	/** Where each file lies, of those that come from a folder: two in it can have the same name. */
	paths?: ReadonlyMap<AnyFile, string>;
	/** The names of links in it, which are not followed: they could lead round in a circle, or out of the folder. */
	links?: readonly string[];
}

export interface SortedOut extends Dropped {
	/** Those of another kind, for the person to be told of. */
	refused: AnyFile[];
}

/** What a computer puts or hides in a folder of its own accord, files and folders. Nobody misses it. */
export const isLeftThere = (name: string): boolean =>
	/^(\..*|thumbs\.db|desktop\.ini)$/i.test(name);

/** The files of the kind in `accept`, and apart from them the others. */
export function sortOut({ files, ...rest }: Dropped, accept: string): SortedOut {
	const [wanted, refused]: AnyFile[][] = [[], []];
	for (const file of files)
		if (acceptsFile(file, accept)) wanted.push(file);
		else if (!isLeftThere(file.name)) refused.push(file);
	return { ...rest, files: wanted, refused };
}

/** Nothing is in it yet, and it can be looked into again. */
export const isEmptyFolder = ({ files, refused, place }: SortedOut): boolean =>
	!!place && files.length === 0 && refused.length === 0;

const byName = new Intl.Collator(undefined, { numeric: true });

/** As a person would order them: a dialog has an order of its own. */
const sorted = (files: Iterable<File>): File[] =>
	[...files].toSorted((a, b) => byName.compare(a.name, b.name));

/** There are files, and the browser keeps them from the page. */
export class WithheldError extends Error {}

function listedFiles(data: DataTransfer): File[] {
	// WebKit on Linux calls them a link, and does not say where it leads (from 2.50.3 on, for CVE-2025-13947).
	const isLink = data.files.length === 0 && data.types.includes('text/uri-list');
	if (isLink && data.getData('text/uri-list') === '') throw new WithheldError();
	return sorted(data.files);
}

/** The files of a drop. Folders are gone through, which a plain list of files leaves out. */
export async function droppedFiles(data: DataTransfer): Promise<Dropped> {
	// Asked for at once: the list is empty when the event is over.
	const entries = [...data.items].flatMap((item) => item.webkitGetAsEntry?.() ?? []);
	if (entries.length === 0) return { files: listedFiles(data) };
	const files = (await Promise.all(entries.map((entry) => filesIn(entry)))).flat();
	const folder = entries.length === 1 && entries[0].isDirectory ? entries[0].name : undefined;
	return { ...inOrder(files), folder };
}

/** The files that are pasted. `copied` is how to ask for a picture where a page is not given it with the paste. */
export async function pastedFiles(
	data: DataTransfer,
	copied?: () => Promise<File[]>,
): Promise<Dropped> {
	const files = listedFiles(data);
	if (files.length > 0 || !copied || data.types.includes('text/plain')) return { files };
	return { files: await copied() };
}

/** The files that were chosen in a dialog. */
export const chosenFiles = (list: Iterable<File> | null): Dropped => ({
	files: sorted(list ?? []),
});

/** The files of a folder that was chosen in a dialog. */
export function chosenFolder(list: FileList): Dropped {
	const files = [...list].map((file) => ({ file, path: file.webkitRelativePath }));
	const isHidden = ({ path }: Found): boolean => path.split('/').slice(1).some(isLeftThere);
	return {
		...inOrder(files.filter((each) => !isHidden(each))),
		folder: files[0]?.path.split('/')[0] || undefined,
	};
}

export interface Found {
	file: AnyFile;
	path: string;
}

/** As a person would order them, folder by folder. */
export function inOrder(found: readonly Found[]): Pick<Dropped, 'files' | 'paths'> {
	const all = found.toSorted((a, b) => byName.compare(a.path, b.path));
	return {
		files: all.map(({ file }) => file),
		paths: new Map(all.map(({ file, path }) => [file, path])),
	};
}

async function filesIn(entry: FileSystemEntry): Promise<Found[]> {
	if (entry.isFile) {
		const file = await new Promise<File>((resolve, reject) =>
			(entry as FileSystemFileEntry).file(resolve, reject),
		);
		return [{ file, path: entry.fullPath }];
	}
	const reader = (entry as FileSystemDirectoryEntry).createReader();
	const found: Found[] = [];
	for (;;) {
		// A folder is given a hundred entries at a time, and an empty list when it is through.
		const part = await new Promise<FileSystemEntry[]>((resolve, reject) =>
			reader.readEntries(resolve, reject),
		);
		if (part.length === 0) return found;
		const wanted = part.filter(({ name }) => !isLeftThere(name));
		found.push(...(await Promise.all(wanted.map(filesIn))).flat());
	}
}
