/**
 * ZIP files of any size. What is in one stays on the disk: a file is written out of the blobs that it is made of, and
 * read by the part that is asked for, so that a volume of some gigabytes needs no memory of that size. Those that are read
 * come from anywhere: nothing that one says of itself is believed before it was seen.
 *
 * The format is PKWARE's APPNOTE.TXT, with the 64-bit numbers of version 4.5 where a file is too large for the others.
 */
import { asFile, DamagedError, DiskFile, type AnyBlob, type AnyFile } from '#lib/disk-file.ts';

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
/** Its content is locked with a password. */
const LOCKED = 0x0001;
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

/** `before`: that of the bytes which come before these. */
function crcOf(bytes: Uint8Array, before = 0): number {
	let crc = before ^ FULL_32;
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

async function smaller(bytes: BufferSource): Promise<Uint8Array<ArrayBuffer>> {
	const { readable, writable } = new CompressionStream('deflate-raw');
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
		const held = shrinks ? new Blob([await smaller(bytes)]) : data;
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

/**
 * Why a file in a ZIP cannot be had: it is locked with a password, packed in a way that no browser unpacks, or not what the
 * list says.
 */
export type Unusable = 'locked' | 'packed' | 'broken';

/** Something in a ZIP, which is read when it is asked for. What was made smaller is refused where it is damaged. */
export interface Zipped {
	blob: () => Promise<AnyBlob>;
	text: () => Promise<string>;
	/** As a file of its own, of which no more is unpacked than what is read of it. */
	file: (name: string, type: string) => Promise<AnyFile>;
	/** All of the above reject then. */
	why?: Unusable;
}

/** No file gets smaller than by this. One that says so would fill the memory, or is damaged. */
const SMALLEST = 1032;
/** So much is unpacked at the most, in bytes; it may have to be in memory for a moment. */
const LARGEST = 2 ** 31;
/** A list of so many bytes names some hundred thousand files. */
const LONGEST_LIST = 2 ** 26;
/** So much is given to the browser to unpack at a time, in bytes: it makes all of it at once, up to a thousandfold. */
const FED = 2 ** 16;
/** So much at the most is read at a time of what is packed, and less at first: often only its beginning is asked for. */
const PIECE = 2 ** 22;
/** From here on into a file it is unpacked as a whole, and kept for so many ms after somebody has asked for a part of it. */
const FAR = 2 ** 20;
const KEPT_FOR = 20_000;

/** The letters from 128 on in the names that older programs write, as Windows has them in Western Europe (code page 850). */
const OLD_LETTERS =
	'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐' +
	'└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0';

function nameOf(bytes: Uint8Array, isUtf8: boolean): string {
	try {
		return new TextDecoder('utf-8', { fatal: !isUtf8 }).decode(bytes);
	} catch {
		return Array.from(bytes, (n) => (n < 128 ? String.fromCharCode(n) : OLD_LETTERS[n - 128])).join(
			'',
		);
	}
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
	if (size > LONGEST_LIST) throw new DamagedError('The list of files is too long.');
	const list = await viewOf(file, from, size);
	const files = new Map<string, Zipped>();
	let all = 0;
	for (let at = 0; at < list.byteLength;) {
		if (list.getUint32(at, true) !== CENTRAL)
			throw new DamagedError('The list of files is damaged.');
		const [flags, method] = [8, 10].map((field) => list.getUint16(at + field, true));
		const [name, extra, note] = [28, 30, 32].map((field) => list.getUint16(at + field, true));
		const sum = list.getUint32(at + 16, true);
		const [whole, held, start] = numbersOf(list, at, at + 46 + name, extra);
		const called = nameOf(new Uint8Array(list.buffer, at + 46, name), (flags & UTF_8) !== 0);
		all += held;
		// A small file could say of thousands that they all lie in the same place, and each would be unpacked.
		if (all > file.size) throw new DamagedError('There is more in the list than in the file.');
		const isStored = method === STORED;
		const why =
			flags & LOCKED
				? 'locked'
				: start + 30 + held > file.size || (isStored ? held !== whole : whole > held * SMALLEST)
					? 'broken'
					: !isStored && (method !== DEFLATED || whole > LARGEST)
						? 'packed'
						: undefined;
		const place = { file, called, start, name, held, whole, sum };
		files.set(called, why ? unusable(called, why) : isStored ? stored(place) : packed(place));
		at += 46 + name + extra + note;
	}
	return files;
}

/** Where a file lies in the ZIP, and what the list says of it. */
interface Place {
	file: AnyBlob;
	called: string;
	start: number;
	/** How many bytes its name takes. */
	name: number;
	/** How large it is there, and unpacked. */
	held: number;
	whole: number;
	sum: number;
}

function unusable(called: string, why: Unusable): Zipped {
	const refuse = () => Promise.reject(new DamagedError(`Not to be had (${why}): "${called}"`));
	return { blob: refuse, text: refuse, file: refuse, why };
}

/** Where the content of a file begins, by what stands before that. */
function contentOf(own: DataView, { start, called }: Place): number {
	if (own.getUint32(0, true) !== LOCAL)
		throw new DamagedError(`Not where it should be: "${called}"`);
	return start + 30 + own.getUint16(26, true) + own.getUint16(28, true);
}

/** One that lies there as it is. */
function stored(place: Place): Zipped {
	const { file, start, held } = place;
	const blob = async (): Promise<AnyBlob> => {
		const from = contentOf(await viewOf(file, start, 30), place);
		return file.slice(from, from + held);
	};
	return {
		blob,
		text: async () => (await blob()).text(),
		file: async (name, type) => asFile(await blob(), name, type),
	};
}

/** One that was made smaller. */
function packed(place: Place): Zipped {
	const { file, start, name: named, held, whole } = place;
	const all = async (): Promise<Blob> => {
		// All of it at once: each reading takes a browser a while. Few files have more than their name before it.
		let view = await viewOf(file, start, Math.min(30 + named + held, file.size - start));
		const from = contentOf(view, place);
		if (from !== start + 30 + named) view = await viewOf(file, from, held);
		const bytes = new Uint8Array(view.buffer, from === start + 30 + named ? 30 + named : 0);
		return blobOf(unpacked([bytes], place));
	};

	async function* pieces(): AsyncGenerator<Uint8Array<ArrayBuffer>> {
		const from = contentOf(await viewOf(file, start, 30), place);
		for (let at = 0; at < held;) {
			const size = Math.min(Math.max(at, FED), PIECE, held - at);
			yield new Uint8Array((await viewOf(file, from + at, size)).buffer);
			at += size;
		}
	}

	let kept: Promise<Blob> | null = null;
	let forgetting: ReturnType<typeof setTimeout> | undefined;
	/** All of it for whoever asks for one part after the other, as the reader of a PDF does. */
	async function whileAsked(): Promise<Blob> {
		clearTimeout(forgetting);
		const own = (kept ??= blobOf(unpacked(pieces(), place)));
		try {
			return await own;
		} finally {
			clearTimeout(forgetting);
			forgetting = setTimeout(() => (kept = null), KEPT_FOR);
		}
	}

	async function* read(from = 0, to = whole): AsyncGenerator<Uint8Array<ArrayBuffer>> {
		if (from >= to) return;
		if (from >= FAR) {
			yield new Uint8Array(await (await whileAsked()).slice(from, to).arrayBuffer());
			return;
		}
		let at = 0;
		for await (const piece of unpacked(pieces(), place)) {
			const next = at + piece.length;
			if (next > from) yield piece.subarray(Math.max(0, from - at), to - at);
			at = next;
			// Whoever wants it to its end is told where that is damaged.
			if (at >= to && to < whole) return;
		}
	}

	return {
		blob: all,
		text: async () => (await all()).text(),
		file: async (name, type) => new DiskFile({ name, type, size: whole }, read),
	};
}

/** The browser takes each piece as it comes, and keeps it outside of the page's own memory. */
const blobOf = async (pieces: AsyncIterable<Uint8Array<ArrayBuffer>>): Promise<Blob> =>
	new Blob(await Array.fromAsync(pieces, (piece) => new Blob([piece])));

type Pieces = Iterable<Uint8Array<ArrayBuffer>> | AsyncIterable<Uint8Array<ArrayBuffer>>;

/** What was made smaller, as it was, piece by piece. It fails where that is not what the list says. */
async function* unpacked(
	pieces: Pieces,
	{ called, whole, sum }: Place,
): AsyncGenerator<Uint8Array<ArrayBuffer>> {
	async function* fed(): AsyncGenerator<Uint8Array<ArrayBuffer>> {
		for await (const piece of pieces)
			for (let at = 0; at < piece.length; at += FED) yield piece.subarray(at, at + FED);
	}
	const feeding = fed();
	const source = new ReadableStream<BufferSource>(
		{
			async pull(into) {
				const { value, done } = await feeding.next();
				if (done) into.close();
				else into.enqueue(value);
			},
			cancel: async () => void (await feeding.return(undefined)),
		},
		{ highWaterMark: 0 },
	);
	const reader = source.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
	let [size, crc] = [0, 0];
	try {
		for (;;) {
			const { value, done } = await reader.read();
			if (done) break;
			size += value.length;
			if (size > whole) throw new DamagedError(`Larger than it says: "${called}"`);
			crc = crcOf(value, crc);
			yield value;
		}
	} catch (error) {
		// It says so with an error of this kind where it cannot make anything of it.
		throw error instanceof TypeError
			? new DamagedError(`Damaged: "${called}"`, { cause: error })
			: error;
	} finally {
		reader.cancel().catch(() => {});
	}
	// A byte that has changed on the way often gives other letters, and no error.
	if (size < whole || crc !== sum) throw new DamagedError(`Damaged: "${called}"`);
}

/**
 * How large the file is unpacked and in the ZIP, and where it begins, from its record in the list. A number that is too
 * large for its own field stands among the 64-bit ones in the extra fields, which hold those alone, in this order.
 */
function numbersOf(list: DataView, record: number, extras: number, size: number): number[] {
	const near = [24, 20, 42].map((field) => list.getUint32(record + field, true));
	if (!near.includes(FULL_32)) return near;
	for (let at = extras; at < extras + size; at += 4 + list.getUint16(at + 2, true)) {
		if (list.getUint16(at, true) !== 1) continue;
		let next = at + 4;
		return near.map((number) => {
			if (number !== FULL_32) return number;
			next += 8;
			return large(list, next - 8);
		});
	}
	throw new DamagedError('The list of files is damaged.');
}
