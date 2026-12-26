import { describe, expect, it } from 'vitest';
import { preprocessTrOCR } from './preprocessing.ts';

/** A picture of columns, each in one grey. */
const columns = (greys: readonly number[], height: number) => ({
	data: Uint8ClampedArray.from({ length: greys.length * height * 4 }, (_, i) =>
		i % 4 === 3 ? 255 : greys[(i >> 2) % greys.length],
	),
	width: greys.length,
	height,
});

describe('preprocessTrOCR', () => {
	it('lays the three channels out one after another, from -1 to 1', () => {
		const line = { data: Uint8ClampedArray.of(255, 0, 51, 255), width: 1, height: 1 };
		const out = preprocessTrOCR(line, 2, 1);
		expect([...out].map((v) => v.toFixed(2))).toEqual([
			'1.00',
			'1.00',
			'-1.00',
			'-1.00',
			'-0.60',
			'-0.60',
		]);
	});

	it('weighs every pixel of the line when it makes it smaller', () => {
		// One black column in eight: a scaler that looks at two pixels only would miss it or make it black.
		const out = preprocessTrOCR(columns([255, 255, 255, 0, 255, 255, 255, 255], 2), 2, 1);
		const greys = out.slice(0, 2).map((v) => Math.round((v + 1) * 127.5));
		expect(greys[0]).toBeGreaterThan(180);
		expect(greys[0]).toBeLessThan(230);
		expect(greys[1]).toBeGreaterThan(greys[0]);
		expect(greys[1]).toBeLessThan(255);
	});
});
