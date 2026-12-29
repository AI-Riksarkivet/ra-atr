import { describe, expect, it } from 'vitest';
import {
	acceptsFile,
	chosenFiles,
	chosenFolder,
	droppedFiles,
	pastedFiles,
	sortOut,
	WithheldError,
} from './files.ts';

describe('acceptsFile', () => {
	const accepts = (name: string, type: string, accept = 'image/*,.pdf') =>
		acceptsFile({ name, type }, accept);

	it('takes a kind, an exact type and an ending', () => {
		expect(accepts('a.png', 'image/png')).toBe(true);
		expect(accepts('A.PDF', '')).toBe(true);
		expect(accepts('a.jpg', 'image/jpeg', 'image/jpeg')).toBe(true);
	});

	it('takes nothing else', () => {
		expect(accepts('a.txt', 'text/plain')).toBe(false);
		expect(accepts('a', '', '')).toBe(false);
	});

	it('leaves out what macOS writes beside a file', () => {
		expect(accepts('._sida 1.jpg', 'image/jpeg')).toBe(false);
	});
});

describe('sortOut', () => {
	it('tells of what is left out, but not of what the computer put there', () => {
		const names = ['1.jpg', 'notes.txt', '.DS_Store', '._1.jpg', 'Thumbs.db', '2.jpg'];
		const files = names.map((name) => new File([], name));
		const paths = new Map(files.map((file) => [file, `Bok/${file.name}`]));
		const { refused, ...rest } = sortOut({ files, folder: 'Bok', paths }, '.jpg');
		expect(rest.files.map(({ name }) => name)).toEqual(['1.jpg', '2.jpg']);
		expect(rest).toMatchObject({ folder: 'Bok', paths });
		expect(refused.map(({ name }) => name)).toEqual(['notes.txt']);
	});
});

describe('chosenFiles', () => {
	it('puts them in the order of their names, whatever order the dialog gives them in', () => {
		const list = ['sida 10.jpg', 'sida 1.jpg', 'sida 2.jpg'].map((name) => new File([], name));
		const { files } = chosenFiles(list);
		expect(files.map(({ name }) => name)).toEqual(['sida 1.jpg', 'sida 2.jpg', 'sida 10.jpg']);
		expect(chosenFiles(null)).toEqual({ files: [] });
	});
});

describe('chosenFolder', () => {
	it('sorts pages as a person counts and gives the folder its name', () => {
		const file = (webkitRelativePath: string) => ({ webkitRelativePath }) as File;
		const list = ['Bok/sida 10.jpg', 'Bok/sida 2.jpg', 'Bok/sida 1.jpg'].map(file);
		const { files, folder, paths } = chosenFolder(list as unknown as FileList);
		expect(folder).toBe('Bok');
		const sorted = ['Bok/sida 1.jpg', 'Bok/sida 2.jpg', 'Bok/sida 10.jpg'];
		expect((files as File[]).map((each) => each.webkitRelativePath)).toEqual(sorted);
		expect(files.map((each) => paths?.get(each))).toEqual(sorted);
	});

	it('leaves out what is in a hidden folder', () => {
		const list = ['.Bok/1.jpg', '.Bok/.thumbnails/1.jpg'].map((webkitRelativePath) => ({
			webkitRelativePath,
		}));
		const { files } = chosenFolder(list as unknown as FileList);
		expect((files as File[]).map((each) => each.webkitRelativePath)).toEqual(['.Bok/1.jpg']);
	});
});

describe('droppedFiles', () => {
	/** An entry of a drop, as a browser gives it: a folder where it has `inside`. */
	const entry = (path: string, inside?: FileSystemEntry[]): FileSystemEntry => {
		const name = path.split('/').at(-1)!;
		const left = [inside ?? [], []];
		return {
			name,
			fullPath: path,
			isFile: !inside,
			isDirectory: !!inside,
			file: (give: (file: File) => void) => give(new File([], name)),
			createReader: () => ({
				readEntries: (give: (part: FileSystemEntry[]) => void) => give(left.shift() ?? []),
			}),
		} as unknown as FileSystemEntry;
	};
	const drop = async (...entries: FileSystemEntry[]) => {
		const items = entries.map((each) => ({ webkitGetAsEntry: () => each }));
		const { files, folder, paths } = await droppedFiles({ items } as unknown as DataTransfer);
		return [files.map((file) => paths?.get(file)), folder];
	};

	it('goes through a folder and those in it, but for the hidden ones', async () => {
		const hidden = entry('/Bok/.thumbnails', [entry('/Bok/.thumbnails/3.jpg')]);
		const inner = entry('/Bok/del 2', [entry('/Bok/del 2/1.jpg')]);
		const folder = entry('/Bok', [
			entry('/Bok/sida 10.jpg'),
			entry('/Bok/sida 2.jpg'),
			inner,
			hidden,
		]);
		expect(await drop(folder)).toEqual([
			['/Bok/del 2/1.jpg', '/Bok/sida 2.jpg', '/Bok/sida 10.jpg'],
			'Bok',
		]);
	});

	it('gives no name to what is dropped from several places', async () => {
		const folder = entry('/Bok', [entry('/Bok/1.jpg')]);
		expect(await drop(entry('/a.jpg'), folder)).toEqual([['/a.jpg', '/Bok/1.jpg'], undefined]);
	});
});

/** What an event brings that has no folders in it: files, or texts by their types. */
const brought = (files: string[], texts: Record<string, string> = {}): DataTransfer =>
	({
		items: [],
		files: files.map((name) => new File([], name)),
		types: [...(files.length > 0 ? ['Files'] : []), ...Object.keys(texts)],
		getData: (type: string) => texts[type] ?? '',
	}) as unknown as DataTransfer;

describe('what a browser keeps from the page', () => {
	it('is an error, dropped or pasted, and a link is none', async () => {
		const withheld = brought([], { 'text/uri-list': '', 'text/html': '' });
		await expect(droppedFiles(withheld)).rejects.toBeInstanceOf(WithheldError);
		await expect(pastedFiles(withheld)).rejects.toBeInstanceOf(WithheldError);
		const link = brought([], { 'text/uri-list': 'https://example.org/1.jpg' });
		expect(await droppedFiles(link)).toEqual({ files: [] });
	});
});

describe('pastedFiles', () => {
	const copied = async () => [new File([], 'image.png')];
	const names = async (...given: Parameters<typeof pastedFiles>) =>
		(await pastedFiles(...given)).files.map(({ name }) => name);

	it('puts several in the order of their names', async () => {
		expect(await names(brought(['sida 10.jpg', 'sida 2.jpg']))).toEqual([
			'sida 2.jpg',
			'sida 10.jpg',
		]);
	});

	it('takes the files that come with the paste', async () => {
		expect(await names(brought(['a.jpg']), copied)).toEqual(['a.jpg']);
	});

	it('asks for a copied picture where none comes with it, but not for a text', async () => {
		expect(await names(brought([]))).toEqual([]);
		expect(await names(brought([]), copied)).toEqual(['image.png']);
		// As a browser copies a picture out of a page.
		expect(await names(brought([], { 'text/html': '<img>' }), copied)).toEqual(['image.png']);
		expect(await names(brought([], { 'text/plain': 'a' }), copied)).toEqual([]);
	});
});
