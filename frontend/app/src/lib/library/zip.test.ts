import { describe, expect, it } from 'vitest';
import { onDisk } from '#lib/disk-file.fixtures.ts';
import type { AnyBlob } from '#lib/disk-file.ts';
import { unzip, zip, type Entry } from './zip.ts';

const text = (n: number) => 'word '.repeat(n);
const entries: Entry[] = [
	{ name: 'volume.json', data: new Blob(['{}']), shrinks: true },
	{ name: 'text/å.json', data: new Blob([text(500)]), shrinks: true },
	{ name: 'pictures/00001.jpg', data: new Blob([new Uint8Array([1, 2, 3])]) },
	{ name: 'pictures/00002.jpg', data: new Blob([]) },
];
const bytesOf = async (data: AnyBlob) => [...new Uint8Array(await data.arrayBuffer())];

/** What Python's `zipfile` made of two files, with a note at the end. */
const BY_ANOTHER = Uint8Array.from(
	atob(
		[
			'UEsDBBQAAAgIAMCbl1115Lf/CgAAAGQAAAAMAAAAdGV4dC/DpS5qc29uK88vSlEopy0BAFBLAwQUAAAAAADAm5ddHYC8VQMA',
			'AAADAAAACwAAAHBpY3R1cmUuanBnAQIDUEsBAhQDFAAACAgAwJuXXXXkt/8KAAAAZAAAAAwAAAAAAAAAAAAAAIABAAAAAHRl',
			'eHQvw6UuanNvblBLAQIUAxQAAAAAAMCbl10dgLxVAwAAAAMAAAALAAAAAAAAAAAAAACAATQAAABwaWN0dXJlLmpwZ1BLBQYA',
			'AAAAAgACAHMAAABgAAAACwB3aXRoIGEgbm90ZQ==',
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
			expect(await bytesOf(await files.get(name)!())).toEqual(await bytesOf(data));
	});

	it('makes text smaller, and leaves pictures as they are', async () => {
		const file = await zip(entries);
		expect(file.size).toBeLessThan(text(500).length / 2);
		const picture = await (await unzip(file)).get('pictures/00001.jpg')!();
		expect(await bytesOf(picture)).toEqual([1, 2, 3]);
	});

	it('on the disk is read only where its list is, and what is asked for', async () => {
		const picture = { name: 'pictures/00002.jpg', data: new Blob([new Uint8Array(1_000_000)]) };
		const content = await (await zip([...entries, picture])).arrayBuffer();
		const { file, reads } = onDisk('Brev.ra-atr', new Uint8Array(content));
		const files = await unzip(file);
		expect(await (await files.get(entries[0].name)!()).text()).toBe(await entries[0].data.text());
		const large = await files.get(picture.name)!();
		expect(large.size).toBe(1_000_000);
		const read = reads.reduce((sum, [from, to]) => sum + to - from, 0);
		expect(read).toBeLessThan(80_000);
	});

	it('of another program is read as well', async () => {
		const files = await unzip(new Blob([BY_ANOTHER]));
		expect(await (await files.get('text/å.json')!()).text()).toBe(text(20));
		expect(await bytesOf(await files.get('picture.jpg')!())).toEqual([1, 2, 3]);
	});

	it('that is none, or was cut off, says so', async () => {
		await expect(unzip(new Blob([text(20_000)]))).rejects.toThrow('no ZIP');
		await expect(unzip(new Blob([]))).rejects.toThrow();
		const file = await zip(entries);
		await expect(unzip(file.slice(0, file.size - 30))).rejects.toThrow('no ZIP');
		await expect(unzip(file.slice(200))).rejects.toThrow();
	});
});
