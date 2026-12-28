/** What stands in a TIFF about its pages: for each a list of numbered fields (TIFF 6.0, and BigTIFF for the largest files). */
import type { AnyBlob } from '#lib/disk-file.ts';

/** The fields that are read, by the names that the format gives them. */
const FIELDS = {
	subfileType: 254,
	width: 256,
	height: 257,
	bitsPerSample: 258,
	compression: 259,
	photometric: 262,
	fillOrder: 266,
	stripOffsets: 273,
	orientation: 274,
	samplesPerPixel: 277,
	rowsPerStrip: 278,
	stripByteCounts: 279,
	planarConfiguration: 284,
	t4Options: 292,
	predictor: 317,
	colorMap: 320,
	tileWidth: 322,
	tileHeight: 323,
	tileOffsets: 324,
	tileByteCounts: 325,
	sampleFormat: 339,
	jpegTables: 347,
} as const;

type Field = keyof typeof FIELDS;

const NAMES = new Map<number, Field>(
	Object.entries(FIELDS).map(([name, number]) => [number, name as Field]),
);

/** The bytes of a number, by its type. Texts and fractions are not read. */
const BYTES: Readonly<Record<number, 1 | 2 | 4 | 8>> = { 1: 1, 3: 2, 4: 4, 7: 1, 16: 8 };

export interface Directory {
	/** The numbers of a file whose bytes are in the order of this one, the lower first. */
	isLittle: boolean;
	fields: Partial<Record<Field, number[]>>;
	/** Where that of the next page is; 0 after the last. */
	next: number;
}

/** It is no TIFF, or what it says of itself leads nowhere. */
const damaged = () => new Error('The file is damaged.');

/** Throws when it is read beyond the file's end. */
const viewOf = async (file: AnyBlob, from: number, size: number): Promise<DataView> =>
	new DataView(await file.slice(from, from + size).arrayBuffer());

interface Layout {
	isLittle: boolean;
	/** With places of eight bytes, for more than four gigabytes. */
	isBig: boolean;
	first: number;
}

async function layoutOf(file: AnyBlob): Promise<Layout> {
	const head = await viewOf(file, 0, 8);
	const order = head.getUint16(0);
	const isLittle = order === 0x4949;
	const version = head.getUint16(2, isLittle);
	if (!(isLittle || order === 0x4d4d) || !(version === 42 || version === 43)) throw damaged();
	const isBig = version === 43;
	const first = isBig
		? Number((await viewOf(file, 8, 8)).getBigUint64(0, isLittle))
		: head.getUint32(4, isLittle);
	return { isLittle, isBig, first };
}

function numberAt(view: DataView, at: number, bytes: 1 | 2 | 4 | 8, isLittle: boolean): number {
	switch (bytes) {
		case 1:
			return view.getUint8(at);
		case 2:
			return view.getUint16(at, isLittle);
		case 4:
			return view.getUint32(at, isLittle);
		case 8:
			return Number(view.getBigUint64(at, isLittle));
	}
}

/** What stands at that place about a page; of the fields only those in `wanted`. */
async function read(
	file: AnyBlob,
	{ isLittle, isBig }: Layout,
	at: number,
	wanted: (name: Field) => boolean = () => true,
): Promise<Directory> {
	const place = isBig ? 8 : 4;
	const head = isBig ? 8 : 2;
	const size = 4 + 2 * place;
	const count = numberAt(await viewOf(file, at, head), 0, head, isLittle);
	const entries = await viewOf(file, at + head, count * size + place);
	const fields: Directory['fields'] = {};
	for (let entry = 0; entry < count * size; entry += size) {
		const name = NAMES.get(entries.getUint16(entry, isLittle));
		const bytes = BYTES[entries.getUint16(entry + 2, isLittle)];
		if (!name || !bytes || !wanted(name)) continue;
		const length = numberAt(entries, entry + 4, place, isLittle);
		// A few of them stand there themselves.
		const isHere = length * bytes <= place;
		const from = entry + 4 + place;
		const numbers = isHere
			? entries
			: await viewOf(file, numberAt(entries, from, place, isLittle), length * bytes);
		fields[name] = Array.from({ length }, (_, i) =>
			numberAt(numbers, (isHere ? from : 0) + i * bytes, bytes, isLittle),
		);
	}
	return { isLittle, fields, next: numberAt(entries, count * size, place, isLittle) };
}

/** Where what the file says of each of its pages stands; rejects where it is no TIFF. */
export async function pagesOf(file: AnyBlob): Promise<number[]> {
	const layout = await layoutOf(file);
	const pages: number[] = [];
	const seen = new Set<number>();
	// One that leads back to an earlier one would go on for ever.
	for (let at = layout.first; at !== 0 && !seen.has(at);) {
		seen.add(at);
		const { fields, next } = await read(file, layout, at, (name) => name === 'subfileType');
		// Many programs put a small copy of a page or the shape of its ink beside it.
		if (((fields.subfileType?.[0] ?? 0) & 5) === 0) pages.push(at);
		at = next;
	}
	if (seen.size === 0) throw damaged();
	// A file of nothing else is seen for what there is.
	return pages.length > 0 ? pages : [...seen];
}

export const directoryAt = async (file: AnyBlob, at: number): Promise<Directory> =>
	read(file, await layoutOf(file), at);
