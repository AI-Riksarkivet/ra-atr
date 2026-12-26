/**
 * The reader's image preprocessing and position weights, restated from Python so that they give the same numbers:
 *
 * - `hf_nemotron_parse_processor.NemotronParseImageProcessor.preprocess` (navit_packing, do_normalize) of the model
 *   folder, with Pillow's `Image.resize(BILINEAR)` (src/libImaging/Resample.c, 8 bits a channel);
 * - `runs/htr/onnx/run_onnx.py` `position_weights`.
 *
 * No imports: runs in the worker and in the Node check (`test/step_a.ts`), which compares it with the Python
 * processor.
 */

export const PATCH = 16;
export const SOURCE_GRID = 128;
/** preprocessor_config.json size.longest_edge = [2048, 1664]. */
export const TARGET_HEIGHT = 2048;
export const TARGET_WIDTH = 1664;
export const IMAGE_MEAN = [0.48145466, 0.4578275, 0.40821073] as const;
export const IMAGE_STD = [0.26862954, 0.26130258, 0.27577711] as const;

/** Resample.c PRECISION_BITS. */
const PRECISION_BITS = 32 - 8 - 2;

export type Pixels = Uint8Array | Uint8ClampedArray;

/** One page as the processor returns it. */
export interface Page {
	/** [rows * cols, 768]: a patch is [3, 16, 16] flattened. */
	pixelValues: Float32Array;
	rows: number;
	cols: number;
	/** The padded [height, width] (image_sizes). */
	imageSize: [number, number];
	/** The [height, width] before padding (content_sizes): boxes are fractions of this. */
	contentSize: [number, number];
	/** The [height, width] of the decoded image. */
	originalSize: [number, number];
}

/** `_resize_with_aspect_ratio`: the size the page is shrunk to (never enlarged). Returns [height, width]. */
export function resizeTarget(height: number, width: number): [number, number] {
	const aspect = width / height;
	let newHeight = height;
	let newWidth = width;
	if (height > TARGET_HEIGHT) {
		newHeight = TARGET_HEIGHT;
		newWidth = Math.trunc(newHeight * aspect);
	}
	if (newWidth > TARGET_WIDTH) {
		newWidth = TARGET_WIDTH;
		newHeight = Math.trunc(newWidth / aspect);
	}
	return [newHeight, newWidth];
}

interface Coefficients {
	ksize: number;
	/** [out][2]: the first source index and the number of taps. */
	bounds: Int32Array;
	/** [out][ksize]: 22-bit fixed-point weights. */
	kk: Int32Array;
}

/** Resample.c `precompute_coeffs` + `normalize_coeffs_8bpc` for the bilinear filter over the whole axis. */
function resampleCoefficients(inSize: number, outSize: number): Coefficients {
	const scale = inSize / outSize;
	const filterScale = Math.max(scale, 1.0);
	const support = 1.0 * filterScale; // the bilinear filter's support is 1
	const ksize = Math.ceil(support) * 2 + 1;
	const bounds = new Int32Array(outSize * 2);
	const kk = new Int32Array(outSize * ksize);
	const k = new Float64Array(ksize);
	const ss = 1.0 / filterScale;
	for (let xx = 0; xx < outSize; xx++) {
		const center = (xx + 0.5) * scale;
		let xmin = Math.trunc(center - support + 0.5);
		if (xmin < 0) xmin = 0;
		let xmax = Math.trunc(center + support + 0.5);
		if (xmax > inSize) xmax = inSize;
		xmax -= xmin;
		let ww = 0.0;
		for (let x = 0; x < xmax; x++) {
			let t = (x + xmin - center + 0.5) * ss;
			if (t < 0.0) t = -t;
			const w = t < 1.0 ? 1.0 - t : 0.0;
			k[x] = w;
			ww += w;
		}
		for (let x = 0; x < xmax; x++) {
			const value = ww !== 0.0 ? k[x]! / ww : k[x]!;
			kk[xx * ksize + x] = Math.trunc((value < 0 ? -0.5 : 0.5) + value * (1 << PRECISION_BITS));
		}
		bounds[xx * 2] = xmin;
		bounds[xx * 2 + 1] = xmax;
	}
	return { ksize, bounds, kk };
}

function clip8(value: number): number {
	const shifted = value >> PRECISION_BITS;
	return shifted < 0 ? 0 : shifted > 255 ? 255 : shifted;
}

