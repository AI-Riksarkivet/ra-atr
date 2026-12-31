import { createInflateRaw } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onDisk } from '#lib/disk-file.fixtures.ts';
import { asBlob, DamagedError, type AnyBlob } from '#lib/disk-file.ts';
import { unzip, zip, type Entry } from './zip.ts';

afterEach(() => void vi.unstubAllGlobals());

const text = (n: number) => 'word '.repeat(n);
const entries: Entry[] = [
	{ name: 'volume.json', data: new Blob(['{}']), shrinks: true },
	{ name: 'text/å.json', data: new Blob([text(500)]), shrinks: true },
	{ name: 'pictures/00001.jpg', data: new Blob([new Uint8Array([1, 2, 3])]) },
	{ name: 'pictures/00002.jpg', data: new Blob([]) },
];
const bytesOf = async (data: AnyBlob) => [...new Uint8Array(await data.arrayBuffer())];

/** What Python's `zipfile` made of two files, the first with its time beside its name, and with a note at the end. */
const BY_ANOTHER = Uint8Array.from(
	atob(
		[
			'UEsDBBQAAAgIAMCbl1115Lf/CgAAAGQAAAAMAAkAdGV4dC/DpS5qc29uVVQFAAEAAAAAK88vSlEopy0BAFBLAwQUAAAA',
			'AADAm5ddHYC8VQMAAAADAAAACwAAAHBpY3R1cmUuanBnAQIDUEsBAhQDFAAACAgAwJuXXXXkt/8KAAAAZAAAAAwACQAA',
			'AAAAAAAAAIABAAAAAHRleHQvw6UuanNvblVUBQABAAAAAFBLAQIUAxQAAAAAAMCbl10dgLxVAwAAAAMAAAALAAAAAAAA',
			'AAAAAACAAT0AAABwaWN0dXJlLmpwZ1BLBQYAAAAAAgACAHwAAABpAAAACwB3aXRoIGEgbm90ZQ==',
		].join(''),
	),
	(c) => c.charCodeAt(0),
);

/** What a program writes that takes 64 bits for the size and the place of every file. */
const IN_64_BITS = Uint8Array.from(
	atob(
		[
			'UEsDBBQAAAAIAAAAn12AiPnlCgAAABEAAAAFAAAAMS50eHTLSM3JyVfIQJAAUEsBAhQDFAAAAAgAAACfXYCI+eX/////',
			'/////wUAHAAAAAAAAAAAAIAB/////zEudHh0AQAYABEAAAAAAAAACgAAAAAAAAAAAAAAAAAAAFBLBQYAAAAAAQABAE8A',
			'AAAtAAAAAAA=',
		].join(''),
	),
	(c) => c.charCodeAt(0),
);

