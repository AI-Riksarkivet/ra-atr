/** Which files hold pages, and which of them are held open. What draws them is a stand-in. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { onDisk } from '#lib/disk-file.fixtures.ts';
import type { AnyBlob, AnyFile } from '#lib/disk-file.ts';
import { jpeg } from '#lib/transcriptions/fixtures.ts';
import type { Drawn, Pages, Wanted } from './index.ts';

const { pdf, tiff, closed, full, size } = vi.hoisted(() => {
	const full = { width: 3000, height: 4000 };
	const size = async () => full;
	const closed: string[] = [];
	/** Two pages of each, which are drawn as its name and the number. */
	const opener = (kind: string) =>
		vi.fn(async (file: Blob): Promise<Pages> => {
			const name = `${kind} ${(file as File).name}`;
			return {
				count: 2,
				draw: async (page) => ({ picture: new Blob([`${name} ${page}`]), full }),
				size,
				close: () => void closed.push(name),
			};
		});
	return { pdf: opener('pdf'), tiff: opener('tiff'), closed, full, size };
});
vi.mock('./pdf.ts', () => ({ open: pdf }));
vi.mock('./tiff.ts', () => ({ open: tiff }));

const { canBeShown, letGo, lookInto, ownTextIn, PagesError, pictureOf, sizeIn, smallOf } =
	await import('./index.ts');

const PDF = '%PDF-1.7 and so on';
const file = (start: string, name: string, type = '') => new File([start], name, { type });
const pagesIn = async (from: AnyFile): Promise<number> => (await lookInto(from)).pages;
const drawn = async (from: AnyBlob, page = 1) => (await pictureOf(from, page)).text();

beforeEach(async () => {
	// Whatever was open is closed by others that take its place.
	for (const name of ['x', 'y', 'z']) await pagesIn(file(PDF, name));
	vi.clearAllMocks();
	closed.length = 0;
});

describe('a file', () => {
	it.each([
		['PDF', PDF, 'pdf'],
		['TIFF', 'II*\0', 'tiff'],
		['TIFF of the other order', 'MM\0*', 'tiff'],
		['TIFF of more than four gigabytes', 'II+\0', 'tiff'],
	])('is known by its first bytes, whatever its name says: %s', async (_, start, kind) => {
		const picture = file(start, 'brev.jpg', 'image/jpeg');
		expect(await pagesIn(picture)).toBe(2);
		expect(await drawn(picture, 2)).toBe(`${kind} brev.jpg 2`);
	});

	it('is a PDF, too, where that begins with something else', async () => {
		expect(await drawn(file('junk %PDF-1.4', 'a.pdf', 'application/pdf'))).toBe('pdf a.pdf 1');
	});

	it('is a picture else, one page, and is given as it is', async () => {
		const jpeg = '\xff\xd8\xff';
		const pictures = [
			file(jpeg, 'a.jpg', 'image/jpeg'),
			file(jpeg, 'really a jpeg.tif', 'image/tiff'),
			file('II', 'a.png'),
			new Blob(),
		];
		for (const picture of pictures) {
			expect(await pagesIn(picture as File)).toBe(1);
			expect(await pictureOf(picture, 1)).toBe(picture);
		}
		expect(pdf).not.toHaveBeenCalled();
		expect(tiff).not.toHaveBeenCalled();
	});

	it('can be shown where it holds pages, or is a picture that the browser draws', async () => {
		vi.stubGlobal('createImageBitmap', async (picture: Blob) => {
			if ((await picture.text()) !== 'a picture') throw new Error('It is damaged');
			return { width: 30, height: 20, close: () => {} };
		});
		expect(await canBeShown(file('a picture', 'a.jpg'))).toBe(true);
		expect(await canBeShown(file(PDF, 'a.pdf'))).toBe(true);
		expect(await canBeShown(file('a pic', 'cut short.jpg'))).toBe(false);
		expect(await canBeShown(file('', 'empty.jpg'))).toBe(false);
		vi.unstubAllGlobals();
	});
});

