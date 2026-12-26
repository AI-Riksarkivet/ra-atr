/** TIFFs as other programs write them (`fixtures/make.py`), and some that are made here. */
import { readFile } from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { directoryAt, pagesOf } from './directory.ts';
import { pageAt } from './pieces.ts';

type Colour = (x: number, y: number) => readonly [number, number, number];

const fixture = async (name: string): Promise<Blob> =>
	new Blob([await readFile(`src/lib/paged-files/tiff/fixtures/${name}`)]);

/** The page with all its pieces in place, as a grey or three colours a pixel. */
async function seen(file: Blob, page = 1): Promise<{ width: number; height: number; at: Colour }> {
	const { width, height, pieces } = await pageAt(file, (await pagesOf(file))[page - 1]);
	const pixels = new Uint8Array(width * height * 3);
	for await (const piece of pieces) {
		if ('jpeg' in piece) throw new Error('A JPEG');
		const rows = piece.rgba.length / 4 / piece.width;
		for (let row = 0; row < rows && piece.y + row < height; row++)
			for (let i = 0; i < piece.width && piece.x + i < width; i++) {
				const from = 4 * (row * piece.width + i);
				expect(piece.rgba[from + 3]).toBe(255);
				const to = 3 * ((piece.y + row) * width + piece.x + i);
				pixels.set(piece.rgba.subarray(from, from + 3), to);
			}
	}
	const at: Colour = (x, y) => {
		const [red, green, blue] = pixels.subarray(3 * (y * width + x));
		return [red, green, blue];
	};
	return { width, height, at };
}

async function expectSeen(file: Blob, colour: Colour, size = [48, 40], page = 1): Promise<void> {
	const { width, height, at } = await seen(file, page);
	expect([width, height]).toEqual(size);
	const wrong: unknown[] = [];
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			const [is, wanted] = [at(x, y), colour(x, y)];
			if (is.some((value, i) => value !== wanted[i])) wrong.push({ x, y, is, wanted });
		}
	expect(wrong.slice(0, 3)).toEqual([]);
}

const all = (value: number) => [value, value, value] as const;
const greyAt = (x: number, y: number): number => (x * 5 + y * 3) & 255;
const grey: Colour = (x, y) => all(greyAt(x, y));
const rgb: Colour = (x, y) => [x * 5, y * 6, (x * 3 + y * 4) & 255];
const ink: Colour = (x, y) => {
	if (y < 8) return all((x * (y + 3)) % 97 < y * 14 ? 0 : 255);
	if (y < 16) return all((x + y) % 40 < 12 ? 0 : 255);
	// Short runs, some of which begin before those of the row above them.
	if (y < 21) return all((Math.floor((x * x) / 9) + y * x) % 11 < 5 ? 0 : 255);
	return all(x < y * 110 ? 0 : 255);
};

describe('a page', () => {
	it.each([
		'plain',
		'other-order',
		'big',
		'lzw',
		'predicted',
		'packbits',
		'adobe_deflate',
		'tiles',
		'apart',
	])('has its colours, however they are stored: %s', async (how) => {
		await expectSeen(await fixture(`rgb-${how}.tif`), rgb);
	});

	it('has the upper half of numbers of sixteen bits', async () => {
		await expectSeen(await fixture('rgb16-predicted.tif'), rgb);
		await expectSeen(await fixture('grey16-other-order.tif'), grey);
	});

	it('is black on white where white is written as nothing', async () => {
		await expectSeen(await fixture('grey-white-is-zero.tif'), grey);
	});

	it('has the colours of its list', async () => {
		await expectSeen(await fixture('palette-lzw.tif'), (x, y) => {
			const i = (x + y) & 15;
			return [i * 16, 255 - i * 16, i * 8];
		});
	});

	it('is light where there is no ink of the four', async () => {
		const { at } = await seen(await fixture('cmyk-lzw.tif'));
		expect(at(0, 0)).toEqual([255, 255, 255]);
		for (const [x, y] of [
			[10, 0],
			[0, 30],
			[47, 39],
		]) {
			const light = 1 - ((x + y) & 63) / 255;
			const wanted = [255 - x * 5, 255 - y * 6, 255 - x - y].map((value) => value * light);
			at(x, y).forEach((value, i) => expect(Math.abs(value - wanted[i])).toBeLessThanOrEqual(1));
		}
	});

	it.each(['fax-runs', 'fax-marked', 'fax-mixed', 'fax-differences', 'ink-packbits'])(
		'has its ink: %s',
		async (name) => {
			await expectSeen(await fixture(`${name}.tif`), ink, [2600, 24]);
		},
	);

	it('is one of several, without the small copies and the masks beside them', async () => {
		const file = await fixture('pages.tif');
		expect(await pagesOf(file)).toHaveLength(3);
		await expectSeen(file, grey, [48, 40], 1);
		await expectSeen(file, (x, y) => all(255 - greyAt(x, y)), [48, 40], 2);
		await expectSeen(file, (x, y) => all(greyAt(x, y) >> 1), [48, 40], 3);
	});

	it('says how it is stored where that is not read here', async () => {
		const file = await fixture('grey-zstd.tif');
		await expect(seen(file)).rejects.toThrow('compression 50000');
	});
});