/**
 * Pillow's `Image.resize((newWidth, newHeight), BILINEAR)` of an 8-bit RGB image: a horizontal pass, rounded to
 * 8 bits, then a vertical pass, both in 22-bit fixed point.
 *
 * `pixels` is interleaved with `channels` bytes a pixel (3 or 4; R, G, B are read). Returns interleaved RGB.
 */
export function resizeBilinear(
	pixels: Pixels,
	width: number,
	height: number,
	channels: number,
	newWidth: number,
	newHeight: number,
): Uint8Array {
	const half = 1 << (PRECISION_BITS - 1);
	let source: Pixels = pixels;
	let sourceChannels = channels;
	let sourceWidth = width;
	const vertical = resampleCoefficients(height, newHeight);
	if (newWidth !== width) {
		const { ksize, bounds, kk } = resampleCoefficients(width, newWidth);
		// Only the rows that the vertical pass reads are resampled (Resample.c ybox_first, ybox_last).
		const first = vertical.bounds[0]!;
		const last = vertical.bounds[newHeight * 2 - 2]! + vertical.bounds[newHeight * 2 - 1]!;
		for (let i = 0; i < newHeight; i++) vertical.bounds[i * 2]! -= first;
		const rows = last - first;
		const out = new Uint8Array(rows * newWidth * 3);
		for (let yy = 0; yy < rows; yy++) {
			const rowStart = (yy + first) * width * channels;
			let target = yy * newWidth * 3;
			for (let xx = 0; xx < newWidth; xx++) {
				const xmax = bounds[xx * 2 + 1]!;
				const base = xx * ksize;
				let s0 = half;
				let s1 = half;
				let s2 = half;
				let at = rowStart + bounds[xx * 2]! * channels;
				for (let x = 0; x < xmax; x++) {
					const weight = kk[base + x]!;
					s0 += pixels[at]! * weight;
					s1 += pixels[at + 1]! * weight;
					s2 += pixels[at + 2]! * weight;
					at += channels;
				}
				out[target++] = clip8(s0);
				out[target++] = clip8(s1);
				out[target++] = clip8(s2);
			}
		}
		source = out;
		sourceChannels = 3;
		sourceWidth = newWidth;
	}
	if (newHeight !== height || source === pixels) {
		// The vertical pass; with nothing to resize it copies the three channels out (its weights are then 1).
		const { ksize, bounds, kk } = vertical;
		const out = new Uint8Array(newHeight * sourceWidth * 3);
		const stride = sourceWidth * sourceChannels;
		for (let yy = 0; yy < newHeight; yy++) {
			const ymax = bounds[yy * 2 + 1]!;
			const base = yy * ksize;
			let target = yy * sourceWidth * 3;
			for (let xx = 0; xx < sourceWidth; xx++) {
				let s0 = half;
				let s1 = half;
				let s2 = half;
				let at = bounds[yy * 2]! * stride + xx * sourceChannels;
				for (let y = 0; y < ymax; y++) {
					const weight = kk[base + y]!;
					s0 += source[at]! * weight;
					s1 += source[at + 1]! * weight;
					s2 += source[at + 2]! * weight;
					at += stride;
				}
				out[target++] = clip8(s0);
				out[target++] = clip8(s1);
				out[target++] = clip8(s2);
			}
		}
		return out;
	}
	return source as Uint8Array;
}

let normalization: Float32Array | undefined;

/** [256][3] float32: torchvision ToTensor (byte / 255 in float32), then (value - mean) / std in float32. */
function normalizationTable(): Float32Array {
	const table = new Float32Array(256 * 3);
	for (let channel = 0; channel < 3; channel++) {
		const mean = Math.fround(IMAGE_MEAN[channel]!);
		const std = Math.fround(IMAGE_STD[channel]!);
		for (let value = 0; value < 256; value++) {
			table[value * 3 + channel] = Math.fround(Math.fround(Math.fround(value / 255) - mean) / std);
		}
	}
	return table;
}

/** The patch grid of an image of this size (after the shrink and the padding), without touching pixels. */
export function gridOf(width: number, height: number): { rows: number; cols: number } {
	const [contentHeight, contentWidth] = resizeTarget(height, width);
	return {
		rows: Math.floor((contentHeight + 15) / 16),
		cols: (Math.floor((contentWidth + 63) / 64) * 64) / PATCH,
	};
}

/**
 * One decoded image -> the processor's tensors. `pixels` is interleaved RGB or RGBA (alpha is ignored, as
 * `convert('RGB')` drops it).
 */
