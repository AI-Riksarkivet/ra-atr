/** Pictures as the browser takes them in: their size, small copies, and parts of them. */
import { pagePoint, partSize, type Part, type Rect, type Size } from '@ra-atr/document';
import { Halves } from '@ra-atr/page-viewer/halves';
import { isUpright } from '@ra-atr/reading';
import { asBlob, type AnyBlob } from '#lib/disk-file.ts';
import { jpegSize } from './jpeg-size.ts';

const TYPES: Readonly<Record<string, string>> = {
	pdf: 'application/pdf',
	tif: 'image/tiff',
	tiff: 'image/tiff',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	avif: 'image/avif',
	gif: 'image/gif',
	bmp: 'image/bmp',
};

/** The type of a file with that name; '' for none that is known. A browser gives it with a file, a disk does not. */
export const typeOf = (name: string): string =>
	TYPES[/\.(\w+)$/.exec(name)?.[1].toLowerCase() ?? ''] ?? '';

/** The height of a small copy: a gallery tile on a screen with two pixels a point. */
export const THUMB_HEIGHT = 440;

/** How high copies are for places that the small one is too coarse for. */
const LARGER = [880, 1760] as const;

/** How high a copy has to be for a scan that is drawn so many pixels high; null where the small one will do. */
export function copyFor(high: number): number | null {
	// Drawn a little larger than it is, a picture still looks sharp.
	const least = high / 1.25;
	if (least <= THUMB_HEIGHT) return null;
	return LARGER.find((height) => height >= least) ?? LARGER[1];
}

/**
 * A picture's size as its first bytes give it, without drawing it; null for a file that this browser does not know. The
 * rest of the file may be damaged.
 */
export const sizeAtStart = async (picture: AnyBlob): Promise<Size | null> =>
	// Most scans are JPEGs, and the browser would load the whole of each.
	(await jpegSize(picture)) ?? sizeAsImage(await asBlob(picture));

async function sizeAsImage(picture: Blob): Promise<Size | null> {
	const image = new Image();
	image.src = URL.createObjectURL(picture);
	try {
		await new Promise((resolve, reject) => {
			image.onload = resolve;
			image.onerror = reject;
		});
		return { width: image.naturalWidth, height: image.naturalHeight };
	} catch {
		return null;
	} finally {
		URL.revokeObjectURL(image.src);
	}
}

/** A picture's size in pixels; null for a file this browser cannot show. */
export async function sizeOf(picture: Blob): Promise<Size | null> {
	try {
		const bitmap = await createImageBitmap(picture);
		const size = { width: bitmap.width, height: bitmap.height };
		bitmap.close();
		return size;
	} catch {
		return null;
	}
}

/**
 * The picture as a JPEG whose longer side is at most `limit` (whose height is, with `by: 'height'`), its size, and the
 * size of the `full` picture.
 */
export async function smaller(
	picture: Blob,
	limit: number,
	{ by = 'side', quality = 0.8 }: { by?: 'side' | 'height'; quality?: number } = {},
): Promise<{ picture: Blob; size: Size; full: Size }> {
	const full = await createImageBitmap(picture);
	try {
		const longest = by === 'height' ? full.height : Math.max(full.width, full.height);
		const scale = Math.min(1, limit / longest);
		const size = {
			width: Math.max(1, Math.round(full.width * scale)),
			height: Math.max(1, Math.round(full.height * scale)),
		};
		const canvas = new OffscreenCanvas(size.width, size.height);
		const context = canvas.getContext('2d')!;
		context.imageSmoothingQuality = 'high';
		// Transparent parts of a PNG are paper, not black.
		context.fillStyle = '#fff';
		context.fillRect(0, 0, size.width, size.height);
		context.drawImage(new Halves(full, full).at(scale), 0, 0, size.width, size.height);
		return {
			picture: await canvas.convertToBlob({ type: 'image/jpeg', quality }),
			size,
			full: { width: full.width, height: full.height },
		};
	} finally {
		full.close();
	}
}

/**
 * The picture with its pixels as it is seen. A browser turns a photo as its camera says; a server may not, and would
 * answer with places on a page that lies on its side.
 */
export async function upright(picture: Blob): Promise<Blob> {
	if (await isUpright(picture)) return picture;
	return (await smaller(picture, Infinity, { quality: 0.95 })).picture;
}

/** What a canvas is turned by, clockwise in quarters: exact, where an angle would leave the edges a little soft. */
const TURNS = [
	[1, 0],
	[0, 1],
	[-1, 0],
	[0, -1],
] as const;

