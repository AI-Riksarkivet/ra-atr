/**
 * ZIP files of any size. What is in one stays on the disk: a file is written out of the blobs that it is made of, and
 * read by the part that is asked for, so that a volume of some gigabytes needs no memory of that size.
 *
 * The format is PKWARE's APPNOTE.TXT, with the 64-bit numbers of version 4.5 where a file is too large for the others.
 */
import type { AnyBlob } from '#lib/disk-file.ts';

export interface Entry {
	/** With the folders that it is in: `pictures/00001.jpg`. */
	name: string;
	data: Blob;
	/** It gets smaller, as text does; a picture is already as small as it gets. */
	shrinks?: boolean;
}

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const END_64 = 0x06064b50;
const LOCATOR_64 = 0x07064b50;

const STORED = 0;
const DEFLATED = 8;
/** Names are in UTF-8. */
const UTF_8 = 0x0800;
/** The version of the format that a program has to know to read it. */
const [V_2, V_4_5] = [20, 45];

/** The largest number that the older fields hold; it says there that the number is in the newer ones. */
const FULL_32 = 0xffffffff;
const FULL_16 = 0xffff;

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c;
});

function crcOf(bytes: Uint8Array): number {
	let crc = FULL_32;
	for (let i = 0; i < bytes.length; i++) crc = CRC[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
	return (crc ^ FULL_32) >>> 0;
}

/** Numbers one after the other, each in so many bytes, the lowest first. */
function fields(...numbers: readonly [value: number, bytes: number][]): Uint8Array<ArrayBuffer> {
	const bytes = numbers.flatMap(([value, n]) =>
		Array.from({ length: n }, (_, i) => Math.floor(value / 2 ** (8 * i)) % 256),
	);
	return Uint8Array.from(bytes);
}

/** Two seconds are the least that it can tell apart, and 1980 is where it begins. */
const dosTime = (at: Date): number =>
	(at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1);
const dosDate = (at: Date): number =>
	((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();

/** The bytes made smaller, or as they were before that. */
async function through(
	bytes: BufferSource,
	{ readable, writable }: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
	const into = writable.getWriter();
	// What goes wrong here is told where it comes out.
	for (const step of [into.write(bytes), into.close()]) step.catch(() => {});
	return new Uint8Array(await new Response(readable).arrayBuffer());
}

/**
 * One file of all of them, in their order; they are asked for one by one. `full` is from where on numbers are written in
 * 64 bits, and is lower in a test.
 */
export async function zip(
	entries: AsyncIterable<Entry> | Iterable<Entry>,
	{ now = new Date(), full = FULL_32 }: { now?: Date; full?: number } = {},
): Promise<Blob> {
	const parts: BlobPart[] = [];
	const directory: BlobPart[] = [];
	let [size, count] = [0, 0];
	for await (const { name, data, shrinks } of entries) {
		const bytes = new Uint8Array(await data.arrayBuffer());
		const held = shrinks
			? new Blob([await through(bytes, new CompressionStream('deflate-raw'))])
			: data;
		const called = new TextEncoder().encode(name);
		const isFar = size >= full;
		const about: [number, number][] = [
			[isFar ? V_4_5 : V_2, 2],
			[UTF_8, 2],
			[shrinks ? DEFLATED : STORED, 2],
			[dosTime(now), 2],
			[dosDate(now), 2],
			[crcOf(bytes), 4],
			[held.size, 4],
			[data.size, 4],
			[called.length, 2],
		];
		const far = isFar ? fields([1, 2], [8, 2], [size, 8]) : fields();
		directory.push(
			fields([CENTRAL, 4], [V_4_5, 2], ...about, [far.length, 2], [0, 2], [0, 2], [0, 2], [0, 4]),
			fields([isFar ? FULL_32 : size, 4]),
			called,
			far,
		);
		const before = fields([LOCAL, 4], ...about, [0, 2]);
		parts.push(before, called, held);
		size += before.length + called.length + held.size;
		count++;
	}
	const listed = new Blob(directory);
	const end = size + listed.size;
	const isLarge = end >= full || count >= FULL_16;
	const large = isLarge
		? [
				fields(
					[END_64, 4],
					[44, 8],
					[V_4_5, 2],
					[V_4_5, 2],
					[0, 4],
					[0, 4],
					[count, 8],
					[count, 8],
				),
				fields([listed.size, 8], [size, 8]),
				fields([LOCATOR_64, 4], [0, 4], [end, 8], [1, 4]),
			]
		: [];
	const [n, length, from] = isLarge ? [FULL_16, FULL_32, FULL_32] : [count, listed.size, size];
	const last = fields([END, 4], [0, 2], [0, 2], [n, 2], [n, 2], [length, 4], [from, 4], [0, 2]);
	return new Blob([...parts, listed, ...large, last]);
}

/** Something in a ZIP, which is read when it is asked for. What was made smaller is refused where it is damaged. */
export interface Zipped {
	blob: () => Promise<AnyBlob>;
	text: () => Promise<string>;
}

const viewOf = async (
	file: AnyBlob,
	from: number,
	size: number,
): Promise<DataView<ArrayBuffer>> => {
	const part = await file.slice(from, from + size).arrayBuffer();
	if (part.byteLength < size) throw new Error('The file ends too early.');
	return new DataView(part);
};
const large = (view: DataView, at: number): number => Number(view.getBigUint64(at, true));

/** Where the list of what is in the file stands, and how long it is. */
async function directoryOf(file: AnyBlob): Promise<{ from: number; size: number }> {
	// It ends with a note of any length up to 64 KB, which few have.
	const tail = await viewOf(
		file,
		Math.max(0, file.size - 22 - FULL_16),
		Math.min(file.size, 22 + FULL_16),
	);
	let at = tail.byteLength - 22;
	while (at >= 0 && tail.getUint32(at, true) !== END) at--;
	if (at < 0) throw new Error('This is no ZIP file.');
	const [size, from] = [tail.getUint32(at + 12, true), tail.getUint32(at + 16, true)];
	const isLarge = at >= 20 && tail.getUint32(at - 20, true) === LOCATOR_64;
	if (!isLarge) return { from, size };
	const end = await viewOf(file, large(tail, at - 20 + 8), 56);
	return { from: large(end, 48), size: large(end, 40) };
}

/** What is in a ZIP, by its name. */
export async function unzip(file: AnyBlob): Promise<Map<string, Zipped>> {
	const { from, size } = await directoryOf(file);
	const list = await viewOf(file, from, size);
	const files = new Map<string, Zipped>();
	for (let at = 0; at < list.byteLength;) {
		if (list.getUint32(at, true) !== CENTRAL) throw new Error('The list of files is damaged.');
		const method = list.getUint16(at + 10, true);
		const [sum, held, whole] = [16, 20, 24].map((field) => list.getUint32(at + field, true));
		const [name, extra, note] = [28, 30, 32].map((field) => list.getUint16(at + field, true));
		const called = new TextDecoder().decode(new Uint8Array(list.buffer, at + 46, name));
		const near = list.getUint32(at + 42, true);
		// Only what is too large for its own field stands in the newer one, and nothing before the place is, here.
		const start = near === FULL_32 ? farPlace(list, at + 46 + name, extra) : near;
		if (held === FULL_32 || whole === FULL_32) throw new Error(`Too large: "${called}"`);
		/** Where its content begins, by what stands before that. */
		const contentOf = (own: DataView) =>
			start + 30 + own.getUint16(26, true) + own.getUint16(28, true);
		const stored = async (): Promise<AnyBlob> => {
			const from = contentOf(await viewOf(file, start, 30));
			return file.slice(from, from + held);
		};
		const unpacked = async (): Promise<Uint8Array<ArrayBuffer>> => {
			if (method !== DEFLATED) throw new Error(`Packed in an unknown way: "${called}"`);
			// All of it at once: each reading takes a browser a while. Few files have more than their name before it.
			let packed = await viewOf(file, start, 30 + name + held);
			const from = contentOf(packed);
			if (from !== start + 30 + name) packed = await viewOf(file, from, held);
			const bytes = await through(
				new Uint8Array(packed.buffer, packed.byteLength - held),
				new DecompressionStream('deflate-raw'),
			);
			// A byte that has changed on the way often gives other letters, and no error.
			if (crcOf(bytes) !== sum) throw new Error(`Damaged: "${called}"`);
			return bytes;
		};
		files.set(
			called,
			method === STORED
				? { blob: stored, text: async () => (await stored()).text() }
				: {
						blob: async () => new Blob([await unpacked()]),
						text: async () => new TextDecoder().decode(await unpacked()),
					},
		);
		at += 46 + name + extra + note;
	}
	return files;
}

/** Where a file begins, from the 64-bit numbers among its extra fields. */
function farPlace(list: DataView, from: number, size: number): number {
	for (let at = from; at < from + size; at += 4 + list.getUint16(at + 2, true))
		if (list.getUint16(at, true) === 1) return large(list, at + 4);
	throw new Error('The list of files is damaged.');
}
