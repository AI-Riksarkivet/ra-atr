/** Where a scan comes from: Riksarkivet, a folder that this server may read, or a person's hands. */
import type { Part, Size } from '@ra-atr/document';
import {
	fetchPageImage,
	findVolume,
	pageImageUrl,
	pageThumbUrl,
	pictureIdIn,
	type ArchiveVolume,
} from '@ra-atr/reading';
import { fileIn } from './folders.ts';
import { partOf, pictures } from './pictures.ts';
import { Refusal } from './refusal.ts';
import type { Reading } from './wire.ts';

export interface Scan {
	/** By which it can be asked for again: `A0065848_00010`, or its file's name. */
	name: string;
	/** What the archive says of its volume, and the numbers in it of the scan and of those beside it. */
	volume?: NonNullable<Reading['scan']['volume']> | undefined;
	size: Size;
	/** A small copy: enough to see which pages it shows. */
	small(): Promise<Blob>;
	/** The picture of a part of it, upright. */
	picture(part: Part): Promise<Blob>;
	/** Where anybody can have that picture; nowhere for one that is only here. */
	address(part: Part): string | undefined;
}

/** As high as the copies that the page finder learned from. */
const SMALL_HEIGHT = 440;

/** Whether it is all of the scan, the way up that it is. */
export const isWhole = ({ rect, turn, scan }: Part): boolean =>
	turn === 0 && rect.w === scan.width && rect.h === scan.height;

/** The country, a slash, and the rest: `SE/KrA/0082/I/1`. */
const REFERENCE_CODE = /^[A-Z]{2}\/\S/i;

/** Whether the archive is meant by it. */
export const isOfArchive = (source: string): boolean =>
	REFERENCE_CODE.test(source.trim()) || pictureIdIn(source) !== null;

/** What is said of a source that is none. */
const unknown = (source: string, hasFolders: boolean): string =>
	`"${source}" is neither an image ID of Riksarkivet’s (A0065848_00010) nor a reference code (SE/KrA/0082/I/1)${
		hasFolders ? ', nor a picture in the folders that can be read here: list_scans names those' : ''
	}.`;

/** `1–12, 14–20`: which scans a volume has. */
export function rangesIn(numbers: readonly number[]): string {
	const ranges: [from: number, to: number][] = [];
	for (const number of numbers) {
		const last = ranges.at(-1);
		if (last && number === last[1] + 1) last[1] = number;
		else ranges.push([number, number]);
	}
	return ranges.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`)).join(', ');
}

/** The scan with that number, of what `source` names; the number may stand in the source itself. */
export async function findScan(
	{ source, scan }: { source: string; scan?: number | undefined },
	folders: readonly string[],
): Promise<Scan> {
	// A picture of the archive's that lies in a folder is named as in the archive, and is at hand.
	const file = await fileIn(folders, source);
	if (file) return scanOfFile(file, source);
	if (!isOfArchive(source)) throw new Refusal(unknown(source, folders.length > 0));
	const { volume, page } = await findVolume(source);
	const number = scan ?? page;
	const has = `The volume ${volume.id} has the scans ${rangesIn(volume.pages.map((of) => of.number))}.`;
	if (number === undefined) throw new Refusal(`Say which scan to read. ${has}`);
	const at = volume.pages.findIndex((of) => of.number === number);
	if (at < 0) throw new Refusal(`There is no scan ${number}. ${has}`);
	return scanOfArchive(volume, at);
}

async function scanOfArchive(
	{ id, title, reference, date, pages }: ArchiveVolume,
	at: number,
): Promise<Scan> {
	const { number, size: said } = pages[at]!;
	const name = `${id}_${String(number).padStart(5, '0')}`;
	const picture = async (part?: Part): Promise<Blob> => {
		const found = await fetchPageImage(id, number, part);
		if (!found) throw new Refusal(`The archive does not give out the picture ${name}.`);
		return found;
	};
	const size = said ?? (await pictures.sizeOf(await picture()));
	if (!size) throw new Refusal(`The archive’s picture ${name} is damaged.`);
	return {
		name,
		// Some volumes have gaps in their numbers.
		volume: {
			id,
			title,
			reference,
			date,
			scan: number,
			before: pages[at - 1]?.number,
			after: pages[at + 1]?.number,
		},
		size,
		small: async () => (await fetch(pageThumbUrl(id, number, SMALL_HEIGHT))).blob(),
		picture: (part) => picture(isWhole(part) ? undefined : part),
		address: (part) => pageImageUrl(id, number, isWhole(part) ? undefined : part),
	};
}

/** A picture that lies here, or that somebody handed in. */
export async function scanOfFile(file: Blob, name: string): Promise<Scan> {
	const size = await pictures.sizeOf(file);
	if (!size)
		throw new Refusal(`"${name}" is no picture that can be read here: JPEG, PNG and WebP can.`);
	return {
		name,
		size,
		small: async () => {
			const longest = SMALL_HEIGHT * Math.max(1, size.width / size.height);
			return (await pictures.smaller(file, longest, { quality: 0.9 })).picture;
		},
		picture: (part) => partOf(file, part),
		address: () => undefined,
	};
}
