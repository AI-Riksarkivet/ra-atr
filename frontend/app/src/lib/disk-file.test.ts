import { describe, expect, it } from 'vitest';
import { onDisk } from './disk-file.fixtures.ts';
import { asBlob, asFile, DiskFile, isReadable } from './disk-file.ts';

const TEXT = 'Den 4 maj 1882';

describe('a file on the disk', () => {
	it('is not read before somebody asks for what is in it', async () => {
		const { file, reads } = onDisk('brev.jpg', TEXT, { type: 'image/jpeg' });
		expect([file.name, file.type, file.size]).toEqual(['brev.jpg', 'image/jpeg', TEXT.length]);
		const part = file.slice(4, 9).named('del.txt', 'text/plain');
		expect(reads).toEqual([]);
		expect(await part.text()).toBe('4 maj');
		expect(reads).toEqual([[4, 9]]);
	});

	it('gives its parts, and parts of those, as a browser’s own does', async () => {
		const { file } = onDisk('brev.txt', TEXT, { piece: 3 });
		const own = new Blob([TEXT]);
		for (const [from, to] of [
			[0, 5],
			[4, 100],
			[14, 20],
			[30, 40],
			[9, 4],
		]) {
			const [part, wanted] = [file.slice(from, to), own.slice(from, to)];
			expect([part.size, await part.text()]).toEqual([wanted.size, await wanted.text()]);
			const [within, wantedThere] = [part.slice(1, 3), wanted.slice(1, 3)];
			expect([within.size, await within.text()]).toEqual([
				wantedThere.size,
				await wantedThere.text(),
			]);
		}
	});

	it('is a file as a browser takes it, whatever pieces it comes in', async () => {
		const { file } = onDisk('brev.txt', TEXT, { type: 'text/plain', piece: 4 });
		const whole = await file.whole();
		expect(whole).toBeInstanceOf(File);
		expect([whole.name, whole.type, await whole.text()]).toEqual(['brev.txt', 'text/plain', TEXT]);
		expect(new Uint8Array(await file.arrayBuffer())).toEqual(new TextEncoder().encode(TEXT));
	});

	it('is read once for all who ask for the whole of it at the same time, and is not held then', async () => {
		const { file, reads } = onDisk('brev.txt', TEXT);
		const [one, other] = await Promise.all([file.whole(), file.whole()]);
		expect([other === one, reads.length]).toEqual([true, 1]);
		expect(await file.whole()).not.toBe(one);
		expect(reads).toHaveLength(2);
	});

	it('that is gone can be read as soon as it is back', async () => {
		const disk = onDisk('brev.txt', TEXT);
		disk.isGone = true;
		await expect(disk.file.whole()).rejects.toMatch('No such file');
		expect(await isReadable(disk.file)).toBe(false);
		disk.isGone = false;
		expect(await isReadable(disk.file)).toBe(true);
		expect(await (await disk.file.whole()).text()).toBe(TEXT);
	});
});

describe('a file from wherever the app has it', () => {
	it('is taken by the browser as it is where it is the browser’s', async () => {
		const own = new Blob([TEXT]);
		expect(await asBlob(own)).toBe(own);
		expect(await (await asBlob(onDisk('brev.txt', TEXT).file)).text()).toBe(TEXT);
	});

	it('has parts that are files of their own', async () => {
		const { file, reads } = onDisk('brev.zip', TEXT);
		const parts = [new Blob([TEXT]), file].map((each) =>
			asFile(each.slice(4, 9), 'sida 1.jpg', 'image/jpeg'),
		);
		expect(parts.map(({ name, type, size }) => [name, type, size])).toEqual([
			['sida 1.jpg', 'image/jpeg', 5],
			['sida 1.jpg', 'image/jpeg', 5],
		]);
		expect(reads).toEqual([]);
		expect(await Promise.all(parts.map((each) => each.text()))).toEqual(['4 maj', '4 maj']);
	});

	it('is given to the browser with its own bytes, and not as a place in a larger one', async () => {
		const large = new File([TEXT], 'brev.zip');
		const part = asFile(large.slice(4, 9), 'sida 1.jpg', 'image/jpeg');
		// WebKit keeps the whole of the larger one in its database, in place of the part.
		expect(part).toBeInstanceOf(DiskFile);
		const whole = await asBlob(part);
		expect([whole.size, whole.type, await whole.text()]).toEqual([5, 'image/jpeg', '4 maj']);
	});
});