describe('a file on the disk', () => {
	it('is known by how it begins, and nothing else of it is read for that', async () => {
		const bytes = await new Blob([jpeg(3000, 2000), new Uint8Array(1e6)]).bytes();
		const [picture, pages] = [onDisk('1.jpg', bytes), onDisk('1.pdf', PDF.padEnd(1e6))];
		expect(await lookInto(picture.file)).toEqual({ pages: 1, size: { width: 3000, height: 2000 } });
		expect(await lookInto(pages.file)).toEqual({ pages: 2, mayHoldText: true });
		expect([picture.reads, pages.reads]).toEqual([[[0, 16_384]], [[0, 16_384]]]);
	});

	it('says its size also behind long notes, and one page of a file of pages says it, too', async () => {
		const notes = [0xff, 0xe2, 0xff, 0xff, ...new Uint8Array(0xffff - 2)];
		const head = await new Blob([jpeg(3000, 2000)]).bytes();
		const bytes = new Uint8Array([...head.slice(0, 2), ...notes, ...head.slice(2), 0, 0, 0]);
		const { file: picture, reads } = onDisk('1.jpg', bytes);
		expect(await lookInto(picture)).toEqual({ pages: 1, size: { width: 3000, height: 2000 } });
		expect(reads).toHaveLength(2);

		const draw = async () => ({ picture: new Blob(), full });
		tiff.mockResolvedValueOnce({ count: 1, draw, size });
		expect(await lookInto(file('II*\0', '1.tif'))).toEqual({ pages: 1, size: full });
		// It has a page, whatever that is.
		const broken = () => Promise.reject(new Error('no such page'));
		pdf.mockResolvedValueOnce({ count: 1, draw, size: broken });
		expect(await lookInto(file(PDF, '1.pdf'))).toEqual({ pages: 1, mayHoldText: true });
	});

	it('gives the text that a page holds, where it is a file that can', async () => {
		const text = vi.fn(async () => null);
		pdf.mockResolvedValueOnce({ count: 1, draw: vi.fn(), size, text });
		const brev = file(PDF, 'brev.pdf');
		expect(await ownTextIn(brev, 1)).toBeNull();
		expect(text).toHaveBeenCalledWith(1);
		expect(await ownTextIn(file('II*\0', '1.tif'), 1)).toBeNull();
	});

	it('is a picture that a browser shows once it is asked for', async () => {
		const { file } = onDisk('1.jpg', 'a picture', { type: 'image/jpeg' });
		const picture = await pictureOf(file, 1);
		expect(picture).toBeInstanceOf(File);
		expect([picture.type, await picture.text()]).toEqual(['image/jpeg', 'a picture']);
	});

	it('is gone where it cannot be read, whatever is asked of it, and may be back later', async () => {
		const disk = onDisk('brev.pdf', PDF);
		disk.isGone = true;
		const gone = { why: 'gone', file: 'brev.pdf', cause: expect.stringContaining('No such file') };
		await expect(pagesIn(disk.file)).rejects.toMatchObject(gone);
		await expect(pictureOf(disk.file, 1)).rejects.toMatchObject(gone);
		await expect(smallOf(disk.file, 1, 440)).rejects.toMatchObject(gone);
		disk.isGone = false;
		expect(await drawn(disk.file)).toBe('pdf brev.pdf 1');
	});

	it('is gone, too, where it breaks off in the middle', async () => {
		const disk = onDisk('1.jpg', 'a picture');
		const { slice } = disk.file;
		// Its first bytes can still be read.
		disk.file.slice = (...range) => {
			const part = slice.apply(disk.file, range);
			const arrayBuffer = async () => ((disk.isGone = true), new ArrayBuffer(5));
			return Object.assign(part, { arrayBuffer });
		};
		await expect(pictureOf(disk.file, 1)).rejects.toMatchObject({ why: 'gone', file: '1.jpg' });
	});
});

describe('how large a page is', () => {
	/** A browser's picture: it knows the size of a file that begins as one. */
	class StandIn {
		naturalWidth = 30;
		naturalHeight = 20;
		onload!: () => void;
		onerror!: () => void;
		#src = '';
		get src(): string {
			return this.#src;
		}
		set src(address: string) {
			this.#src = address;
			void fetch(address)
				.then((answer) => answer.text())
				.then((text) => (text.startsWith('\xff\xd8') ? this.onload() : this.onerror()));
		}
	}

	it('is known without drawing it', async () => {
		vi.stubGlobal('Image', StandIn);
		expect(await sizeIn(file(PDF, 'a.pdf'), 2)).toBe(full);
		expect(await sizeIn(file('\xff\xd8\xff', 'a.jpg'), 1)).toEqual({ width: 30, height: 20 });
		expect(await sizeIn(file('a text', 'a.jpg'), 1)).toBeNull();
	});
});

