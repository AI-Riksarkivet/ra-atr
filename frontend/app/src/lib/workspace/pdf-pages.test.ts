import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '#lib/i18n.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';

const { library, wordPlaces } = vi.hoisted(() => ({
	library: { page: vi.fn((id: string): unknown => ({ id })), picture: vi.fn() },
	wordPlaces: { place: vi.fn() },
}));
vi.mock('#lib/library/library.svelte.ts', () => ({ library }));
vi.mock('#lib/word-places/word-places.svelte.ts', () => ({ wordPlaces }));
vi.mock('#lib/library/pictures.ts', () => ({
	smaller: async (picture: Blob) => ({ picture, size: { width: 30, height: 40 } }),
}));

const { pdfPicture, pdfWords, withoutPicture } = await import('./pdf-pages.ts');

beforeEach(() => void library.picture.mockReset());
afterEach(() => setLocale('en'));

it('a picture that did not come is asked for once more, and no more than that', async () => {
	library.picture.mockResolvedValueOnce(null).mockResolvedValueOnce(new Blob(['jpeg']));
	expect(await pdfPicture('R1/1')).toMatchObject({ width: 30, height: 40 });
	library.picture.mockReset().mockResolvedValue(null);
	expect(await pdfPicture('R1/1')).toBeNull();
	expect(library.picture).toHaveBeenCalledTimes(2);
});

it('a page has its words on the ink, and otherwise what it had when the file was begun', async () => {
	const lines = ['Kära Syster', 'och Broder', 'och alla'].map((text, id) => ({ id, text }));
	const page = { id: 'R1/2', lines } as unknown as ImageDocument;
	const open = structuredClone(page);
	const words = [{ text: 'Kära', bbox: { x: 1, y: 2, w: 3, h: 4 } }];
	library.page.mockReturnValueOnce(open);
	wordPlaces.place.mockImplementationOnce(async ({ lines }: ImageDocument) => {
		for (const line of lines) Object.assign(line, { words, placed: true });
		// Meanwhile a person corrects one and removes another, and a new one is read.
		lines[1].text = 'och Bror';
		lines[2] = { ...lines[0], id: 3 };
	});
	expect((await pdfWords(page)).lines).toEqual([
		{ id: 0, text: 'Kära Syster', words, placed: true },
		{ id: 1, text: 'och Broder' },
		{ id: 2, text: 'och alla' },
	]);
	expect(wordPlaces.place).toHaveBeenCalledWith(open);
});

it('a page that was closed meanwhile is written as it was', async () => {
	library.page.mockReturnValueOnce(undefined);
	const page = { id: 'R1/3', lines: [] } as unknown as ImageDocument;
	expect(await pdfWords(page)).toBe(page);
});

it('the pages without a picture are named, and of many the first ones', () => {
	const pages = (count: number) => Array.from({ length: count }, (_, i) => ({ pageNumber: i + 1 }));
	expect(withoutPicture(pages(1))).toMatch(/ page 1 has no picture /);
	expect(withoutPicture(pages(5))).toMatch(/ 5 pages .*: 1, 2, 3, 4, and 5\./);
	expect(withoutPicture(pages(1205))).toMatch(/ 1,205 pages .*: 1, 2, 3, 4, 5, and 1,200 more\./);
	setLocale('sv');
	expect(withoutPicture(pages(7))).toMatch(/ 7 sidor .*: 1, 2, 3, 4, 5 och 2 till\./);
});
