/** Draws a page of a TIFF. In a worker: it takes a tenth of a second and more. */
import { Halves } from '@ra-atr/page-viewer/halves';
import type { Drawn, Wanted } from '../index.ts';
import { uprightFrom, uprightSize } from './orientation.ts';
import { pageAt } from './pieces.ts';

/** The page that is described there in the file (directory.ts, `pagesOf`). */
export async function drawPage(
	file: Blob,
	at: number,
	{ height: most, quality }: Wanted,
): Promise<Drawn> {
	const page = await pageAt(file, at);
	const { width, height, orientation, pieces } = page;
	const stored = canvasOf(width, height);
	for await (const piece of pieces) {
		if ('jpeg' in piece) {
			const bitmap = await createImageBitmap(piece.jpeg);
			stored.drawImage(bitmap, piece.x, piece.y);
			bitmap.close();
		} else stored.putImageData(new ImageData(piece.rgba, piece.width), piece.x, piece.y);
	}
	const full = uprightSize(page);
	const scale = Math.min(1, most / full.height);
	let shown = stored;
	if (orientation !== 1 || scale < 1) {
		const across = Math.max(1, Math.round(full.width * scale));
		const down = Math.max(1, Math.round(full.height * scale));
		shown = canvasOf(across, down);
		shown.imageSmoothingQuality = 'high';
		shown.scale(across / full.width, down / full.height);
		shown.transform(...uprightFrom(orientation, { width, height }));
		shown.drawImage(new Halves(stored.canvas, page).at(scale), 0, 0, width, height);
	}
	return { picture: await shown.canvas.convertToBlob({ type: 'image/jpeg', quality }), full };
}

/** For a picture that is put there pixel by pixel and read again: a graphics card would be a detour. */
const canvasOf = (width: number, height: number): OffscreenCanvasRenderingContext2D =>
	new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
