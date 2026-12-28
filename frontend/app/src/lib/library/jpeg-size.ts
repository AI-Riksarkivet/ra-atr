/** The size of a JPEG by what stands before the picture itself: some hundred bytes, of a file of some megabytes. */
import type { Size } from '@ra-atr/document';
import type { AnyBlob } from '#lib/disk-file.ts';
import { uprightSize } from '#lib/paged-files/tiff/orientation.ts';

/** So much is read at a time, in bytes. What a scanner writes before the picture mostly fits into it. */
const PIECE = 2 ** 14;

/** Of a segment so much is looked at, or all of it, and more of the notes: what is wanted stands among their first. */
const LOOKED_AT = 9;
const OF_NOTES = 2 ** 10;

const BEGINNING = 0xffd8;
/** Where a camera or a scanner notes how it was held, in the form of a TIFF after six bytes. */
const NOTES = 0xffe1;
const NOTED = 0x45786966;
const ORIENTATION = 274;

/** The markers that a picture's size follows: all of `SOF`. Three others stand among them. */
const isFrame = (marker: number): boolean =>
	marker >= 0xffc0 && marker <= 0xffcf && ![0xffc4, 0xffc8, 0xffcc].includes(marker);

/**
 * The size that the picture is shown in; null for a file that is no JPEG, or that breaks off before it says it. `start` is
 * what has been read of it already.
 */
export async function jpegSize(file: AnyBlob, start?: ArrayBuffer): Promise<Size | null> {
	let orientation = 1;
	let from = 0;
	let piece = start ? new DataView(start) : await pieceOf(file, 0);
	if (piece.byteLength < 2 || piece.getUint16(0) !== BEGINNING) return null;
	for (let at = 2; ;) {
		if (at > from && at - from + neededAt(piece, at - from) > piece.byteLength) {
			from = at;
			piece = await pieceOf(file, from);
		}
		const here = at - from;
		if (here + LOOKED_AT > piece.byteLength) return null;
		const marker = piece.getUint16(here);
		if (isFrame(marker)) {
			const [height, width] = [piece.getUint16(here + 5), piece.getUint16(here + 7)];
			return width > 0 && height > 0 ? uprightSize({ width, height, orientation }) : null;
		}
		if (marker === NOTES) orientation = orientationIn(piece, here + 4) ?? orientation;
		// It may be filled up with bytes of ones before a marker.
		if (marker === 0xffff) at += 1;
		else if (marker > 0xff00) at += 2 + piece.getUint16(here + 2);
		else return null;
	}
}

/** So much is to be there of the segment that begins at that place. */
function neededAt(piece: DataView, at: number): number {
	const isNotes = at + 4 <= piece.byteLength && piece.getUint16(at) === NOTES;
	const ofNotes = isNotes ? Math.min(OF_NOTES, 2 + piece.getUint16(at + 2)) : 0;
	return Math.max(LOOKED_AT, ofNotes);
}

const pieceOf = async (file: AnyBlob, from: number): Promise<DataView> =>
	new DataView(await file.slice(from, from + PIECE).arrayBuffer());

/** What the notes that begin there say of it, by the number that TIFF has for it. */
function orientationIn(piece: DataView, start: number): number | undefined {
	const tiff = start + 6;
	const holds = (end: number): boolean => end <= piece.byteLength;
	if (!holds(tiff + 8) || piece.getUint32(start) !== NOTED) return;
	const isLittle = piece.getUint16(tiff) === 0x4949;
	const list = tiff + piece.getUint32(tiff + 4, isLittle);
	if (!holds(list + 2)) return;
	const end = list + 2 + 12 * piece.getUint16(list, isLittle);
	for (let at = list + 2; at < end && holds(at + 12); at += 12)
		if (piece.getUint16(at, isLittle) === ORIENTATION) return piece.getUint16(at + 8, isLittle);
}
