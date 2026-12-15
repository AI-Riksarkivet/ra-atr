/**
 * A line image prepared for MiniCPM-OCR the way its Hugging Face processor prepares it, in integer and
 * float arithmetic that gives the processor's numbers exactly (tools/export-minicpm writes the fixture that
 * preprocess.test.ts holds this to).
 *
 * The steps, for one line:
 *   1. scaled down to at most 448 x 448 pixels' worth, as the model card asks (Pillow's bicubic);
 *   2. resized to a size whose sides are multiples of 28 px and whose area is about 448 x 448
 *      (the processor's bicubic on 8-bit pixels: torch's, with anti-aliasing);
 *   3. normalised to -1..1 and laid out as the vision graph takes it: the 14 px patches side by side.
 *
 * Both resizes are the same separable cubic filter; they differ in how many bits the integer weights have
 * and in how the cubic is written, which is enough to move a pixel by one level, so both are kept.
 */

export const PATCH = 14;
/** The patches are merged 2 x 2 into image tokens: sides are multiples of two patches. */
const GRID = 2 * PATCH;
export const SCALE_RESOLUTION = 448;
export const MAX_PIXELS = SCALE_RESOLUTION * SCALE_RESOLUTION;
/** The side of the vision tower's position table. */
const POSITION_SIDE = 70;

/** Interleaved 8-bit RGB. */
export interface Rgb {
	data: Uint8Array;
	width: number;
	height: number;
}

export interface PreparedLine {
	/** [1, 3, 14, patches * 14], row-major. */
	pixelValues: Float32Array;
	/** The patch grid. */
	rows: number;
	cols: number;
}

const A = -0.5;

/** The cubic as Pillow writes it. */
function cubicPillow(x: number): number {
	x = Math.abs(x);
	if (x < 1) return ((A + 2) * x - (A + 3)) * x * x + 1;
	if (x < 2) return (((x - 5) * x + 8) * x - 4) * A;
	return 0;
}

/** The cubic as torch writes it: the same polynomial, rounded differently. */
function cubicTorch(x: number): number {
	x = Math.abs(x);
	if (x < 1) return ((A + 2) * x - (A + 3)) * x * x + 1;
	if (x < 2) return ((A * x - 5 * A) * x + 8 * A) * x - 4 * A;
	return 0;
}

interface Tap {
	first: number;
	weights: number[];
}

/** For each output position, the input pixels it is made of and their weights (summing to 1). */
function taps(inSize: number, outSize: number, kernel: (x: number) => number): Tap[] {
	const scale = inSize / outSize;
	const filterScale = Math.max(scale, 1);
	const support = 2 * filterScale;
	const inverse = 1 / filterScale;
	const out: Tap[] = [];
	for (let i = 0; i < outSize; i++) {
		const center = (i + 0.5) * scale;
		const first = Math.max(Math.trunc(center - support + 0.5), 0);
		const last = Math.min(Math.trunc(center + support + 0.5), inSize);
		const weights: number[] = [];
		let total = 0;
		for (let x = first; x < last; x++) {
			const w = kernel((x - center + 0.5) * inverse);
			weights.push(w);
			total += w;
		}
		if (total !== 0) for (let k = 0; k < weights.length; k++) weights[k] /= total;
		out.push({ first, weights });
	}
	return out;
}

/** Pillow keeps 22 bits of each weight. */
const pillowBits = (): number => 22;

/** torch keeps as many bits as fit a 16-bit integer for the largest weight. */
function torchBits(all: Tap[]): number {
	let largest = 0;
	for (const tap of all) for (const w of tap.weights) if (w > largest) largest = w;
	let bits = 0;
	while (bits < 22 && Math.trunc(0.5 + largest * 2 ** (bits + 1)) < 2 ** 15) bits++;
	return bits;
}

/** One pass along x (`horizontal`) or y, rounded to 8 bits. */
function pass(
	src: Rgb,
	outSize: number,
	horizontal: boolean,
	kernel: (x: number) => number,
	bitsOf: (all: Tap[]) => number,
): Rgb {
	const inSize = horizontal ? src.width : src.height;
	if (inSize === outSize) return src;
	const all = taps(inSize, outSize, kernel);
	const bits = bitsOf(all);
	const one = 2 ** bits;
	const half = one / 2;
	const width = horizontal ? outSize : src.width;
	const height = horizontal ? src.height : outSize;
	const data = new Uint8Array(width * height * 3);
	const step = horizontal ? 3 : src.width * 3;
	const lines = horizontal ? src.height : src.width;
	for (let i = 0; i < outSize; i++) {
		const { first, weights } = all[i];
		const fixed = weights.map((w) => Math.trunc(w * one + (w >= 0 ? 0.5 : -0.5)));
		for (let line = 0; line < lines; line++) {
			const from = horizontal ? (line * src.width + first) * 3 : (first * src.width + line) * 3;
			const to = horizontal ? (line * width + i) * 3 : (i * width + line) * 3;
			for (let c = 0; c < 3; c++) {
				let sum = half;
				for (let k = 0; k < fixed.length; k++) sum += src.data[from + k * step + c] * fixed[k];
				const value = Math.floor(sum / one);
				data[to + c] = value < 0 ? 0 : value > 255 ? 255 : value;
			}
		}
	}
	return { data, width, height };
}

