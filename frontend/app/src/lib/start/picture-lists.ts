/** Lists of what the pictures of a folder are, which people keep beside them: which row is about which picture. */
import { PICTURE_LISTS, readPictureList, type About } from '@ra-atr/document';
import type { AnyFile } from '#lib/disk-file.ts';
import { folderOf, inCommon, keyOf } from '#lib/transcriptions/match.ts';

/** The files that can be one, as for a file input. */
export const LIST_FILES = PICTURE_LISTS.join(',');

/** No such list is larger, in bytes: it would have a hundred thousand rows. */
const LARGEST = 2 ** 24;

/** Null for a file that is no list, or cannot be read. */
const read = async (file: AnyFile): Promise<ReturnType<typeof readPictureList>> =>
	file.size > LARGEST
		? null
		: file.arrayBuffer().then(
				(bytes) => readPictureList(new Uint8Array(bytes)),
				() => null,
			);

const nameOf = (path: string): string => path.replace(/^.*[\\/]/, '');
const wholeName = (name: string): string => name.normalize('NFC').toLowerCase();

/**
 * What the lists say of the pictures: the first that they say of each. `others`: the files that say nothing of any of
 * them.
 */
export async function whatPicturesAre<Picture extends { readonly name: string }>(
	lists: readonly AnyFile[],
	pictures: readonly Picture[],
	paths: ReadonlyMap<object, string> | undefined,
): Promise<{ abouts: ReadonlyMap<Picture, About>; others: AnyFile[] }> {
	const abouts = new Map<Picture, About>();
	const others: AnyFile[] = [];
	if (lists.length === 0) return { abouts, others };
	const named = new Map<string, Picture[]>();
	for (const picture of pictures)
		for (const key of new Set([wholeName(picture.name), keyOf(picture.name)]))
			named.set(key, [...(named.get(key) ?? []), picture]);

	/** Those of that name which lie nearest. None where they lie in several folders: it may be about either. */
	const meantBy = (file: string, folder: string): Picture[] => {
		const name = nameOf(file);
		const own = named.get(wholeName(name)) ?? named.get(keyOf(name)) ?? [];
		const from = `${folder}/${folderOf(file)}`;
		const near = own.map((picture) => inCommon(folderOf(paths?.get(picture)), from));
		const nearest = own.filter((_, i) => near[i] === Math.max(...near));
		return new Set(nearest.map((picture) => folderOf(paths?.get(picture)))).size === 1
			? nearest
			: [];
	};

	for (const list of lists) {
		let isOfNone = true;
		for (const { file, about } of (await read(list)) ?? [])
			for (const picture of meantBy(file, folderOf(paths?.get(list)))) {
				isOfNone = false;
				if (!abouts.has(picture)) abouts.set(picture, about);
			}
		if (isOfNone) others.push(list);
	}
	return { abouts, others };
}
