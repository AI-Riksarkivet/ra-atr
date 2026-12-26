/** The folders whose pictures may be read: nothing outside of them, however it is asked for. */
import { realpath, stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

const PICTURES = '**/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}';

/** The file by that name in the folder, or by that whole path; null for one that lies outside, by a link for one. */
async function fileOf(folder: string, name: string): Promise<Blob | null> {
	try {
		const root = await realpath(folder);
		const path = await realpath(resolve(root, name));
		return path.startsWith(root + sep) && (await stat(path)).isFile() ? Bun.file(path) : null;
	} catch {
		// Not there, or not ours to read.
		return null;
	}
}

/** The file by that name in the first of the folders that has it. */
export async function fileIn(folders: readonly string[], name: string): Promise<Blob | null> {
	const found = await Promise.all(folders.map((folder) => fileOf(folder, name)));
	return found.find((file) => file !== null) ?? null;
}

/** The names of the folder's pictures, as `fileIn` takes them; none where there is no such folder. */
const namesIn = (cwd: string): Promise<string[]> =>
	Array.fromAsync(new Bun.Glob(PICTURES).scan({ cwd })).catch(() => []);

/** The names of the folders' pictures, in the order that a person would put them in. */
export async function picturesIn(folders: readonly string[]): Promise<string[]> {
	const found = await Promise.all(folders.map(namesIn));
	const { compare } = new Intl.Collator(undefined, { numeric: true });
	return found.flatMap((names) => names.sort(compare));
}

export interface Arrival {
	name: string;
	/** Since when it lies there as it is, in milliseconds since 1970. */
	at: number;
}

/** The folders' pictures, each with the time that it came or was last written. */
export async function arrivalsIn(folders: readonly string[]): Promise<Arrival[]> {
	const found = await Promise.all(
		folders.map(async (folder) => {
			const names = await namesIn(folder);
			return Promise.all(
				names.map(async (name) => {
					// Not when it was made or last edited: a file that is moved or copied here may bring those times along.
					const at = await stat(join(folder, name)).then(
						({ ctimeMs }) => ctimeMs,
						() => null,
					);
					return at === null ? [] : { name, at };
				}),
			);
		}),
	);
	return found.flat(2);
}
