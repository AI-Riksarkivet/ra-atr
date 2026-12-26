/**
 * Pictures outside of a browser, with what bun has of its own. `Bun.Image` reads, turns, scales and writes them, but
 * hands out no pixels and cuts nothing out. A PNG that is not compressed holds the pixels as they are, and a BMP is
 * hardly more than pixels: that is how they come out and go in again.
 */
import type { Part, Size } from '@ra-atr/document';
import { isUpright, type Pictures, type Pixels } from '@ra-atr/reading';
import { inflateSync } from 'node:zlib';

/** The quality, 0 to 1, of a picture that is made to be read. */
const FOR_READING = 0.95;
/** The most pixels a picture may have: a scan of 600 dots an inch from an A2 sheet. */
const MOST_PIXELS = 150_000_000;

const open = async (picture: Blob): Promise<Bun.Image> =>
	new Bun.Image(await picture.arrayBuffer(), { maxPixels: MOST_PIXELS });

const asJpeg = (image: Bun.Image, quality: number): Promise<Blob> =>
	image.jpeg({ quality: Math.round(quality * 100) }).blob();

/** Its size once it is turned as its camera says. */
async function sizeOf(picture: Blob): Promise<Size | null> {
	try {
		const { width, height } = await (await open(picture)).metadata();
		return { width, height };
	} catch {
		return null;
	}
}

export const pictures: Pictures = {
	sizeOf,
	async smaller(picture, limit, { quality }) {
		const image = await open(picture);
		const { width, height } = await image.metadata();
		const scale = Math.min(1, limit / Math.max(width, height));
		const size = {
			width: Math.max(1, Math.round(width * scale)),
			height: Math.max(1, Math.round(height * scale)),
		};
		if (scale < 1) image.resize(size.width, size.height);
		return { picture: await asJpeg(image, quality), size, full: { width, height } };
	},
	async upright(picture) {
		return (await isUpright(picture)) ? picture : asJpeg(await open(picture), FOR_READING);
	},
};

/** The pixels of a picture, upright. */
export async function pixelsOf(picture: Blob): Promise<Pixels> {
	const png = await (await open(picture)).png({ compressionLevel: 0 }).bytes();
	const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
	const [width, height] = [view.getUint32(16), view.getUint32(20)];
	const pieces: Uint8Array[] = [];
	for (let at = 8; at < png.length;) {
		const length = view.getUint32(at);
		if (view.getUint32(at + 4) === IDAT) pieces.push(png.subarray(at + 8, at + 8 + length));
		at += 12 + length;
	}
	const rows = inflateSync(Buffer.concat(pieces));
	const data = new Uint8ClampedArray(width * height * 4);
	const row = width * 4;
	// Each row begins with the number of its filter, which is none.
	for (let y = 0; y < height; y++)
		data.set(rows.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)), y * row);
	return { data, width, height };
}

/** The name of the chunks of a PNG that hold its pixels. */
const IDAT = 0x49444154;

/** The part of a scan that is a page, upright, to be read. */
export async function partOf(scan: Blob, part: Part): Promise<Blob> {
	const { x, y, w, h } = part.rect;
	const isWhole = w === part.scan.width && h === part.scan.height;
	if (isWhole && part.turn === 0) return pictures.upright(scan);
	const image = isWhole
		? await open(scan)
		: new Bun.Image(bitmap(await pixelsOf(scan), x, y, w, h));
	return asJpeg(image.rotate(part.turn), FOR_READING);
}

/** Of the file's head and the picture's. */
const HEAD = 54;

/** A rectangle of a picture, as a BMP with 32 bits a pixel. */
function bitmap({ data, width }: Pixels, x: number, y: number, w: number, h: number): Uint8Array {
	const file = new Uint8Array(HEAD + w * h * 4);
	const head = new DataView(file.buffer);
	head.setUint16(0, 0x424d);
	head.setUint32(2, file.length, true);
	head.setUint32(10, HEAD, true);
	head.setUint32(14, HEAD - 14, true);
	head.setInt32(18, w, true);
	// From the top down.
	head.setInt32(22, -h, true);
	head.setUint16(26, 1, true);
	head.setUint16(28, 32, true);
	let to = HEAD;
	for (let line = y; line < y + h; line++)
		for (let at = (line * width + x) * 4, end = at + w * 4; at < end; at += 4) {
			file[to++] = data[at + 2]!;
			file[to++] = data[at + 1]!;
			file[to++] = data[at]!;
			file[to++] = 255;
		}
	return file;
}