/** Whatever is drawn from now on is only seen inside the page's outline. */
function keepWithin(context: OffscreenCanvasRenderingContext2D, part: Part): void {
	if (!part.outline) return;
	context.beginPath();
	for (const corner of part.outline) {
		const { x, y } = pagePoint(part, corner);
		context.lineTo(x, y);
	}
	context.clip('evenodd');
}

/** The picture of a page that was cut out as a rectangle, blank outside of the page's outline. */
export async function withinOutline(picture: Blob, part: Part): Promise<Blob> {
	if (!part.outline) return picture;
	const { rect: _, turn: __, ...rest } = part;
	const [size, corners] = [partSize(part), part.outline.map((at) => pagePoint(part, at))];
	const rect = { x: 0, y: 0, w: size.width, h: size.height };
	return partOf(picture, { ...rest, rect, turn: 0, scan: size, outline: corners });
}

/**
 * The part of a scan that is a page, upright, as a JPEG. It has the part's size also where the picture's size is not the
 * one that the scan was said to have: what is read on the page stands in the part's own pixels.
 */
export async function partOf(picture: Blob, part: Part): Promise<Blob> {
	const full = await createImageBitmap(picture);
	try {
		const { width, height } = partSize(part);
		const canvas = new OffscreenCanvas(width, height);
		const context = canvas.getContext('2d')!;
		context.imageSmoothingQuality = 'high';
		context.fillStyle = '#fff';
		context.fillRect(0, 0, width, height);
		keepWithin(context, part);
		const [cos, sin] = TURNS[part.turn / 90];
		context.setTransform(cos, sin, -sin, cos, width / 2, height / 2);
		const { x, y, w, h } = part.rect;
		const [across, down] = [full.width / part.scan.width, full.height / part.scan.height];
		context.drawImage(full, x * across, y * down, w * across, h * down, -w / 2, -h / 2, w, h);
		return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
	} finally {
		full.close();
	}
}

/**
 * These places of a page as JPEGs, each as it is given to a model that reads line by line. `page`: the size that the
 * places are in, where the picture may have another one. It is opened once for all of them. None is longer than `most` on
 * its longer side.
 */
export async function cutPlaces(
	picture: Blob,
	page: Size | undefined,
	places: readonly Rect[],
	{ most = Infinity, quality = 0.95 }: { most?: number; quality?: number } = {},
): Promise<Blob[]> {
	const full = await createImageBitmap(picture);
	try {
		const { width, height } = page ?? full;
		const [across, down] = [full.width / width, full.height / height];
		const cuts: Blob[] = [];
		const halves = new Halves(full, full);
		for (const { x, y, w, h } of places) {
			const scale = Math.min(1, most / Math.max(w * across, h * down));
			const canvas = new OffscreenCanvas(
				Math.max(1, Math.round(w * across * scale)),
				Math.max(1, Math.round(h * down * scale)),
			);
			const context = canvas.getContext('2d')!;
			context.fillStyle = '#fff';
			context.fillRect(0, 0, canvas.width, canvas.height);
			if (scale === 1) context.drawImage(full, -Math.round(x * across), -Math.round(y * down));
			else {
				const from = halves.at(scale) as ImageBitmap | OffscreenCanvas;
				const [wide, high] = [from.width / width, from.height / height];
				const { width: toWide, height: toHigh } = canvas;
				context.imageSmoothingQuality = 'high';
				context.drawImage(from, x * wide, y * high, w * wide, h * high, 0, 0, toWide, toHigh);
			}
			// oxlint-disable-next-line no-await-in-loop -- one after the other, so that few are in memory at a time
			cuts.push(await canvas.convertToBlob({ type: 'image/jpeg', quality }));
		}
		return cuts;
	} finally {
		full.close();
	}
}

/** A cut-out of the picture, as a PNG: alone, or in its place on a larger sheet that is blank round it. */
export async function cutOut(picture: Blob, part: Rect, sheet: Rect = part): Promise<Blob> {
	const full = await createImageBitmap(picture);
	try {
		const [x, y, w, h] = [sheet.x, sheet.y, sheet.w, sheet.h].map(Math.round);
		const canvas = new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
		const context = canvas.getContext('2d')!;
		if (sheet !== part) {
			context.fillStyle = 'white';
			context.fillRect(0, 0, w, h);
			context.rect(part.x - x, part.y - y, part.w, part.h);
			context.clip();
		}
		context.drawImage(full, -x, -y);
		return await canvas.convertToBlob({ type: 'image/png' });
	} finally {
		full.close();
	}
}
