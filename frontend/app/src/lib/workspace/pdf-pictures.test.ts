import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '#lib/i18n.svelte.ts';

const { library } = vi.hoisted(() => ({
	library: { page: vi.fn((id: string) => ({ id })), picture: vi.fn() },
}));
vi.mock('#lib/library/library.svelte.ts', () => ({ library }));
vi.mock('#lib/library/pictures.ts', () => ({
	smaller: async (picture: Blob) => ({ picture, size: { width: 30, height: 40 } }),
}));

const { pdfPicture, withoutPicture } = await import('./pdf-pictures.ts');

beforeEach(() => void library.picture.mockReset());
afterEach(() => setLocale('en'));

it('a picture that did not come is asked for once more, and no more than that', async () => {
	library.picture.mockResolvedValueOnce(null).mockResolvedValueOnce(new Blob(['jpeg']));
	expect(await pdfPicture('R1/1')).toMatchObject({ width: 30, height: 40 });
	library.picture.mockReset().mockResolvedValue(null);
	expect(await pdfPicture('R1/1')).toBeNull();
	expect(library.picture).toHaveBeenCalledTimes(2);
});

it('the pages without a picture are named, and of many the first ones', () => {
	const pages = (count: number) => Array.from({ length: count }, (_, i) => ({ pageNumber: i + 1 }));
	expect(withoutPicture(pages(1))).toMatch(/ page 1 has no picture /);
	expect(withoutPicture(pages(5))).toMatch(/ 5 pages .*: 1, 2, 3, 4, and 5\./);
	expect(withoutPicture(pages(1205))).toMatch(/ 1,205 pages .*: 1, 2, 3, 4, 5, and 1,200 more\./);
	setLocale('sv');
	expect(withoutPicture(pages(7))).toMatch(/ 7 sidor .*: 1, 2, 3, 4, 5 och 2 till\./);
});