export function preprocess(pixels: Pixels, width: number, height: number, channels = 4): Page {
	if (pixels.length !== width * height * channels) {
		throw new Error('preprocess: the pixel count does not match the size');
	}
	const table = (normalization ??= normalizationTable());
	const [contentHeight, contentWidth] = resizeTarget(height, width);
	const resized = contentHeight !== height || contentWidth !== width;
	const source = resized
		? resizeBilinear(pixels, width, height, channels, contentWidth, contentHeight)
		: pixels;
	const step = resized ? 3 : channels;
	// _pad_to_navit_grid: white below and to the right, to a multiple of 16 rows and of 64 columns of pixels.
	const paddedHeight = Math.floor((contentHeight + 15) / 16) * 16;
	const paddedWidth = Math.floor((contentWidth + 63) / 64) * 64;
	const rows = paddedHeight / PATCH;
	const cols = paddedWidth / PATCH;
	const pixelValues = new Float32Array(rows * cols * 768);
	const white0 = table[255 * 3]!;
	const white1 = table[255 * 3 + 1]!;
	const white2 = table[255 * 3 + 2]!;
	for (let y = 0; y < paddedHeight; y++) {
		const row = (y / PATCH) | 0;
		const py = y % PATCH;
		const inside = y < contentHeight;
		let at = y * contentWidth * step;
		for (let x = 0; x < paddedWidth; x++) {
			// patch [row, col], then channel, then the pixel inside the patch: unfold, permute(1, 2, 0, 3, 4)
			const target = (row * cols + ((x / PATCH) | 0)) * 768 + py * PATCH + (x % PATCH);
			if (inside && x < contentWidth) {
				pixelValues[target] = table[source[at]! * 3]!;
				pixelValues[target + 256] = table[source[at + 1]! * 3 + 1]!;
				pixelValues[target + 512] = table[source[at + 2]! * 3 + 2]!;
				at += step;
			} else {
				pixelValues[target] = white0;
				pixelValues[target + 256] = white1;
				pixelValues[target + 512] = white2;
			}
		}
	}
	return {
		pixelValues,
		rows,
		cols,
		imageSize: [paddedHeight, paddedWidth],
		contentSize: [contentHeight, contentWidth],
		originalSize: [height, width],
	};
}

/** run_onnx.antialias_weights: torch's bilinear interpolate(antialias=True) on one axis, [target][source]. */
function antialiasWeights(source: number, target: number): Float64Array {
	const scale = source / target;
	const support = Math.max(scale, 1.0);
	const weights = new Float64Array(target * source);
	for (let index = 0; index < target; index++) {
		const center = scale * (index + 0.5);
		const low = Math.max(0, Math.trunc(center - support + 0.5));
		const high = Math.min(source, Math.trunc(center + support + 0.5));
		let sum = 0.0;
		for (let tap = low; tap < high; tap++) {
			const value = Math.max(1.0 - Math.abs((tap - center + 0.5) / support), 0.0);
			weights[index * source + tap] = value;
			sum += value;
		}
		for (let tap = low; tap < high; tap++) weights[index * source + tap]! /= sum;
	}
	return weights;
}

/**
 * run_onnx.position_weights: one axis of the content-normalized position resampling, [patches, 128] float32.
 * The patch centres are computed in float32, as in the model's hf_prefix_geometry.
 */
export function positionWeights(patches: number, content: number): Float32Array {
	const f = Math.fround;
	const contentPatches = Math.floor((content + PATCH - 1) / PATCH);
	const antialias = antialiasWeights(SOURCE_GRID, contentPatches);
	const out = new Float32Array(patches * SOURCE_GRID);
	for (let index = 0; index < patches; index++) {
		const start = f(index * PATCH);
		const extent = f(Math.min(Math.max(f(content - start), 0), PATCH));
		const normalized = f(Math.min(f(start + f(0.5 * extent)), content) / content);
		const grid = f(f(2.0 * normalized) - 1.0);
		let position = f(f(f(f(grid + 1.0) * contentPatches) - 1.0) / 2.0);
		position = Math.min(Math.max(position, 0), contentPatches - 1);
		const low = Math.floor(position);
		const high = Math.min(low + 1, contentPatches - 1);
		const fraction = f(position - low);
		// (bilinear sampling weights) @ (antialias weights): a sampling row has at most two non-zero weights
		const lowWeight = low === high ? 1.0 - fraction + fraction : 1.0 - fraction;
		for (let j = 0; j < SOURCE_GRID; j++) {
			let value = lowWeight * antialias[low * SOURCE_GRID + j]!;
			if (high !== low) value += fraction * antialias[high * SOURCE_GRID + j]!;
			out[index * SOURCE_GRID + j] = value;
		}
	}
	return out;
}