describe('a file of pages', () => {
	it('is opened once for all that is asked of it', async () => {
		const brev = file(PDF, 'brev');
		const asked = [pagesIn(brev), drawn(brev, 1), drawn(brev, 2)];
		expect(await Promise.all(asked)).toEqual([2, 'pdf brev 1', 'pdf brev 2']);
		await drawn(brev);
		expect(pdf).toHaveBeenCalledTimes(1);
	});

	it('is closed when three others were asked for after it', async () => {
		const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((name) => file(PDF, name));
		for (const each of [a, b, c, a, d]) await pagesIn(each);
		await Promise.resolve();
		expect(closed).toEqual(expect.arrayContaining(['pdf b']));
		expect(closed).not.toContain('pdf a');
		await drawn(a);
		expect(pdf).toHaveBeenCalledTimes(4);
	});

	it('is not closed under whoever is at work with it', async () => {
		const { promise: isDrawn, resolve } = Promise.withResolvers<Drawn>();
		pdf.mockResolvedValueOnce({
			count: 1,
			draw: () => isDrawn,
			size,
			close: () => void closed.push('at work'),
		});
		const picture = drawn(file(PDF, 'slow'));
		await vi.waitFor(() => expect(pdf).toHaveBeenCalledTimes(1));
		for (const name of ['a', 'b', 'c', 'd']) await pagesIn(file(PDF, name));
		expect(closed).not.toContain('at work');
		resolve({ picture: new Blob(['done']), full });
		expect(await picture).toBe('done');
		// Now it goes like any other.
		await pagesIn(file(PDF, 'e'));
		await Promise.resolve();
		expect(closed).toContain('at work');
	});

	it('is drawn as large as it is, or as small as it is asked for', async () => {
		const asked: Wanted[] = [];
		pdf.mockResolvedValueOnce({
			count: 1,
			draw: async (_, wanted) => {
				asked.push(wanted);
				return { picture: new Blob(), full };
			},
			size,
		});
		const brev = file(PDF, 'brev');
		await pictureOf(brev, 1);
		expect((await smallOf(brev, 1, 440)).full).toBe(full);
		expect(asked).toEqual([
			{ height: Infinity, quality: 0.95 },
			{ height: 440, quality: 0.8 },
		]);
	});

	it('is drawn once for two that ask for the same page one after the other', async () => {
		const draw = vi.fn(async (page: number) => ({ picture: new Blob([String(page)]), full }));
		pdf.mockResolvedValueOnce({ count: 9, draw, size });
		const brev = file(PDF, 'brev');
		const asked = await Promise.all([1, 1, 2, 2, 1].map((page) => pictureOf(brev, page)));
		expect(await Promise.all(asked.map((picture) => picture.text()))).toEqual([...'11221']);
		expect(asked[1]).toBe(asked[0]);
		expect(draw).toHaveBeenCalledTimes(3);
		// A small one is no whole one.
		await smallOf(brev, 1, 440);
		await pictureOf(brev, 1);
		expect(draw).toHaveBeenCalledTimes(4);
	});

	it('is closed when nobody is to ask for it any more, once those at work with it are done', async () => {
		const [idle, busy] = [file(PDF, 'idle'), file(PDF, 'busy')];
		await drawn(idle);
		letGo(idle);
		await vi.waitFor(() => expect(closed).toContain('pdf idle'));
		// Nothing is open of this one by now, nor of what is not there.
		letGo(idle);
		letGo(undefined);

		const { promise, resolve } = Promise.withResolvers<Drawn>();
		const close = () => void closed.push('busy');
		pdf.mockResolvedValueOnce({ count: 1, draw: () => promise, size, close });
		const drawing = pictureOf(busy, 1);
		await vi.waitFor(() => expect(pdf).toHaveBeenCalledTimes(2));
		letGo(busy);
		await Promise.resolve();
		expect(closed).not.toContain('busy');
		resolve({ picture: new Blob(['drawn']), full });
		expect(await (await drawing).text()).toBe('drawn');
		await vi.waitFor(() => expect(closed).toContain('busy'));
	});

	it('is opened anew after a page could not be drawn, and closed when nobody is at work with it', async () => {
		const { promise: isDrawn, resolve } = Promise.withResolvers<Drawn>();
		const draw = vi.fn().mockReturnValueOnce(isDrawn).mockRejectedValueOnce(new Error('gone'));
		const close = () => void closed.push('the first');
		pdf.mockResolvedValueOnce({ count: 9, draw, size, close });
		const brev = file(PDF, 'brev');
		const [slow, failing] = [drawn(brev, 1), drawn(brev, 2)];
		await expect(failing).rejects.toThrow('gone');
		expect(closed).not.toContain('the first');
		expect(await drawn(brev, 2)).toBe('pdf brev 2');
		expect(pdf).toHaveBeenCalledTimes(2);
		resolve({ picture: new Blob(['done']), full });
		expect(await slow).toBe('done');
		await Promise.resolve();
		expect(closed.filter((name) => name === 'the first')).toHaveLength(1);
	});

	it('says so where what draws it cannot be fetched', async () => {
		vi.resetModules();
		vi.doMock('./pdf.ts', () => {
			throw new Error('no network');
		});
		const { lookInto } = await import('./index.ts');
		await expect(lookInto(file(PDF, 'brev'))).rejects.toMatchObject({
			why: 'unreachable',
			file: 'brev',
		});
		vi.doMock('./pdf.ts', () => ({ open: pdf }));
		expect(await lookInto(file(PDF, 'brev'))).toEqual({ pages: 2, mayHoldText: true });
	});

	it('that could not be opened is tried again when it is asked for again', async () => {
		const locked = file(PDF, 'hemligt.pdf');
		pdf.mockRejectedValueOnce(new PagesError('locked', locked));
		await expect(pagesIn(locked)).rejects.toMatchObject({ why: 'locked', file: 'hemligt.pdf' });
		expect(await pagesIn(locked)).toBe(2);
	});
});
