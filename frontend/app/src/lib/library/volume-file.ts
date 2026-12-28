/**
 * A volume as a file of its own, to take to another computer or to put away: its pictures where they are the person's
 * own, and what the browser keeps of each scan. It is a ZIP, so that the pictures can be had without this app:
 *
 *     volume.json               what the volume is, and which version of this format the file has
 *     pictures/00001 page.jpg   the files as they were opened, by the number of the scan; a PDF's by its first page's
 *     text/00001.json           what was read on the scan and what a person did to it, as in shelf.ts
 *     versions/00001 v-1a.json  what stands in one of its other texts, which are listed there
 *
 * The pictures of an archive's volume are not in it: they are fetched from there again.
 */
import { fileName } from '@ra-atr/document';
import { asFile, isReadable, type AnyFile } from '#lib/disk-file.ts';
import { inLanes } from '#lib/lanes.ts';
import { documentOf } from '#lib/scans/pages.ts';
import type { TextVersion } from '#lib/types.ts';
import type { Content } from './content.ts';
import { typeOf } from './pictures.ts';
import { asScan, asText, asVolume } from './saved-shape.ts';
import type { KeptScan, KeptVolume } from './shelf.ts';
import { unzip, zip, type Entry, type Zipped } from './zip.ts';

/** What the file's name ends with. A browser that unpacks what it has downloaded leaves it as it is. */
export const VOLUME_FILE = '.ra-atr';

const FORMAT = 'ra-atr volume';
/** Raised when a file of the format before can no longer be read as it is. */
const VERSION = 1;

interface Head {
	format: typeof FORMAT;
	version: number;
	/** When it was saved. */
	at: string;
	volume: KeptVolume;
}

export interface SavedScan {
	scan: KeptScan;
	/**
	 * The file that was opened; null where it is not the person's own, or cannot be had, and for the second page of a file
	 * and those after it.
	 */
	picture: Blob | null;
	/** It is the person's own, and cannot be had. */
	isMissing?: boolean;
	/** What stands in its versions, where it has any. */
	texts?: { version: TextVersion; text: Content }[];
}

/** One of a scan's other texts, which is read from the file when it is asked for; rejects where that is none. */
export interface SavedText {
	pageNumber: number;
	version: TextVersion;
	open: () => Promise<Content>;
}

export interface SavedVolume {
	at: Date;
	volume: KeptVolume;
	/** Those of which something is known, without their versions. */
	scans: KeptScan[];
	texts: SavedText[];
	/** By the numbers of the scans. */
	pictures: Map<number, AnyFile>;
	/** What should be in the file and is not, or is damaged there, by the numbers of the scans. */
	missing: {
		/** Their text, with all that was done to it. */
		texts: number[];
		/** One or several of their other texts. */
		versions: number[];
		/** Their pictures, where these are the person's own. */
		pictures: number[];
	};
}

/** A file that no volume can be opened from. */
export class VolumeFileError extends Error {
	constructor(
		/** It cannot be read from the disk; it is none of ours, or damaged; or a later version of the app has saved it. */
		readonly why: 'gone' | 'other' | 'newer',
		/** What the file is called. */
		readonly file: string,
		options?: ErrorOptions,
	) {
		super(why, options);
		this.name = 'VolumeFileError';
	}
}

/** What was read, as text: the places where a model looked are lists of plain numbers there. */
const asJson = (value: unknown): string =>
	JSON.stringify(value, (_, each: unknown) => {
		if (each instanceof Float32Array) return Array.from(each, (n) => Math.round(n * 1000) / 1000);
		// JSON has no such numbers, and the page would not be taken for one with nothing in its place.
		return typeof each === 'number' && !Number.isFinite(each) ? 0 : each;
	});

const json = (value: unknown): Pick<Entry, 'data' | 'shrinks'> => ({
	data: new Blob([asJson(value)]),
	shrinks: true,
});

const numbered = (n: number): string => String(n).padStart(5, '0');
const textOf = (n: number): string => `text/${numbered(n)}.json`;
const versionIn = (n: number, { id }: TextVersion): string => `versions/${numbered(n)} ${id}.json`;
/** By the file's own name: that of a page in it says something else. */
function pictureName({ pageNumber, name }: KeptScan, picture: Blob): string {
	const own = picture instanceof File ? picture.name : name;
	return `pictures/${numbered(pageNumber)} ${fileName(own)}${/\.\w+$/.exec(own)?.[0] ?? ''}`;
}

