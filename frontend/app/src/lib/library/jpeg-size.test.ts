/** The size of a JPEG by its first bytes. The files are made here, as the format has them. */
import { describe, expect, it } from 'vitest';
import { onDisk } from '#lib/disk-file.fixtures.ts';
import { jpegSize } from './jpeg-size.ts';

const two = (n: number, isLittle = false): number[] =>
	isLittle ? [n & 255, n >> 8] : [n >> 8, n & 255];
const four = (n: number, isLittle = false): number[] =>
	isLittle
		? [...two(n & 0xffff, true), ...two(n >>> 16, true)]
		: [...two(n >>> 16), ...two(n & 0xffff)];

const segment = (marker: number, bytes: readonly number[]): number[] => [
	0xff,
	marker,
	...two(bytes.length + 2),
	...bytes,
];
const frame = (width: number, height: number, marker = 0xc0): number[] =>
	segment(marker, [8, ...two(height), ...two(width), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const jfif = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, 1, 0x2c, 1, 0x2c, 0, 0]);
/** Notes with another field before the one that says how the picture is held, and so many bytes of something else. */
const notes = (orientation: number, isLittle: boolean, more = 0): number[] => {
	const field = (tag: number, value: number): number[] => [
		...two(tag, isLittle),
		...two(3, isLittle),
		...four(1, isLittle),
		...two(value, isLittle),
		0,
		0,
	];
	const order = isLittle ? 0x49 : 0x4d;
	const list = [...two(2, isLittle), ...field(259, 6), ...field(274, orientation), ...four(0)];
	const tiff = [order, order, ...two(42, isLittle), ...four(8, isLittle), ...list];
	return segment(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff, ...new Uint8Array(more)]);
};
const file = (...parts: readonly (readonly number[])[]): Blob =>
	new Blob([new Uint8Array([0xff, 0xd8, ...parts.flat()])]);
const PICTURE = [0xff, 0xda, 0, 12, 3, 1, 0, 2, 17, 3, 17, 0, 63, 0, 1, 2, 3];

describe('the size of a JPEG', () => {
	it('stands before the picture, whatever else does', async () => {
		const table = segment(0xc4, [0, 1, 2, 3, 4, 5, 6, 7]);
		expect(await jpegSize(file(jfif, table, frame(3507, 2480), PICTURE))).toEqual({
			width: 3507,
			height: 2480,
		});
		// One that comes in passes.
		expect(await jpegSize(file(jfif, frame(40, 30, 0xc2), PICTURE))).toEqual({
			width: 40,
			height: 30,
		});
	});

	it('is that of the picture as it is shown, by the notes of a camera', async () => {
		for (const isLittle of [true, false]) {
			const held = (orientation: number) =>
				jpegSize(file(notes(orientation, isLittle), frame(4000, 3000), PICTURE));
			expect(await held(1)).toEqual({ width: 4000, height: 3000 });
			expect(await held(3)).toEqual({ width: 4000, height: 3000 });
			expect(await held(6)).toEqual({ width: 3000, height: 4000 });
			expect(await held(8)).toEqual({ width: 3000, height: 4000 });
		}
	});

	it('is found behind much else, and behind bytes that only fill up', async () => {
		const colours = segment(0xe2, Array<number>(60_000).fill(7));
		const [filled, size] = [[0xff, 0xff, 0xff], frame(900, 1400)];
		expect(await jpegSize(file(notes(6, true), colours, colours, filled, size, PICTURE))).toEqual({
			width: 1400,
			height: 900,
		});
	});

	it('goes by the notes wherever what is read at once of the file ends', async () => {
		// What is read first ends before them, within them, and after them.
		for (const before of [16_300, 16_340, 16_360, 16_380, 16_390]) {
			const colours = segment(0xe2, Array<number>(before).fill(7));
			const picture = file(colours, notes(6, true), frame(900, 1400), PICTURE);
			expect(await jpegSize(picture)).toEqual({ width: 1400, height: 900 });
		}
	});

	it('is read at once, however long the notes are', async () => {
		const { file: picture, reads } = onDisk(
			'1.jpg',
			new Uint8Array([0xff, 0xd8, ...notes(6, true, 40_000), ...frame(900, 1400), ...PICTURE]),
		);
		expect(await jpegSize(picture)).toEqual({ width: 1400, height: 900 });
		// Its beginning, and what comes after the notes.
		expect(reads.map(([from]) => from)).toEqual([0, 40_000 + 2 + 4 + 6 + 8 + 2 + 24 + 4]);
	});

	it('is not made up where the notes are odd', async () => {
		const odd = notes(6, true);
		// Their list is said to begin far behind their end.
		odd.splice(4 + 6 + 4, 4, ...four(60_000, true));
		const other = segment(
			0xe1,
			[0x68, 0x74, 0x74, 0x70, 0x3a, 0x2f, 0x2f, 0x6e, 0x73, 0, 1, 2, 3, 4],
		);
		for (const notes of [odd, other, segment(0xe1, [0x45, 0x78])])
			expect(await jpegSize(file(notes, frame(20, 10)))).toEqual({ width: 20, height: 10 });
	});

	it('is not known of another file, nor of one that breaks off', async () => {
		const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13])]);
		const cut = file(jfif, frame(3507, 2480)).slice(0, 26);
		for (const each of [png, cut, file(jfif), file([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), new Blob([])])
			expect(await jpegSize(each)).toBeNull();
		// The size comes behind the picture, which hardly any program does.
		expect(await jpegSize(file(frame(3507, 0), PICTURE))).toBeNull();
	});
});