describe('a ZIP', () => {
	it.each([
		['of the usual size', undefined],
		['whose numbers are in 64 bits', 0],
	])('%s gives back what went into it, in its order', async (_, full) => {
		const file = await zip(entries, { full });
		const files = await unzip(file);
		expect([...files.keys()]).toEqual(entries.map(({ name }) => name));
		for (const { name, data } of entries)
			expect(await bytesOf(await files.get(name)!.blob())).toEqual(await bytesOf(data));
	});

	it('makes text smaller, and leaves pictures as they are', async () => {
		const file = await zip(entries);
		expect(file.size).toBeLessThan(text(500).length / 2);
		const picture = await (await unzip(file)).get('pictures/00001.jpg')!.blob();
		expect(await bytesOf(picture)).toEqual([1, 2, 3]);
	});

	it('on the disk is read only where its list is, and what is asked for', async () => {
		const picture = { name: 'pictures/00002.jpg', data: new Blob([new Uint8Array(1_000_000)]) };
		const content = await (await zip([...entries, picture])).arrayBuffer();
		const { file, reads } = onDisk('Brev.ra-atr', new Uint8Array(content));
		const files = await unzip(file);
		expect(await files.get(entries[0].name)!.text()).toBe(await entries[0].data.text());
		const large = await files.get(picture.name)!.blob();
		expect(large.size).toBe(1_000_000);
		const read = reads.reduce((sum, [from, to]) => sum + to - from, 0);
		expect(read).toBeLessThan(80_000);
	});

	it('gives no text that has changed on the way', async () => {
		const name = 'text/1.json';
		const said = 'Monmouth den 29, Elskade Syster och Svåger';
		const file = await zip([{ name, data: new Blob([said]), shrinks: true }]);
		const bytes = new Uint8Array(await file.arrayBuffer());
		const [from, size] = [30 + name.length, new DataView(bytes.buffer).getUint32(18, true)];
		// Most of them still unpack, and give other letters.
		for (let at = from; at < from + size; at++) {
			const other = bytes.slice();
			other[at] ^= 1;
			await expect((await unzip(new Blob([other]))).get(name)!.blob()).rejects.toThrow();
		}
	});

	it('of another program is read as well', async () => {
		const files = await unzip(new Blob([BY_ANOTHER]));
		expect(await files.get('text/å.json')!.text()).toBe(text(20));
		expect(await bytesOf(await files.get('picture.jpg')!.blob())).toEqual([1, 2, 3]);
	});

	it('that is none, or was cut off, says so', async () => {
		await expect(unzip(new Blob([text(20_000)]))).rejects.toThrow('no ZIP');
		await expect(unzip(new Blob([]))).rejects.toThrow();
		const file = await zip(entries);
		await expect(unzip(file.slice(0, file.size - 30))).rejects.toThrow('no ZIP');
		await expect(unzip(file.slice(200))).rejects.toThrow();
	});
});

/** Where the record of the first entry begins in the list, and what is written into it there. */
async function changed(file: Blob, ...changes: [at: number, value: number, bytes: 2 | 4][]) {
	const bytes = new Uint8Array(await file.arrayBuffer());
	const view = new DataView(bytes.buffer);
	const list = view.getUint32(bytes.length - 22 + 16, true);
	for (const [at, value, size] of changes)
		if (size === 2) view.setUint16(list + at, value, true);
		else view.setUint32(list + at, value, true);
	return new Blob([bytes]);
}
const packed = (name: string, data: BlobPart) =>
	zip([{ name, data: new Blob([data]), shrinks: true }]);
const first = async (file: AnyBlob) => [...(await unzip(file)).values()][0];

/** Unpacks no more than what is read of it, as every browser does. That of Node takes all that it can get. */
class Unpacking {
	readonly readable: ReadableStream<Uint8Array>;
	readonly writable: WritableStream<Uint8Array>;
	constructor() {
		const inflate = createInflateRaw();
		const done: Uint8Array[] = [];
		inflate.on('data', (piece) => done.push(new Uint8Array(piece)));
		const both = new TransformStream<Uint8Array, Uint8Array>({
			async transform(piece, into) {
				await new Promise((resolve) => inflate.write(piece, resolve));
				for (const each of done.splice(0)) into.enqueue(each);
			},
		});
		({ readable: this.readable, writable: this.writable } = both);
	}
}

