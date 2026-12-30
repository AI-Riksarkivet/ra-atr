/** ZIP files that a person opens: each is the folder that it holds, without being unpacked first. */
import { DiskFile, isReadable, type AnyFile } from '#lib/disk-file.ts';
import { inLanes } from '#lib/lanes.ts';
import { PagesError } from '#lib/paged-files/error.ts';
import {
	inOrder,
	isLeftThere,
	sortOut,
	type Found,
	type SortedOut,
} from '#lib/ui/drop-zone/files.ts';
import { typeOf } from './pictures.ts';
import { unzip, type Unusable, type Zipped } from './zip.ts';

/** What the name of one ends with, as for a file input. */
export const ZIP_FILE = '.zip';

export interface Unpacked extends SortedOut {
	/** The files that were given beside ZIPs, where there are any, and those of each ZIP. */
	parts: Pick<SortedOut, 'files' | 'folder'>[];
	/** What could not be had, a whole ZIP or files in one. */
	failures: PagesError[];
}

const isZip = ({ name }: AnyFile): boolean => name.toLowerCase().endsWith(ZIP_FILE);

/** The same with what is in the ZIPs among them, of the kind in `accept`, in their place. */
export async function unpackZips(given: SortedOut, accept: string): Promise<Unpacked> {
	const zips = given.files.filter(isZip);
	const others = { ...given, files: given.files.filter((file) => !isZip(file)) };
	const parts: SortedOut[] = others.files.length > 0 || zips.length === 0 ? [others] : [];
	const refused = [...given.refused];
	const failures: PagesError[] = [];
	for (const zip of zips) {
		try {
			const { failed, ...part } = await contentOf(zip, accept);
			refused.push(...part.refused);
			failures.push(...failed);
			if (part.files.length > 0) parts.push(part);
			else if (failed.length === 0) failures.push(new PagesError('nothing', zip));
		} catch (cause) {
			failures.push(
				cause instanceof PagesError
					? cause
					: new PagesError((await isReadable(zip)) ? 'broken' : 'gone', zip, { cause }),
			);
		}
	}
	return {
		files: parts.flatMap(({ files }) => files),
		folder: parts.length === 1 ? parts[0].folder : undefined,
		paths: new Map(parts.flatMap(({ paths }) => [...(paths ?? [])])),
		refused,
		links: given.links,
		parts,
		failures,
	};
}

interface Listed {
	/** The folders that it is in, and its name. */
	path: string[];
	entry: Zipped;
}

/** Those that a person sees there. The path of one may lead out of the ZIP, and then nobody has put it there in good faith. */
const seenIn = (files: ReadonlyMap<string, Zipped>): Listed[] =>
	[...files]
		// The name of a folder ends so.
		.filter(([name]) => !/[\\/]$/.test(name))
		.map(([name, entry]) => ({ path: name.split(/[\\/]/).filter(Boolean), entry }))
		.filter(({ path }) => path.length > 0 && !path.includes('..') && !path.some(isLeftThere));

/** The innermost folder that all of them are in. */
function folderOf([first, ...others]: readonly Listed[]): string | undefined {
	const folders = first?.path.slice(0, -1) ?? [];
	const parting = folders.findIndex((name, i) => others.some(({ path }) => path[i] !== name));
	return (parting < 0 ? folders : folders.slice(0, parting)).at(-1);
}

async function contentOf(
	zip: AnyFile,
	accept: string,
): Promise<SortedOut & { failed: PagesError[] }> {
	const listed = seenIn(await unzip(zip));
	const found: Found[] = [];
	const whys = new Map<AnyFile, Unusable>();
	await inLanes(listed, async ({ path, entry }, i) => {
		const name = path.at(-1)!;
		let why = entry.why;
		const file = why
			? null
			: await entry.file(name, typeOf(name)).catch(() => {
					why = 'broken';
					return null;
				});
		found[i] = { path: [zip.name, ...path].join('/'), file: file ?? nothing(name) };
		if (why) whys.set(found[i].file, why);
	});
	const { files, ...rest } = sortOut(inOrder(found), accept);
	const failed = files.filter((file) => whys.has(file));
	const folder = folderOf(listed) ?? zip.name.slice(0, -ZIP_FILE.length);
	// One word for all of it: they are locked with one password, or packed by one program.
	if (failed.length > 0 && failed.length === files.length)
		throw new PagesError(whys.get(failed[0])!, zip);
	return {
		...rest,
		folder,
		files: files.filter((file) => !whys.has(file)),
		failed: failed.map((file) => new PagesError(whys.get(file)!, file)),
	};
}

/** A file that cannot be had, for its name. */
const nothing = (name: string): DiskFile =>
	new DiskFile({ name, type: typeOf(name), size: 0 }, async function* () {});
