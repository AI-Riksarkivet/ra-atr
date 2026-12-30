/** What a ZIP brings, beside what else is opened with it. */
import { describe, expect, it } from 'vitest';
import { onDisk } from '#lib/disk-file.fixtures.ts';
import type { AnyFile } from '#lib/disk-file.ts';
import { unpackZips } from './zip-files.ts';
import { zip } from './zip.ts';

const KINDS = '.jpg,.xml';
const zipOf = async (name: string, paths: string[]): Promise<File> => {
	const entries = paths.map((path) => ({
		name: path,
		data: new Blob([path.endsWith('/') ? '' : `content of ${path}`]),
		shrinks: path.endsWith('.xml'),
	}));
	return new File([await zip(entries)], name);
};
/** Set these two bytes in the list, of the entry with that number. */
async function changed(file: File, nth: number, at: number, value: number): Promise<File> {
	const bytes = new Uint8Array(await file.arrayBuffer());
	const view = new DataView(bytes.buffer);
	let record = view.getUint32(bytes.length - 6, true);
	for (let i = 0; i < nth; i++) record += 46 + view.getUint16(record + 28, true);
	view.setUint16(record + at, value, true);
	return new File([bytes], file.name);
}
const names = (files: readonly AnyFile[]) => files.map(({ name }) => name);
const open = (...files: AnyFile[]) => unpackZips({ files, refused: [] }, KINDS);

describe('a ZIP', () => {
	it('is the folder that it holds, with each file where it lay', async () => {
		const { files, folder, paths, parts, failures } = await open(
			await zipOf('export_job_7.zip', [
				'1234/Brev/mets.xml',
				'1234/Brev/10.jpg',
				'1234/Brev/page/10.xml',
				'1234/Brev/2.jpg',
				'1234/Brev/page/',
				'1234/Brev/page/2.xml',
			]),
		);
		expect(folder).toBe('Brev');
		expect(names(files)).toEqual(['2.jpg', '10.jpg', 'mets.xml', '2.xml', '10.xml']);
		expect(paths?.get(files[3])).toBe('export_job_7.zip/1234/Brev/page/2.xml');
		expect(files[0].type).toBe('image/jpeg');
		expect(await files[3].text()).toBe('content of 1234/Brev/page/2.xml');
		expect([parts.length, failures]).toEqual([1, []]);
	});

	it('has its own name where what is in it lies in no folder, or in several', async () => {
		expect((await open(await zipOf('Bok.ZIP', ['1.jpg', '2.jpg']))).folder).toBe('Bok');
		expect((await open(await zipOf('Bok.zip', ['a/1.jpg', 'b/2.jpg']))).folder).toBe('Bok');
	});

	it('tells of what is of another kind, and not of what a computer left there', async () => {
		const { files, folder, refused } = await open(
			await zipOf('Bok.zip', [
				'Brev/1.jpg',
				'Brev/notes.docx',
				'Brev/inner.zip',
				'Brev/.thumbnails/1.jpg',
				'__MACOSX/Brev/._1.jpg',
			]),
		);
		expect([names(files), folder]).toEqual([['1.jpg'], 'Brev']);
		expect(names(refused)).toEqual(['inner.zip', 'notes.docx']);
	});

	it('passes over names that lead out of it, and takes those that an old Windows wrote', async () => {
		const paths = ['../../1.jpg', 'a/../../2.jpg', '/3.jpg', 'Brev\\page\\4.jpg'];
		const { files, paths: at } = await open(await zipOf('Bok.zip', paths));
		expect(files.map((file) => at?.get(file))).toEqual([
			'Bok.zip/3.jpg',
			'Bok.zip/Brev/page/4.jpg',
		]);
	});

	it('is a part of its own beside other files and other ZIPs', async () => {
		const loose = new File([], '1.jpg');
		const [one, two] = [await zipOf('A.zip', ['1.jpg']), await zipOf('B.zip', ['page/1.xml'])];
		const { parts, files, folder } = await open(loose, one, two);
		expect(parts.map((part) => [names(part.files), part.folder])).toEqual([
			[['1.jpg'], undefined],
			[['1.jpg'], 'A'],
			[['1.xml'], 'page'],
		]);
		expect([files.length, folder]).toEqual([3, undefined]);
	});

	it('from the disk is read by its list alone, and what lies in it packed not at all', async () => {
		const large = { name: '1.jpg', data: new Blob([new Uint8Array(5_000_000)]) };
		const bytes = new Uint8Array(await (await zip([large])).arrayBuffer());
		const { file, reads } = onDisk('Bok.zip', bytes);
		const { files } = await open(file);
		expect(files[0].size).toBe(5_000_000);
		expect(reads.reduce((sum, [from, to]) => sum + to - from, 0)).toBeLessThan(80_000);
	});
});

describe('what cannot be had of a ZIP', () => {
	it('is told of by its name, beside the rest', async () => {
		const file = await changed(await zipOf('Bok.zip', ['1.jpg', '2.jpg', '3.docx']), 1, 8, 0x0801);
		const { files, failures } = await open(await changed(file, 2, 8, 0x0801));
		expect(names(files)).toEqual(['1.jpg']);
		expect(failures).toMatchObject([{ why: 'locked', file: '2.jpg' }]);
	});

	it.each([
		['locked', 8, 0x0801],
		['packed', 10, 9],
	])('is told of once where all of it is %s', async (why, at, value) => {
		let file = await zipOf('Bok.zip', ['1.xml', '2.xml']);
		for (const nth of [0, 1]) file = await changed(file, nth, at, value);
		const { files, failures } = await open(file);
		expect(files).toEqual([]);
		expect(failures).toMatchObject([{ why, file: 'Bok.zip' }]);
	});

	it('is all of it where the file is none, is gone, or has nothing in it for the app', async () => {
		const gone = onDisk('gone.zip', 'abc');
		gone.isGone = true;
		const none = new File(['no ZIP at all'], 'none.zip');
		const { files, failures } = await open(none, gone.file, await zipOf('b.zip', ['a.docx']));
		expect(files).toEqual([]);
		expect(failures).toMatchObject([
			{ why: 'broken', file: 'none.zip' },
			{ why: 'gone', file: 'gone.zip' },
			{ why: 'nothing', file: 'b.zip' },
		]);
	});
});