describe('a file in a ZIP that somebody else made', () => {
	// Bytes that hardly get smaller, as those of a picture.
	let seed = 1;
	const noise = Uint8Array.from({ length: 3_000_000 }, () => (seed = (seed * 48271) % 2147483647));

	it('is unpacked as far as it is asked for, and whole where all of it is', async () => {
		const zipped = new Uint8Array(await (await packed('1.jpg', noise)).arrayBuffer());
		vi.stubGlobal('DecompressionStream', Unpacking);
		const { file: disk, reads } = onDisk('Bok.zip', zipped);
		const file = await (await first(disk)).file('1.jpg', 'image/jpeg');
		expect(file).toMatchObject({ name: '1.jpg', type: 'image/jpeg', size: noise.length });
		reads.length = 0;
		expect(await bytesOf(file.slice(10, 20))).toEqual(Array.from(noise.slice(10, 20)));
		expect(reads.reduce((sum, [from, to]) => sum + to - from, 0)).toBeLessThan(200_000);
		expect(new Uint8Array(await (await asBlob(file)).arrayBuffer())).toEqual(noise);
	});

	it('is unpacked once for all who ask for parts far into it', async () => {
		const zipped = new Uint8Array(await (await packed('1.pdf', noise)).arrayBuffer());
		const { file: disk, reads } = onDisk('Bok.zip', zipped);
		const file = await (await first(disk)).file('1.pdf', 'application/pdf');
		reads.length = 0;
		for (const at of [2_900_000, 2_000_000, 2_500_000])
			expect(await bytesOf(file.slice(at, at + 5))).toEqual(Array.from(noise.slice(at, at + 5)));
		expect(reads.reduce((sum, [from, to]) => sum + to - from, 0)).toBeLessThan(3_100_000);
	});

	it('that grows larger than it says is given up at once', async () => {
		const bomb = await changed(await packed('1.jpg', new Uint8Array(50_000_000)), [24, 1000, 4]);
		const file = await (await first(bomb)).file('1.jpg', 'image/jpeg');
		await expect(asBlob(file)).rejects.toBeInstanceOf(DamagedError);
		await expect((await first(bomb)).text()).rejects.toBeInstanceOf(DamagedError);
	});

	it.each([
		['locked with a password', [8, 0x0801, 2], 'locked'],
		['packed in a way that is not known', [10, 9, 2], 'packed'],
		['larger than anything so small can hold', [24, 0x7fffffff, 4], 'broken'],
		['beyond the end of the file', [42, 0x7fffffff, 4], 'broken'],
	] as const)('says what is wrong where it is %s', async (_, [at, value, size], why) => {
		const entry = await first(await changed(await packed('1.jpg', text(500)), [at, value, size]));
		expect(entry.why).toBe(why);
		await expect(entry.file('1.jpg', '')).rejects.toThrow();
		await expect(entry.blob()).rejects.toThrow();
	});

	it('has nothing wrong with it else', async () => {
		for (const { why } of (await unzip(await zip(entries))).values()) expect(why).toBeUndefined();
	});

	it('is refused with all others where they say to lie in the same place', async () => {
		const file = await zip([1, 2, 3].map((n) => ({ name: `${n}.jpg`, data: new Blob([noise]) })));
		expect((await unzip(file)).size).toBe(3);
		const bytes = new Uint8Array(await file.arrayBuffer());
		const view = new DataView(bytes.buffer);
		// A list as long as before over the content of one: what is said to be in it is more than there is.
		const list = view.getUint32(bytes.length - 6, true);
		const small = new Blob([bytes.slice(0, noise.length + 40), bytes.slice(list)]);
		const moved = new Uint8Array(await small.arrayBuffer());
		new DataView(moved.buffer).setUint32(moved.length - 6, noise.length + 40, true);
		await expect(unzip(new Blob([moved]))).rejects.toThrow('more');
	});

	it('has its name in the letters of an older Windows, or in UTF-8 without a word of it', async () => {
		const named = async (name: number[]) => {
			const file = await zip([{ name: 'x'.repeat(name.length), data: new Blob(['a']) }]);
			const bytes = new Uint8Array(await (await changed(file, [8, 0, 2])).arrayBuffer());
			const list = new DataView(bytes.buffer).getUint32(bytes.length - 6, true);
			bytes.set(name, list + 46);
			return [...(await unzip(new Blob([bytes]))).keys()][0];
		};
		expect(await named([0x86, 0x84, 0x94, 0x8f])).toBe('åäöÅ');
		expect(await named([...new TextEncoder().encode('åäö')])).toBe('åäö');
	});

	it('may have its sizes in 64 bits, however small it is', async () => {
		const files = await unzip(new Blob([IN_64_BITS]));
		expect(await files.get('1.txt')!.text()).toBe('hello hello hello');
	});
});
