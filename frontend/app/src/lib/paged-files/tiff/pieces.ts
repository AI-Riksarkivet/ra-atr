/**
 * A page of a TIFF in the pieces that it is written in: strips below each other, or tiles. Each is given as pixels, or as
 * a JPEG, which a browser reads itself.
 */
import type { AnyBlob } from '#lib/disk-file.ts';
import { directoryAt, type Directory } from './directory.ts';
import { decodeFax, type Fax } from './fax.ts';
import { inflate, sumUp, unpackBits, unpackLzw } from './unpack.ts';

export type Piece = { x: number; y: number } & (
	| { width: number; rgba: Uint8ClampedArray<ArrayBuffer> }
	| { jpeg: Blob }
);

export interface Page {
	width: number;
	height: number;
	/** How it is to be turned or mirrored to be seen upright, as the format numbers it; 1 is as it is. */
	orientation: number;
	pieces: AsyncIterable<Piece>;
}

/** How the pieces are packed, as the format numbers it. */
const PLAIN = 1;
const LZW = 5;
const JPEG = 7;
const DEFLATE = 8;
const DEFLATE_BEFORE = 32946;
const PACKED_BITS = 32773;
const FAX: Readonly<Record<number, Fax['rows']>> = { 2: 'runs', 3: 'marked', 4: 'differences' };

/** What the numbers of a pixel say. */
const WHITE_IS_ZERO = 0;
const BLACK_IS_ZERO = 1;
const RGB = 2;
const PALETTE = 3;
const CMYK = 5;
const YCBCR = 6;
/** How many of them make its colour. There may be more, for what is seen through it, which paper is not. */
const COLOURS: Readonly<Record<number, number>> = {
	[WHITE_IS_ZERO]: 1,
	[BLACK_IS_ZERO]: 1,
	[RGB]: 3,
	[PALETTE]: 1,
	[CMYK]: 4,
};

/** The page is stored in a way that is not read here. */
const unknown = (how: string) => new Error(`A TIFF of another kind: ${how}`);

const JPEG_START = new Uint8Array([0xff, 0xd8]);
/** Comes next, and says that its colours are red, green and blue: a JPEG's are taken for something else. */
const JPEG_IS_RGB = new Uint8Array([
	0xff, 0xee, 0, 14, 65, 100, 111, 98, 101, 0, 100, 0, 0, 0, 0, 0,
]);

/** The page that is described there in the file (directory.ts, `pagesOf`). */
export async function pageAt(file: AnyBlob, at: number): Promise<Page> {
	const directory = await directoryAt(file, at);
	const one = numbersOf(directory);
	const [width, height] = [one('width', 0), one('height', 0)];
	if (width === 0 || height === 0) throw new Error('The page has no size.');
	return { width, height, orientation: one('orientation', 1), pieces: piecesOf(file, directory) };
}

const numbersOf =
	({ fields }: Directory) =>
	(name: keyof Directory['fields'], otherwise: number): number =>
		fields[name]?.[0] ?? otherwise;

async function* piecesOf(file: AnyBlob, directory: Directory): AsyncGenerator<Piece> {
	const { fields } = directory;
	const one = numbersOf(directory);
	const [width, height] = [one('width', 0), one('height', 0)];
	const isTiled = fields.tileOffsets !== undefined;
	const offsets = fields.tileOffsets ?? fields.stripOffsets ?? [];
	const counts = fields.tileByteCounts ?? fields.stripByteCounts ?? [];
	const across = one('tileWidth', width);
	const down = one(isTiled ? 'tileHeight' : 'rowsPerStrip', height);
	const inRow = Math.ceil(width / across);
	const count = inRow * Math.ceil(height / down);
	const paint = one('compression', PLAIN) === JPEG ? null : painterOf(directory);
	// The colours may stand apart: first all pieces of the one, and then all of the next.
	const planes = one('planarConfiguration', 1) === 2 ? one('samplesPerPixel', 1) : 1;
	if (!paint && planes > 1) throw unknown('a JPEG for each colour');
	if (offsets.length < count * planes) throw new Error('A part of the page is missing.');

	const bytesOf = await readerOf(file, offsets, counts);
	for (let i = 0; i < count; i++) {
		const [x, y] = [(i % inRow) * across, Math.floor(i / inRow) * down];
		if (paint) {
			const packed: Bytes[] = [];
			for (let plane = 0; plane < planes; plane++) packed.push(await bytesOf(i + plane * count));
			const rgba = await paint(packed, across, Math.min(down, height - y));
			yield { x, y, width: across, rgba };
		} else yield { x, y, jpeg: jpegOf(await bytesOf(i), directory) };
	}
}