/** The file, made of the volume and its scans, which are asked for one by one. */
export function writeVolume(
	volume: KeptVolume,
	scans: AsyncIterable<SavedScan>,
	now = new Date(),
): Promise<Blob> {
	async function* entries(): AsyncGenerator<Entry> {
		const head: Head = { format: FORMAT, version: VERSION, at: now.toISOString(), volume };
		yield { name: 'volume.json', ...json(head) };
		for await (const { scan, picture, texts = [] } of scans) {
			if (picture) yield { name: pictureName(scan, picture), data: picture };
			yield { name: textOf(scan.pageNumber), ...json(scan) };
			for (const { version, text } of texts)
				yield { name: versionIn(scan.pageNumber, version), ...json(text) };
		}
	}
	return zip(entries(), { now });
}

/** So many texts are read at a time: the browser takes a while to hand each of them over. */
const AT_A_TIME = 8;

/**
 * What a file holds; rejects with a `VolumeFileError`. The pictures stay in it until each is asked for. `onread` is told
 * how much of it has been read, from 0 to 1.
 */
export async function readVolume(
	file: AnyFile,
	onread: (share: number) => void = () => {},
): Promise<SavedVolume> {
	if (!(await isReadable(file))) throw new VolumeFileError('gone', file.name);
	let files: Map<string, Zipped>;
	let saved: SavedVolume;
	try {
		files = await unzip(file);
		const { format, version, at, volume } = (await jsonIn(files, 'volume.json')) as Head;
		if (format !== FORMAT) throw new Error('It is of another kind.');
		if (version > VERSION) throw new VolumeFileError('newer', file.name);
		saved = {
			at: new Date(at),
			volume: asVolume(volume),
			scans: [],
			texts: [],
			pictures: new Map(),
			missing: { texts: [], versions: [], pictures: [] },
		};
	} catch (cause) {
		throw cause instanceof VolumeFileError
			? cause
			: new VolumeFileError('other', file.name, { cause });
	}
	const { volume, missing } = saved;
	const all = volume.pages.map(({ number }) => number);
	const numbers = all.filter((number) => files.has(textOf(number)));
	for (let at = 0; at < numbers.length; at += AT_A_TIME) {
		const some = numbers.slice(at, at + AT_A_TIME);
		const read = await Promise.all(
			some.map((number) => withTexts(files, volume.id, number).catch(() => null)),
		);
		for (const [i, found] of read.entries()) {
			if (found) {
				saved.scans.push(found.scan);
				saved.texts.push(...found.texts);
			}
			if (!found) missing.texts.push(some[i]);
			else if (!found.isWhole) missing.versions.push(some[i]);
		}
		onread((at + some.length) / numbers.length);
	}
	const listed = [...files].flatMap(([path, { blob }]) => {
		const [, number, name] = /^pictures\/(\d+) (.*)$/.exec(path) ?? [];
		return number ? [{ number: Number(number), name, blob }] : [];
	});
	const pictures: AnyFile[] = [];
	await inLanes(listed, async ({ name, blob }, i) => {
		pictures[i] = asFile(await blob(), name, typeOf(name));
	});
	saved.pictures = new Map(listed.map(({ number }, i) => [number, pictures[i]]));
	if (volume.kind === 'files')
		missing.pictures = all.filter((n) => !saved.pictures.has(documentOf(volume, n)?.first ?? n));
	return saved;
}

/** A scan without its versions, and those of them whose text can be read. */
async function withTexts(
	files: ReadonlyMap<string, Zipped>,
	volumeId: string,
	number: number,
): Promise<{ scan: KeptScan; texts: SavedText[]; isWhole: boolean }> {
	const { versions = [], ...scan } = await scanIn(files, volumeId, number);
	const texts: SavedText[] = [];
	for (const version of versions) {
		const name = versionIn(number, version);
		// Unpacked only, which is quick. It is read when it is asked for: all of them would be much to hold.
		const isWhole = await files
			.get(name)
			?.text()
			.then(() => true)
			.catch(() => false);
		const open = async () => asText(await jsonIn(files, name));
		if (isWhole) texts.push({ pageNumber: number, version, open });
	}
	return { scan, texts, isWhole: texts.length === versions.length };
}

async function scanIn(
	files: ReadonlyMap<string, Zipped>,
	volumeId: string,
	number: number,
): Promise<KeptScan> {
	const scan = asScan(await jsonIn(files, textOf(number)));
	for (const page of [scan, scan.right ?? scan])
		if (page.volumeId !== volumeId || page.pageNumber !== number)
			throw new Error('It is of another page.');
	return scan;
}

async function jsonIn(files: ReadonlyMap<string, Zipped>, name: string): Promise<unknown> {
	const file = files.get(name);
	if (!file) throw new Error(`Missing: "${name}"`);
	return JSON.parse(await file.text());
}
