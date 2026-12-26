/** The picture of a page for the app in the chat, which cannot always fetch it itself. */
import { wholeOf, type Rect, type Size, type Turn } from '@ra-atr/document';
import { pictures } from './pictures.ts';
import { Refusal } from './refusal.ts';
import { findScan } from './scans.ts';
import type { PicturePiece } from './wire.ts';

/** As large as is worth looking at closely. */
const LONGEST_SIDE = 3000;
/** How many bytes a piece has: a chat hands on only so much at once. Divided by three, its base64 has no filling. */
const PIECE = 480_000;

export interface PictureWanted {
	/** The scan's name. */
	source: string;
	/** The part of it that is the page; unset: all of it. */
	part?: { rect: Rect; turn: Turn } | undefined;
	offset: number;
}

interface Made {
	size: Size;
	bytes: Uint8Array;
}

async function make({ source, part }: PictureWanted, folders: readonly string[]): Promise<Made> {
	const scan = await findScan({ source }, folders);
	const whole = wholeOf(scan.size);
	const { x, y, w, h } = part?.rect ?? whole.rect;
	const { width, height } = scan.size;
	if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > width || y + h > height)
		throw new Refusal(`"${source}" is ${width} × ${height} pixels large: that part is not on it.`);
	const picture = await scan.picture({ ...whole, ...part });
	const { picture: smaller, size } = await pictures.smaller(picture, LONGEST_SIDE, {
		quality: 0.9,
	});
	return { size, bytes: await smaller.bytes() };
}

/** The picture that was asked for last: its other pieces are asked for right after the first. */
let last: { key: string; made: Promise<Made> } | null = null;

export async function pieceOf(
	wanted: PictureWanted,
	folders: readonly string[],
): Promise<PicturePiece> {
	const { source, part, offset } = wanted;
	const key = JSON.stringify([source, part, folders]);
	if (last?.key !== key) last = { key, made: make(wanted, folders) };
	const { size, bytes } = await last.made.catch((error: unknown) => {
		last = null;
		throw error;
	});
	const next = offset + PIECE;
	return {
		mimeType: 'image/jpeg',
		...size,
		data: Buffer.from(bytes.subarray(offset, next)).toString('base64'),
		...(next < bytes.length && { next }),
	};
}
