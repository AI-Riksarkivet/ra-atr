// The encoder's speed estimate and the automatic page size (src/lib/reader/speed.ts).
//
//   bunx vitest run src/lib/reader/speed.test.ts
import { expect, test } from 'vitest';
import {
	AUTO_SIDE,
	CALIBRATION,
	FULL_PATCHES,
	SLOW_AFTER,
	autoSideFor,
	estimateFull,
	secondsToTakeIn,
	speedReport,
	visionWork,
} from './speed';

test('visionWork matches the median page cost of page_cost.py (22.1 TFLOP at 10,240 patches)', () => {
	expect(visionWork(FULL_PATCHES) / 1e12).toBeCloseTo(21.5, 0);
});

test('the real GPU profile (13 Dec): the larger calibration predicts the full page, the small one overestimates', () => {
	// webgpu_prof_1213/f32.json: 35.9 ms at 32 x 20, 130 ms at 64 x 40, 949 ms at 128 x 80.
	expect(estimateFull(0.13, 2560)).toBeCloseTo(0.952, 2);
	const fromSmall = estimateFull(0.0359, 640);
	expect(fromSmall).toBeGreaterThan(0.949);
	expect(fromSmall).toBeLessThan(1.4);
});

test('ra-atr: the decoder takes a page in in about 3 % of the time in which the encoder looks at it', () => {
	// Counted by hand for 2,560 rows: 7.25e11 operations of 2.15e13.
	expect(secondsToTakeIn(1, FULL_PATCHES)).toBeCloseTo(0.0337, 3);
	// The owner's laptop, with 52.6 s for the encoder, and the card of the profile above.
	expect(secondsToTakeIn(52.6, FULL_PATCHES)).toBeCloseTo(1.77, 1);
	expect(secondsToTakeIn(0.949, FULL_PATCHES)).toBeLessThan(0.06);
	// The encoder's attention grows with the square of a page, so of a small page it is more.
	expect(secondsToTakeIn(1, 640)).toBeGreaterThan(0.06);
});

test('the calibration page is 640 patches, the fastest run decides', () => {
	const r = speedReport([3, 2]);
	expect(r.patches).toBe(640);
	expect(r.width).toBe(CALIBRATION.width);
	expect(r.estimate).toBeCloseTo(estimateFull(2, 640), 9);
	expect(r.keptAt).toBeUndefined();
	expect(speedReport([1], 5).keptAt).toBe(5);
});

test('autoSideFor: smaller only over the threshold, never without a measurement', () => {
	expect(autoSideFor(undefined)).toBe(0);
	expect(autoSideFor(SLOW_AFTER)).toBe(0);
	expect(autoSideFor(SLOW_AFTER + 0.1)).toBe(AUTO_SIDE);
	expect(autoSideFor(75, 100)).toBe(0);
	// The owner's laptop: 75 s for the encoder at full size.
	expect(autoSideFor(75)).toBe(1536);
});
