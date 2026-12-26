/** Which files hold pages, and which of them are held open. What draws them is a stand-in. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

const { PagesError, pagesIn, pictureOf, sizeIn, smallOf } = await import('./index.ts');

const PDF = '%PDF-1.7 and so on';
const file = (start: string, name: string, type = '') => new File([start], name, { type });
const drawn = async (from: Blob, page = 1) => (await pictureOf(from, page)).text();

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
		const { pagesIn } = await import('./index.ts');
		await expect(pagesIn(file(PDF, 'brev'))).rejects.toMatchObject({
			why: 'unreachable',
			file: 'brev',
		});
		vi.doMock('./pdf.ts', () => ({ open: pdf }));
		expect(await pagesIn(file(PDF, 'brev'))).toBe(2);
	});

	it('that could not be opened is tried again when it is asked for again', async () => {
		const locked = file(PDF, 'hemligt.pdf');
		pdf.mockRejectedValueOnce(new PagesError('locked', locked));
		await expect(pagesIn(locked)).rejects.toMatchObject({ why: 'locked', file: 'hemligt.pdf' });
		expect(await pagesIn(locked)).toBe(2);
	});
});
