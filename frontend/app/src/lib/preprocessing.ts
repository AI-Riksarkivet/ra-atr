import { resizeBilinear } from '@ra-atr/reading/preprocess';

/**
 * Letterbox-resize image to target size for YOLO.
 * Returns Float32Array in NCHW format plus scale/padding info.
 */
export function preprocessYolo(
	imageData: ImageData,
	targetSize: number,
): { tensor: Float32Array; scale: number; padX: number; padY: number } {
	const { width: origW, height: origH } = imageData;
	const scale = Math.min(targetSize / origW, targetSize / origH);
	const newW = Math.round(origW * scale);
	const newH = Math.round(origH * scale);
	const padX = (targetSize - newW) / 2;
	const padY = (targetSize - newH) / 2;

	// Use OffscreenCanvas for resize
	const canvas = new OffscreenCanvas(targetSize, targetSize);
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#808080'; // gray padding (YOLO convention)
	ctx.fillRect(0, 0, targetSize, targetSize);

	// Draw resized image onto canvas
	const srcCanvas = new OffscreenCanvas(origW, origH);
	const srcCtx = srcCanvas.getContext('2d')!;
	srcCtx.putImageData(imageData, 0, 0);
	ctx.drawImage(srcCanvas, padX, padY, newW, newH);

	const resized = ctx.getImageData(0, 0, targetSize, targetSize);
	const pixels = resized.data; // RGBA uint8

	// Convert to NCHW float32, normalized to [0, 1]
	const chw = new Float32Array(3 * targetSize * targetSize);
	for (let i = 0; i < targetSize * targetSize; i++) {
		chw[i] = pixels[i * 4] / 255.0; // R
		chw[targetSize * targetSize + i] = pixels[i * 4 + 1] / 255.0; // G
		chw[2 * targetSize * targetSize + i] = pixels[i * 4 + 2] / 255.0; // B
	}

	return { tensor: chw, scale, padX, padY };
}

/**
 * Resize and normalize a line image for a TrOCR encoder: the line is stretched to the model's fixed
 * width x height (384 x 384 for the first models, 1024 x 192 for Swedish Lion 2026). Returns Float32Array in
 * NCHW [1, 3, height, width] normalized with mean=0.5, std=0.5.
 *
 * The filter is that of the models' own processor, Pillow's. A canvas scales down more coarsely: with its pixels
 * Swedish Lion 2024 got 13.3 % of the characters wrong on 757 lines of Riksarkivet/eval_htr_out_of_domain_lines,
 * with these 11.4 %.
 */
export function preprocessTrOCR(
	line: Pick<ImageData, 'data' | 'width' | 'height'>,
	width = 384,
	height = 384,
): Float32Array {
	const rgb = resizeBilinear(line.data, line.width, line.height, 4, width, height);

	// NCHW, normalize: (pixel/255 - 0.5) / 0.5 = pixel/127.5 - 1.0
	const area = width * height;
	const chw = new Float32Array(3 * area);
	for (let i = 0; i < area; i++) {
		for (let c = 0; c < 3; c++) chw[c * area + i] = rgb[i * 3 + c] / 127.5 - 1.0;
	}
	return chw;
}

/** The picture's pixels. */
export async function decodeImage(picture: Blob): Promise<ImageData> {
	const bitmap = await createImageBitmap(picture);
	const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
	const ctx = canvas.getContext('2d')!;
	ctx.drawImage(bitmap, 0, 0);
	bitmap.close();
	return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** A part of a picture, which must lie inside it. */
export function cropImageData(
	{ data, width }: ImageData,
	x: number,
	y: number,
	w: number,
	h: number,
): ImageData {
	const part = new ImageData(w, h);
	for (let row = 0; row < h; row++) {
		const from = ((y + row) * width + x) * 4;
		part.data.set(data.subarray(from, from + w * 4), row * w * 4);
	}
	return part;
}