type Bytes = Uint8Array<ArrayBuffer>;

/** Gives the bytes of a piece. They are read all at once where they stand together: there may be one for each row. */
async function readerOf(
	file: AnyBlob,
	offsets: readonly number[],
	counts: readonly number[],
): Promise<(piece: number) => Promise<Bytes>> {
	// A page in one piece does not always say how long that is.
	const endOf = (i: number): number =>
		counts[i] === undefined ? file.size : offsets[i] + counts[i];
	const start = offsets.reduce((least, offset) => Math.min(least, offset), Infinity);
	const end = offsets.reduce((most, _, i) => Math.max(most, endOf(i)), 0);
	const size = offsets.reduce((sum, offset, i) => sum + endOf(i) - offset, 0);
	const read = async (from: number, to: number) =>
		new Uint8Array(await file.slice(from, to).arrayBuffer());
	if (end - start > 2 * size) return (i) => read(offsets[i], endOf(i));
	const all = await read(start, end);
	return async (i) => all.subarray(offsets[i] - start, endOf(i) - start);
}

function jpegOf(piece: Bytes, directory: Directory): Blob {
	const isRgb = numbersOf(directory)('photometric', YCBCR) === RGB;
	// What all pieces have in common stands by itself, as a JPEG without a picture.
	const shared = new Uint8Array(directory.fields.jpegTables ?? []).slice(2, -2);
	const start = isRgb ? [JPEG_START, JPEG_IS_RGB] : [JPEG_START];
	return new Blob([...start, shared, piece.subarray(2)], { type: 'image/jpeg' });
}

type Painter = (
	packed: Bytes[],
	width: number,
	rows: number,
) => Promise<Uint8ClampedArray<ArrayBuffer>>;