describe('a page of JPEGs', () => {
	const jpegs = async (name: string) => {
		const file = await fixture(name);
		const { pieces } = await pageAt(file, (await pagesOf(file))[0]);
		const found = [];
		for await (const piece of pieces) {
			if (!('jpeg' in piece)) throw new Error('No JPEG');
			const bytes = new Uint8Array(await piece.jpeg.arrayBuffer());
			found.push({ x: piece.x, y: piece.y, type: piece.jpeg.type, bytes });
		}
		return found;
	};
	/** The kinds of a JPEG's segments, up to the picture itself. */
	const segments = (bytes: Uint8Array): string[] => {
		const found = [];
		for (let at = 2; bytes[at] === 0xff; at += 2 + (bytes[at + 2] << 8) + bytes[at + 3]) {
			found.push(bytes[at + 1].toString(16));
			if (bytes[at + 1] === 0xda) break;
		}
		return found;
	};

	it('gives them for the browser to read, each whole and in its place', async () => {
		const tiles = await jpegs('rgb-tiles-jpeg.tif');
		expect(tiles.map(({ x, y }) => [x, y])).toEqual([
			[0, 0],
			[32, 0],
			[0, 32],
			[32, 32],
		]);
		for (const { type, bytes } of tiles) {
			expect(type).toBe('image/jpeg');
			expect([...bytes.subarray(0, 2), ...bytes.subarray(-2)]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
			expect(segments(bytes)).toEqual(expect.arrayContaining(['db', 'c4', 'da']));
		}
	});

	it('puts in what stands once for all of them, and that they are red, green and blue', async () => {
		const file = await fixture('rgb-jpeg.tif');
		const { fields } = await directoryAt(file, (await pagesOf(file))[0]);
		expect(fields.jpegTables!.length).toBeGreaterThan(100);
		const [{ bytes }] = await jpegs('rgb-jpeg.tif');
		const kinds = segments(bytes);
		expect(kinds[0]).toBe('ee');
		expect(new TextDecoder().decode(bytes.subarray(6, 11))).toBe('Adobe');
		// Its last byte says that nothing was done to the colours.
		expect(bytes[17]).toBe(0);
		expect(kinds.filter((kind) => kind === 'db').length).toBeGreaterThan(0);
		expect(kinds.filter((kind) => kind === 'c4').length).toBeGreaterThan(0);
	});
});

/** A TIFF of one page with these fields, by their numbers, and that data, which begins at 8. */
function tiff(data: readonly number[], fields: Record<number, readonly number[]>, next = 0): Blob {
	const entries = Object.entries(fields).map(([number, values]) => ({ number, values }));
	const table = 8 + data.length;
	const beside = table + 2 + entries.length * 12 + 4;
	const size = beside + 4 * entries.flatMap(({ values }) => values).length;
	const view = new DataView(new ArrayBuffer(size));
	view.setUint32(0, 0x49492a00);
	view.setUint32(4, table, true);
	data.forEach((byte, i) => view.setUint8(8 + i, byte));
	view.setUint16(table, entries.length, true);
	let free = beside;
	entries.forEach(({ number, values }, i) => {
		const at = table + 2 + 12 * i;
		view.setUint16(at, Number(number), true);
		view.setUint16(at + 2, 4, true);
		view.setUint32(at + 4, values.length, true);
		if (values.length === 1) return view.setUint32(at + 8, values[0], true);
		view.setUint32(at + 8, free, true);
		for (const value of values) {
			view.setUint32(free, value, true);
			free += 4;
		}
	});
	view.setUint32(beside - 4, next, true);
	return new Blob([view.buffer]);
}

const [KIND, WIDTH, HEIGHT, BITS, COMPRESSION, PHOTOMETRIC, FILL_ORDER] = [
	254, 256, 257, 258, 259, 262, 266,
];
const [OFFSETS, ORIENTATION, SAMPLES, ROWS, COUNTS, PLANES] = [273, 274, 277, 278, 279, 284];
const [PREDICTOR, LIST, FORMAT] = [317, 320, 339];

afterEach(() => void vi.restoreAllMocks());

/** The page's rows, each as the reds of its pixels. */
async function reds(file: Blob): Promise<number[][]> {
	const { width, height, at } = await seen(file);
	return Array.from({ length: height }, (_, y) =>
		Array.from({ length: width }, (_, x) => at(x, y)[0]),
	);
}

describe('a small page', () => {
	const page = { [WIDTH]: [3], [HEIGHT]: [2], [OFFSETS]: [8], [PHOTOMETRIC]: [1] };

	it('has pixels of a few bits, and each row begins with a new byte', async () => {
		const two = tiff([0b00011011, 0b11100100], { ...page, [BITS]: [2], [COUNTS]: [2] });
		expect(await reds(two)).toEqual([
			[0, 85, 170],
			[255, 170, 85],
		]);
		const four = tiff([0x0f, 0x80, 0x12, 0x30], { ...page, [BITS]: [4], [COUNTS]: [4] });
		expect(await reds(four)).toEqual([
			[0, 255, 136],
			[17, 34, 51],
		]);
		const one = tiff([0b10100000, 0b01000000], { ...page, [COUNTS]: [2] });
		expect(await reds(one)).toEqual([
			[255, 0, 255],
			[0, 255, 0],
		]);
	});

	it('may have the lowest bit of a byte first', async () => {
		const file = tiff([0b00000101, 0b00000010], { ...page, [COUNTS]: [2], [FILL_ORDER]: [2] });
		expect(await reds(file)).toEqual([
			[255, 0, 255],
			[0, 255, 0],
		]);
	});

	it('may have a list of colours of one byte each', async () => {
		const list = [10, 20, 30, 40, 0, 0, 0, 0, 0, 0, 0, 0];
		const fields = { ...page, [BITS]: [2], [PHOTOMETRIC]: [3], [LIST]: list, [COUNTS]: [2] };
		expect(await reds(tiff([0b00011011, 0b11100100], fields))).toEqual([
			[10, 20, 30],
			[40, 30, 20],
		]);
	});

	it('need not say how long it is, and is black where its end is missing', async () => {
		const bytes = { ...page, [BITS]: [8] };
		expect(await reds(tiff([1, 2, 3, 4, 5, 6], bytes))).toEqual([
			[1, 2, 3],
			[4, 5, 6],
		]);
		expect(await reds(tiff([1, 2, 3, 4], { ...bytes, [COUNTS]: [4] }))).toEqual([
			[1, 2, 3],
			[4, 0, 0],
		]);
	});

	it('may be in strips that lie far apart, in any order', async () => {
		const data = [4, 5, 6, ...Array<number>(500).fill(9), 1, 2, 3];
		const strips = { [OFFSETS]: [511, 8], [COUNTS]: [3, 3], [ROWS]: [1] };
		const slice = vi.spyOn(Blob.prototype, 'slice');
		expect(await reds(tiff(data, { ...page, [BITS]: [8], ...strips }))).toEqual([
			[1, 2, 3],
			[4, 5, 6],
		]);
		// What lies between them may be all of a large file.
		for (const [from, to] of slice.mock.calls) expect(to! - from!).toBeLessThan(500);
	});

	it('may be one strip without an end', async () => {
		const strip = { ...page, [BITS]: [8], [COUNTS]: [6], [ROWS]: [0xffffffff] };
		expect(await reds(tiff([1, 2, 3, 4, 5, 6], strip))).toEqual([
			[1, 2, 3],
			[4, 5, 6],
		]);
	});

	it('may have more numbers than its colours need', async () => {
		const grey = { ...page, [HEIGHT]: [1], [BITS]: [8], [SAMPLES]: [2], [COUNTS]: [6] };
		expect(await reds(tiff([1, 255, 2, 255, 3, 255], grey))).toEqual([[1, 2, 3]]);
	});

	it('is white on black where it does not say so, but for a fax', async () => {
		const { [PHOTOMETRIC]: _, ...silent } = page;
		const grey = tiff([1, 2, 3, 4, 5, 6], { ...silent, [BITS]: [8], [COUNTS]: [6] });
		expect((await reds(grey))[0]).toEqual([1, 2, 3]);
		// Runs of white: 3 in the first row, 0 in the second, which is black then.
		const fax = { ...silent, [COMPRESSION]: [2], [COUNTS]: [3] };
		expect(await reds(tiff([0b10000000, 0b00110101, 0b10000000], fax))).toEqual([
			[255, 255, 255],
			[0, 0, 0],
		]);
	});

	it('says how it is to be turned', async () => {
		const turned = async (fields: Record<number, number[]>) =>
			(await pageAt(tiff([1], { ...page, ...fields }), 9)).orientation;
		expect(await turned({ [ORIENTATION]: [6] })).toBe(6);
		expect(await turned({})).toBe(1);
	});

	it.each([
		['a part of it is missing', { [ROWS]: [1] }, 'missing'],
		['it has no size', { [WIDTH]: [0] }, 'no size'],
		['its numbers are fractions', { [FORMAT]: [3] }, 'sample format 3'],
		['its numbers follow another rule', { [PREDICTOR]: [3] }, 'predictor 3'],
		['its colours are of another kind', { [PHOTOMETRIC]: [8], [SAMPLES]: [3] }, 'photometric 8'],
		['it lacks one of its colours', { [PHOTOMETRIC]: [2], [SAMPLES]: [2] }, 'photometric 2'],
		['it is packed in another way', { [COMPRESSION]: [6] }, 'compression 6'],
		['its numbers have another length', { [BITS]: [12] }, '12 bits a sample'],
		[
			'each colour is a JPEG',
			{ [COMPRESSION]: [7], [SAMPLES]: [3], [PLANES]: [2], [OFFSETS]: [8, 8, 8] },
			'a JPEG for each colour',
		],
	])('is refused where %s', async (_, fields, why) => {
		const file = tiff([1, 2, 3, 4, 5, 6], { ...page, [BITS]: [8], [COUNTS]: [6], ...fields });
		await expect(seen(file)).rejects.toThrow(why);
	});
});

describe('a file', () => {
	it('is refused where it is no TIFF, or ends too early', async () => {
		const whole = await fixture('pages.tif');
		for (const file of [
			new Blob(),
			new Blob(['II']),
			new Blob(['This is only a text.']),
			new Blob([new Uint8Array(40)]),
			// In what it says of its second page.
			whole.slice(0, (await pagesOf(whole))[1] + 40),
		])
			await expect(pagesOf(file)).rejects.toThrow();
	});

	it.each([
		['its bytes are in no order', 0, 88],
		['it is of another version', 3, 44],
	])('is refused where %s, whatever comes then', async (_, at, byte) => {
		const bytes = new Uint8Array(await (await fixture('rgb-other-order.tif')).arrayBuffer());
		expect(await pagesOf(new Blob([bytes]))).toHaveLength(1);
		bytes[at] = byte;
		await expect(pagesOf(new Blob([bytes]))).rejects.toThrow('damaged');
	});

	it('is refused where it has no page', async () => {
		await expect(pagesOf(new Blob([new Uint8Array([73, 73, 42, 0, 0, 0, 0, 0])]))).rejects.toThrow(
			'damaged',
		);
	});

	it('of nothing but a small copy is seen for that', async () => {
		const copy = { [KIND]: [1], [WIDTH]: [1], [HEIGHT]: [1], [OFFSETS]: [8] };
		expect(await pagesOf(tiff([7], copy))).toEqual([9]);
	});

	it('that leads back to an earlier page has each once', async () => {
		// The table of its only page begins at 9.
		const file = tiff([7], { [WIDTH]: [1], [HEIGHT]: [1], [OFFSETS]: [8] }, 9);
		expect(await pagesOf(file)).toEqual([9]);
	});
});
