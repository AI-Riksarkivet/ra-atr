import { beforeEach, expect, it, vi } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';

const { library, wordPlaces } = vi.hoisted(() => ({
	library: { page: vi.fn((id: string): unknown => ({ id })), picture: vi.fn() },
	wordPlaces: { place: vi.fn() },
}));
vi.mock('#lib/library/library.svelte.ts', () => ({ library }));
vi.mock('#lib/word-places/word-places.svelte.ts', () => ({ wordPlaces }));
vi.mock('#lib/library/pictures.ts', () => ({
	cutPlaces: async (picture: Blob, _size: unknown, places: unknown[]) => places.map(() => picture),
	smaller: async (picture: Blob) => ({ picture, size: { width: 30, height: 40 } }),
}));

const { linePictures, pdfPicture, placedWords } = await import('./pdf-pages.ts');

beforeEach(() => void library.picture.mockReset());

it('a picture that did not come is asked for once more, and no more than that', async () => {
	library.picture.mockResolvedValueOnce(null).mockResolvedValueOnce(new Blob(['jpeg']));
	expect(await pdfPicture('R1/1')).toMatchObject({ width: 30, height: 40 });
	library.picture.mockReset().mockResolvedValue(null);
	expect(await pdfPicture('R1/1')).toBeNull();
	expect(library.picture).toHaveBeenCalledTimes(2);
});

it('the picture that lines are cut out of is asked for once more, too', async () => {
	const page = { id: 'R1/1' } as ImageDocument;
	const place = { x: 0, y: 0, w: 9, h: 9 };
	library.picture.mockResolvedValueOnce(null).mockResolvedValueOnce(new Blob(['jpeg']));
	expect(await linePictures(page, [place, place])).toHaveLength(2);
	library.picture.mockReset().mockResolvedValue(null);
	expect(await linePictures(page, [place])).toBeNull();
	library.page.mockReturnValueOnce(undefined);
	expect(await linePictures(page, [place])).toBeNull();
});

it('a page has its words on the ink, and otherwise what it had when the file was begun', async () => {
	const lines = ['Kära Syster', 'och Broder', 'och alla'].map((text, id) => ({ id, text }));
	const page = { id: 'R1/2', lines } as unknown as ImageDocument;
	// The first has been corrected, and its words are not found again yet when the file is begun.
	Object.assign(page.lines[0]!, { stale: true });
	const open = structuredClone(page);
	const words = [{ text: 'Kära', bbox: { x: 1, y: 2, w: 3, h: 4 } }];
	library.page.mockReturnValueOnce(open);
	wordPlaces.place.mockImplementationOnce(async ({ lines }: ImageDocument) => {
		for (const line of lines) Object.assign(line, { words, placed: true, stale: false });
		// Meanwhile a person corrects one and removes another, and a new one is read.
		lines[1].text = 'och Bror';
		lines[2] = { ...lines[0], id: 3 };
	});
	expect((await placedWords(page)).lines).toEqual([
		{ id: 0, text: 'Kära Syster', words, placed: true, stale: false },
		{ id: 1, text: 'och Broder' },
		{ id: 2, text: 'och alla' },
	]);
	expect(wordPlaces.place).toHaveBeenCalledWith(open);
});

it('a page that was closed meanwhile is written as it was', async () => {
	library.page.mockReturnValueOnce(undefined);
	const page = { id: 'R1/3', lines: [] } as unknown as ImageDocument;
	expect(await placedWords(page)).toBe(page);
});