/** Makes pixels of the bytes of a piece, which are given for each colour by itself where they stand apart. */
function painterOf(directory: Directory): Painter {
	const { isLittle, fields } = directory;
	const one = numbersOf(directory);
	const compression = one('compression', PLAIN);
	const samples = one('samplesPerPixel', 1);
	// Where it does not say so: a fax writes white as nothing, other programs black.
	const grey = FAX[compression] ? WHITE_IS_ZERO : BLACK_IS_ZERO;
	const photometric = one('photometric', samples < 3 ? grey : RGB);
	const bits = one('bitsPerSample', 1);
	const predictor = one('predictor', 1);
	/** How far the numbers of one colour are from each other. */
	const step = one('planarConfiguration', 1) === 2 ? 1 : samples;
	const colours = COLOURS[photometric] ?? Infinity;
	if (colours > samples) throw unknown(`photometric ${photometric}`);
	if (![1, 2, 4, 8, 16].includes(bits)) throw unknown(`${bits} bits a sample`);
	if (one('sampleFormat', 1) !== 1) throw unknown(`sample format ${one('sampleFormat', 1)}`);
	if (predictor > 2 || (predictor === 2 && bits < 8)) throw unknown(`predictor ${predictor}`);
	const isMirrored = one('fillOrder', 1) === 2;
	const looks = colours === 1 ? looksOf(photometric, bits, fields.colorMap) : null;

	async function unpack(packed: Bytes, size: number): Promise<Uint8Array> {
		switch (compression) {
			case PLAIN:
				return packed.length < size ? unpackPlain(packed, size) : packed;
			case LZW:
				return unpackLzw(packed, size);
			case PACKED_BITS:
				return unpackBits(packed, size);
			case DEFLATE:
			case DEFLATE_BEFORE:
				return inflate(packed, size);
			default:
				throw unknown(`compression ${compression}`);
		}
	}

	/** One in a byte; of those that have two, the upper one. */
	async function numbersIn(given: Bytes, inRow: number, rows: number): Promise<Uint8Array> {
		const packed = isMirrored ? given.map(mirrored) : given;
		const kind = FAX[compression];
		if (kind) {
			const isMixed = (one('t4Options', 0) & 1) === 1;
			return decodeFax(packed, inRow, rows, { rows: kind, isMixed });
		}
		const bytes = await unpack(packed, Math.ceil((inRow * bits) / 8) * rows);
		if (bits < 8) return spread(bytes, bits, inRow, rows);
		if (bits === 8) {
			if (predictor === 2) sumUp(bytes, inRow, step);
			return bytes;
		}
		const wide = new Uint16Array(inRow * rows);
		const [low, high] = isLittle ? [0, 1] : [1, 0];
		for (let i = 0; i < wide.length; i++) wide[i] = bytes[2 * i + low] | (bytes[2 * i + high] << 8);
		if (predictor === 2) sumUp(wide, inRow, step);
		const upper = new Uint8Array(wide.length);
		for (let i = 0; i < wide.length; i++) upper[i] = wide[i] >> 8;
		return upper;
	}

	return async (packed, width, rows) => {
		const numbers = await Promise.all(packed.map((each) => numbersIn(each, width * step, rows)));
		const rgba = new Uint8ClampedArray(width * rows * 4);
		if (looks) {
			const pixels = new Uint32Array(rgba.buffer);
			for (let i = 0; i < pixels.length; i++) pixels[i] = looks[numbers[0][i * step]];
			return rgba;
		}
		const [first, second, third, black] = Array.from({ length: colours }, (_, i) =>
			step === 1 ? numbers[i] : numbers[0].subarray(i),
		);
		for (let i = 0, to = 0; to < rgba.length; i += step, to += 4) {
			if (black) {
				// Inks, which take light away.
				const light = 1 - black[i] / 255;
				rgba[to] = (255 - first[i]) * light;
				rgba[to + 1] = (255 - second[i]) * light;
				rgba[to + 2] = (255 - third[i]) * light;
			} else {
				rgba[to] = first[i];
				rgba[to + 1] = second[i];
				rgba[to + 2] = third[i];
			}
			rgba[to + 3] = 255;
		}
		return rgba;
	};
}

/** A file that was cut short has black in place of the rest. */
function unpackPlain(packed: Bytes, size: number): Uint8Array {
	const out = new Uint8Array(size);
	out.set(packed);
	return out;
}

/** The byte with its lowest bit first. */
function mirrored(byte: number): number {
	let out = 0;
	for (let bit = 0; bit < 8; bit++) out |= ((byte >> bit) & 1) << (7 - bit);
	return out;
}

/** Numbers of a few bits, one in a byte. A row of them begins with a new byte. */
function spread(bytes: Uint8Array, bits: number, inRow: number, rows: number): Uint8Array {
	const out = new Uint8Array(inRow * rows);
	const rowBytes = Math.ceil((inRow * bits) / 8);
	const most = 2 ** bits - 1;
	for (let row = 0, to = 0; row < rows; row++)
		for (let i = 0; i < inRow; i++, to++) {
			const at = i * bits;
			out[to] = (bytes[row * rowBytes + (at >> 3)] >> (8 - bits - (at & 7))) & most;
		}
	return out;
}

/** What each number looks like, where a pixel is one: a grey, or a colour of the page's list. */
function looksOf(photometric: number, bits: number, list: readonly number[] = []): Uint32Array {
	const count = 2 ** Math.min(bits, 8);
	// Its numbers have two bytes, and some programs write only the lower one.
	const shift = list.some((number) => number > 255) ? 8 : 0;
	const colourOf = (n: number): number[] => {
		if (photometric === PALETTE)
			return [0, 1, 2].map((colour) => list[n + colour * count] >> shift);
		const grey = (255 * n) / (count - 1);
		return Array.from({ length: 3 }, () => (photometric === WHITE_IS_ZERO ? 255 - grey : grey));
	};
	return Uint32Array.from({ length: count }, (_, n) => {
		const [red, green, blue] = colourOf(n);
		return red | (green << 8) | (blue << 16) | (255 << 24);
	});
}
