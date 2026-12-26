/** What is at the ends of packed data, and what is damaged. Whole ones are in `pieces.test.ts`. */
import { describe, expect, it } from 'vitest';
import { inflate, unpackBits, unpackLzw } from './unpack.ts';

describe('runs of bytes', () => {
	it('end where the piece does', () => {
		expect([...unpackBits(new Uint8Array([2, 1, 2, 3]), 2)]).toEqual([1, 2]);
		expect([...unpackBits(new Uint8Array([0, 9, 254, 7]), 3)]).toEqual([9, 7, 7]);
	});

	it('may have a byte between them that says nothing', () => {
		expect([...unpackBits(new Uint8Array([128, 0, 7, 128, 0, 8]), 3)]).toEqual([7, 8, 0]);
	});
});

const [CLEAR, END] = [256, 257];

/** Codes one after the other, each as long as what the reader has in its table by then needs. */
function codes(list: readonly number[]): Uint8Array {
	let bits = '';
	let since = 0;
	for (const code of list) {
		const known = END + Math.max(1, since);
		const length = known < 511 ? 9 : known < 1023 ? 10 : known < 2047 ? 11 : 12;
		bits += code.toString(2).padStart(length, '0');
		since = code === CLEAR ? 0 : since + 1;
	}
	return Uint8Array.from(bits.match(/.{1,8}/g)!, (byte) => Number.parseInt(byte.padEnd(8, '0'), 2));
}

/** LZW as the format describes it, with one table for all of it. */
function packLzw(data: Uint8Array): Uint8Array {
	const textOf = (byte: number) => String.fromCharCode(byte);
	const table = new Map(Array.from({ length: CLEAR }, (_, byte) => [textOf(byte), byte]));
	const written = [CLEAR];
	let known = '';
	for (const byte of data) {
		const longer = known + textOf(byte);
		if (table.has(longer)) {
			known = longer;
			continue;
		}
		written.push(table.get(known)!);
		if (table.size + 2 < 4096) table.set(longer, table.size + 2);
		known = textOf(byte);
	}
	return codes([...written, table.get(known)!, END]);
}

describe('LZW', () => {
	it('goes on with a table that is full', () => {
		let number = 1;
		const data = Uint8Array.from({ length: 20_000 }, () => {
			number = (number * 16_807) % 2_147_483_647;
			return number & 15;
		});
		const packed = packLzw(data);
		// Far more codes than the table has room for.
		expect(packed.length * 8).toBeGreaterThan(5000 * 12);
		expect(unpackLzw(packed, data.length)).toEqual(data);
	});

	it('ends where it says so, whatever comes then', () => {
		expect([...unpackLzw(codes([CLEAR, 65, 66, END, 67]), 4)]).toEqual([65, 66, 0, 0]);
	});

	it('is left empty after a damaged place', () => {
		expect([...unpackLzw(codes([CLEAR, 65, 300, 66]), 4)]).toEqual([65, 0, 0, 0]);
	});

	it('is refused where it is written as before the format was settled', () => {
		expect(() => unpackLzw(new Uint8Array([0, 1, 130, 4]), 4)).toThrow('old LZW');
	});
});

describe('deflated data', () => {
	const deflated = async (data: Uint8Array<ArrayBuffer>) => {
		const packed = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'));
		return new Uint8Array(await new Response(packed).arrayBuffer());
	};
	const data = Uint8Array.from({ length: 5000 }, (_, i) => (i * i) >> 3);

	it('ends where the piece does', async () => {
		expect(await inflate(await deflated(data), 3000)).toEqual(data.slice(0, 3000));
		expect((await inflate(await deflated(data), 6000)).slice(4990, 5010)).toEqual(
			Uint8Array.from({ length: 20 }, (_, i) => data[4990 + i] ?? 0),
		);
	});

	it('is left empty after a damaged place, or as a whole where the file ends before it', async () => {
		const packed = await deflated(data);
		const out = await inflate(packed.slice(0, packed.length / 2), 5000);
		expect(out.slice(0, 100)).toEqual(data.slice(0, 100));
		expect(out.at(-1)).toBe(0);
		expect(await inflate(new Uint8Array(), 3)).toEqual(new Uint8Array(3));
	});

	it('is refused where it is something else', async () => {
		await expect(inflate(new Uint8Array([1, 2, 3, 4]), 3)).rejects.toThrow();
	});
});