function resample(
	src: Rgb,
	width: number,
	height: number,
	kernel: (x: number) => number,
	bitsOf: (all: Tap[]) => number,
): Rgb {
	return pass(pass(src, width, true, kernel, bitsOf), height, false, kernel, bitsOf);
}

/** Python's round(): halves go to the even neighbour. */
function roundHalfEven(x: number): number {
	const floor = Math.floor(x);
	const rest = x - floor;
	if (rest !== 0.5) return rest < 0.5 ? floor : floor + 1;
	return floor % 2 === 0 ? floor : floor + 1;
}

const toGrid = (length: number): number => Math.max(roundHalfEven(length / GRID) * GRID, GRID);

/** Step 1's size: the image itself, or scaled down to at most MAX_PIXELS pixels. */
export function cardSize(width: number, height: number): { width: number; height: number } {
	if (width * height <= MAX_PIXELS) return { width, height };
	const scale = Math.sqrt(MAX_PIXELS / (width * height));
	return {
		width: Math.max(1, Math.trunc(width * scale)),
		height: Math.max(1, Math.trunc(height * scale)),
	};
}

/** Step 2's size for an image of at most MAX_PIXELS pixels: about 448 x 448 pixels' worth, on the grid. */
export function modelSize(width: number, height: number): { width: number; height: number } {
	const aspect = width / height;
	const h = Math.trunc(SCALE_RESOLUTION / Math.sqrt(aspect));
	const w = Math.trunc(h * aspect);
	return { width: toGrid(w), height: toGrid(h) };
}

/** How many image tokens a line of this size takes in the prompt. */
export function imageTokens(width: number, height: number): number {
	const card = cardSize(width, height);
	const size = modelSize(card.width, card.height);
	return (size.width / GRID) * (size.height / GRID);
}

const NORMALISED = Float32Array.from({ length: 256 }, (_, v) => (v - 127.5) / 127.5);

export function prepareLine(line: Rgb): PreparedLine {
	const card = cardSize(line.width, line.height);
	const scaled = resample(line, card.width, card.height, cubicPillow, pillowBits);
	const size = modelSize(scaled.width, scaled.height);
	const sized = resample(scaled, size.width, size.height, cubicTorch, torchBits);
	const rows = size.height / PATCH;
	const cols = size.width / PATCH;
	const rowLength = rows * cols * PATCH;
	const pixelValues = new Float32Array(3 * PATCH * rowLength);
	for (let r = 0; r < rows; r++) {
		for (let py = 0; py < PATCH; py++) {
			const y = r * PATCH + py;
			for (let x = 0; x < size.width; x++) {
				// Patch (r, x / 14) is patch number r * cols + x / 14 of the row of patches.
				const to = py * rowLength + r * size.width + x;
				const from = (y * size.width + x) * 3;
				for (let c = 0; c < 3; c++) {
					pixelValues[c * PATCH * rowLength + to] = NORMALISED[sized.data[from + c]];
				}
			}
		}
	}
	return { pixelValues, rows, cols };
}

/** The position table's bucket boundaries: torch.arange(1/70, 1, 1/70) in float32. */
const BOUNDARIES = Float32Array.from(
	{ length: POSITION_SIDE - 1 },
	(_, k) => 1 / POSITION_SIDE + k * (1 / POSITION_SIDE),
);

function bucket(index: number, size: number): number {
	const value = Math.fround(index / size);
	let n = 0;
	while (n < BOUNDARIES.length && BOUNDARIES[n] <= value) n++;
	return n;
}

/**
 * The two index vectors the vision graph takes beside the pixels, for a rows x cols patch grid:
 * `positionIds`, each patch's row of the 70 x 70 position table (nearest bucket), and `mergeIndex`, the
 * patches reordered so that the four of each 2 x 2 window are neighbours.
 */
export function indexVectors(
	rows: number,
	cols: number,
): { positionIds: BigInt64Array; mergeIndex: BigInt64Array } {
	const positionIds = new BigInt64Array(rows * cols);
	const mergeIndex = new BigInt64Array(rows * cols);
	for (let y = 0; y < rows; y++) {
		const row = bucket(y, rows) * POSITION_SIDE;
		for (let x = 0; x < cols; x++) positionIds[y * cols + x] = BigInt(row + bucket(x, cols));
	}
	let k = 0;
	for (let y = 0; y < rows; y += 2) {
		for (let x = 0; x < cols; x += 2) {
			for (const [dy, dx] of [
				[0, 0],
				[0, 1],
				[1, 0],
				[1, 1],
			]) {
				mergeIndex[k++] = BigInt((y + dy) * cols + x + dx);
			}
		}
	}
	return { positionIds, mergeIndex };
}
