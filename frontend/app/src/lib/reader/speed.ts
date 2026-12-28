/**
 * Is this GPU too slow to read a page at full size? (14 Dec.) Decided by a measurement on the device, not by the
 * adapter's name: after the warm-up the worker runs the vision encoder on a blank page of CALIBRATION's size, twice
 * (the first may still compile shaders for its shapes), and scales the faster run by the encoder's arithmetic to a
 * full page (FULL_PATCHES). Over SLOW_AFTER seconds, the page reads at AUTO_SIDE px on its longer side unless the
 * visitor chose a size. The result is kept in the browser per adapter and encoder (reader.worker.ts).
 *
 * Calibrated on the real GPU's profile (an RTX PRO 6000, 13 Dec, `webgpu_prof_1213/f32.json`): the encoder took
 * 35.9 ms at 640 patches, 130 ms at 2,560 and 949 ms at 10,240. Scaled by `visionWork`, 640 patches predict 1.31 s
 * and 2,560 predict 0.95 s for the full page: a fast GPU is not kept busy by the small page, so the estimate is too
 * high there (1.4x), far below the threshold; a slow GPU is busy at any size and the arithmetic scales.
 * ra-atr: the encoder in steps goes by the estimate also where it is far below the threshold (encoder.ts), so there it
 * is made anew from LARGER.
 * Plain logic without the runtime, so that `bun test` runs it.
 */

/** The blank page of the measurement: 32 x 20 = 640 patches, a 16th of a full page. */
export const CALIBRATION = { width: 512, height: 320 } as const;
/** ra-atr: 64 x 40 = 2,560 patches. */
export const LARGER = { width: 1024, height: 640 } as const;
/** A full page as the model reads it: 2048 px high, up to 1280 px wide, 128 x 80 patches (the laptop's page). */
export const FULL_PATCHES = 128 * 80;
/** Seconds of estimated full-page encoder time above which a page is read smaller by default. */
export const SLOW_AFTER = 20;
/** The longer side a slow GPU reads at by default (CER 6.19 % against 5.44 % at full size, 174 test pages). */
export const AUTO_SIDE = 1536;
/** Bump when the measurement changes, so that kept results are measured again. */
export const SPEED_VERSION = 2;

/** The vision encoder as exported (webgpu_prof_1213 shapes): 27 blocks of width 1152, MLP 4304, 10 class tokens. */
const LAYERS = 27;
const WIDTH = 1152;
const MLP = 4304;
const CLASS_TOKENS = 10;
/** Patch embedding: 16 x 16 x 3 values to 1152. */
const EMBED = 2 * 768 * WIDTH;

/** Floating-point operations of the encoder for a page of `patches` patches (matrix products and attention). */
export function visionWork(patches: number): number {
	const tokens = patches + CLASS_TOKENS;
	// Per token and block: QKV (3 W x W), the projection (W x W), the MLP (2 W x MLP); two flops a multiply-add.
	const linear = 2 * WIDTH * (3 * WIDTH + WIDTH + 2 * MLP);
	// Per block: Q K^T and A V over all token pairs.
	const attention = 4 * WIDTH * tokens * tokens;
	return LAYERS * (linear * tokens + attention) + EMBED * patches;
}

/** ra-atr: the decoder: 10 layers of width 1024, keys and values half as wide, MLP 4096. */
const DECODER = { layers: 10, width: 1024, keys: 512, mlp: 4096 } as const;

/** ra-atr: floating-point operations of the decoder for the rows of a page, a row for four patches. */
function workToTakeIn(rows: number): number {
	const { layers, width, keys, mlp } = DECODER;
	// Per row and layer: the queries, the keys, the values, the projection, the MLP; two flops a multiply-add.
	const linear = 2 * width * (width + 2 * keys + width + 2 * mlp);
	// Per layer: Q K^T and A V, where a row looks at itself and at those before it.
	return layers * (linear * rows + 2 * width * rows * rows);
}

/**
 * ra-atr: how many seconds the decoder needs to take a page in, from those that the encoder needed to look at it: 3 % of
 * them for a full page. On the card above it takes 7 %, where a good part is not the card's work.
 */
export function secondsToTakeIn(visionSeconds: number, patches: number): number {
	return (visionSeconds * workToTakeIn(patches / 4)) / visionWork(patches);
}

/** The full page's encoder time, from `seconds` measured at `patches` patches. */
export function estimateFull(seconds: number, patches: number, full = FULL_PATCHES): number {
	return (seconds * visionWork(full)) / visionWork(patches);
}

/** The longer side to read at when the visitor has not chosen: AUTO_SIDE on a slow GPU, else 0 (as it is). */
export function autoSideFor(estimate: number | undefined, after = SLOW_AFTER): number {
	return estimate !== undefined && estimate > after ? AUTO_SIDE : 0;
}

/** The measurement, for Details and Timings; the page decides by it (autoSideFor). */
export interface SpeedReport {
	/** The blank page's size and patches. */
	width: number;
	height: number;
	patches: number;
	/** Each timed run of the encoder, seconds. */
	runs: number[];
	/** The full page's estimated encoder time, from the fastest run. */
	estimate: number;
	/** Kept from an earlier visit in this browser (ms since 1970); undefined: measured in this load. */
	keptAt?: number | undefined;
}

/** The report from the measured runs. */
export function speedReport(
	runs: number[],
	keptAt?: number,
	{ width, height }: { width: number; height: number } = CALIBRATION,
): SpeedReport {
	const patches = (width / 16) * (height / 16);
	const estimate = estimateFull(Math.min(...runs), patches);
	return { width, height, patches, runs, estimate, keptAt };
}

/** The measurement in one line, for Timings. */
export function describeSpeed(s: SpeedReport): string {
	const when = s.keptAt
		? `measured ${new Date(s.keptAt).toISOString().slice(0, 16).replace('T', ' ')} UTC, kept in this browser`
		: 'measured in this load';
	return `encoder speed: about ${s.estimate.toFixed(1)} s for a full page (${FULL_PATCHES} patches) on this adapter, scaled from a ${s.width} x ${s.height} blank (${s.patches} patches), runs ${s.runs.map((x) => x.toFixed(2)).join(', ')} s (${when})`;
}
