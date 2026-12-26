import { wholeOf } from '@ra-atr/document';
import { describe, expect, it } from 'vitest';
import { BLUE, GREEN, photoOf, pictureOf, RED } from './pictures.fixtures.ts';
import { partOf, pictures, pixelsOf } from './pictures.ts';

/** An opening: a red page, a blue one, and something green at the top of the right one. */
const scan = { width: 80, height: 40 };
const opening = pictureOf(scan.width, scan.height, (x, y) =>
	x < 40 ? RED : y < 10 ? GREEN : BLUE,
);

/** The colour at a place, by its name: a JPEG keeps none exactly. */
async function colourAt(picture: Blob, x: number, y: number): Promise<string> {
	const { data, width } = await pixelsOf(picture);
	const pixel = data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3);
	const far = (colour: readonly number[]) =>
		colour.reduce((sum, value, i) => sum + Math.abs(value - pixel[i]!), 0);
	const named = { red: RED, blue: BLUE, green: GREEN };
	return Object.entries(named).toSorted(([, a], [, b]) => far(a) - far(b))[0]![0];
}

describe('a picture’s pixels', () => {
	it('come out row by row, four numbers each', async () => {
		const { data, width, height } = await pixelsOf(opening);
		expect({ width, height, length: data.length }).toEqual({ ...scan, length: 80 * 40 * 4 });
		expect([...data.subarray(0, 4)]).toEqual([...RED, 255]);
		expect([...data.subarray(79 * 4, 80 * 4)]).toEqual([...GREEN, 255]);
		expect([...data.subarray(-4)]).toEqual([...BLUE, 255]);
	});

	it('come out as the picture is seen, however the camera was held', async () => {
		const photo = await photoOf(opening, 6);
		const { width, height } = await pixelsOf(photo);
		expect([width, height]).toEqual([40, 80]);
		// A quarter clockwise: what was on the left is at the top, and what was at the top is on the right.
		expect(await colourAt(photo, 20, 10)).toBe('red');
		expect(await colourAt(photo, 36, 60)).toBe('green');
		expect(await colourAt(photo, 10, 60)).toBe('blue');
	});
});

describe('the part of a scan that is a page', () => {
	const right = { rect: { x: 40, y: 0, w: 40, h: 40 }, turn: 0, scan } as const;

	it('is cut out', async () => {
		const page = await partOf(opening, right);
		expect(await pictures.sizeOf(page)).toEqual({ width: 40, height: 40 });
		expect(page.type).toBe('image/jpeg');
		expect(await colourAt(page, 2, 5)).toBe('green');
		expect(await colourAt(page, 2, 30)).toBe('blue');
	});

	it('is cut out to the pixel', async () => {
		// Every pixel is a little lighter than the one before it and the one above it.
		const shaded = pictureOf(40, 40, (x, y) => {
			const shade = 3 * x + 3 * y;
			return [shade, shade, shade];
		});
		const rect = { x: 10, y: 5, w: 20, h: 30 };
		const part = { rect, turn: 0, scan: { width: 40, height: 40 } } as const;
		const { data, width, height } = await pixelsOf(await partOf(shaded, part));
		expect([width, height]).toEqual([20, 30]);
		for (const [x, y] of [
			[0, 0],
			[19, 0],
			[0, 29],
			[19, 29],
			[7, 11],
		] as const) {
			const shade = data[(y * width + x) * 4]!;
			expect(Math.abs(shade - 3 * (x + 10 + y + 5))).toBeLessThan(3);
		}
	});

	it('is cut out where only its height or its width is less than the scan’s', async () => {
		const top = { rect: { x: 0, y: 0, w: 80, h: 10 }, turn: 0, scan } as const;
		expect(await pictures.sizeOf(await partOf(opening, top))).toEqual({ width: 80, height: 10 });
	});

	it('is turned clockwise', async () => {
		const page = await partOf(opening, { ...right, turn: 90 });
		// What was at its top is on its right.
		expect(await colourAt(page, 37, 20)).toBe('green');
		expect(await colourAt(page, 5, 20)).toBe('blue');
	});

	it('is the whole scan, turned', async () => {
		const page = await partOf(opening, { ...wholeOf(scan), turn: 180 });
		expect(await pictures.sizeOf(page)).toEqual(scan);
		expect(await colourAt(page, 70, 20)).toBe('red');
		expect(await colourAt(page, 10, 35)).toBe('green');
	});

	it('is the very file where nothing is to be done with it', async () => {
		expect(await partOf(opening, wholeOf(scan))).toBe(opening);
	});
});

describe('a picture for a server', () => {
	it('is made smaller, and not larger', async () => {
		const { picture, size, full } = await pictures.smaller(opening, 20, { quality: 0.9 });
		expect({ size, full }).toEqual({ size: { width: 20, height: 10 }, full: scan });
		expect(await pictures.sizeOf(picture)).toEqual(size);
		expect(picture.type).toBe('image/jpeg');
		const same = await pictures.smaller(opening, 500, { quality: 0.9 });
		expect(await pictures.sizeOf(same.picture)).toEqual(scan);
	});

	it('is upright, and only written anew where it was not', async () => {
		expect(await pictures.upright(opening)).toBe(opening);
		const photo = await photoOf(opening, 6);
		expect(await pictures.sizeOf(photo)).toEqual({ width: 40, height: 80 });
		const upright = await pictures.upright(photo);
		expect(upright).not.toBe(photo);
		expect(await photoOf(upright, 1).then(pictures.sizeOf)).toEqual({ width: 40, height: 80 });
	});

	it('is written as well as it is asked for', async () => {
		const noise = pictureOf(64, 64, (x, y) => [(x * 97 + y * 57) % 256, (x * y * 31) % 256, 90]);
		const sizes = await Promise.all(
			[0.3, 0.6, 0.9].map(
				async (quality) => (await pictures.smaller(noise, 64, { quality })).picture.size,
			),
		);
		expect(sizes).toEqual(sizes.toSorted((a, b) => a - b));
		expect(sizes[2]! / sizes[0]!).toBeGreaterThan(1.5);
	});

	it('has no size where the file is no picture, or one that nobody has the memory for', async () => {
		expect(await pictures.sizeOf(new Blob(['Dear sister']))).toBeNull();
		// It says that it is 14,000 pixels wide and high.
		const bytes = new Uint8Array(await pictureOf(1, 1, () => RED).arrayBuffer());
		const head = new DataView(bytes.buffer);
		head.setInt32(18, 14_000, true);
		head.setInt32(22, 14_000, true);
		expect(await pictures.sizeOf(new Blob([bytes]))).toBeNull();
	});
});
