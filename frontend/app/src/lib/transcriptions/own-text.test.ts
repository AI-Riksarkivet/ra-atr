/** The text that a PDF holds already comes to its pages after it was opened. What reads the file is a stand-in. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readPdfText, type Transcription } from '@ra-atr/document';
import type { AnyBlob } from '#lib/disk-file.ts';
import type { ImageDocument } from '#lib/types.ts';

const { ownTextIn } = vi.hoisted(() => ({
	ownTextIn: vi.fn<(file: AnyBlob, page: number) => Promise<Transcription | null>>(),
}));
vi.mock('#lib/paged-files/index.ts', async () => ({
	...(await vi.importActual('#lib/paged-files/index.ts')),
	ownTextIn,
	smallOf: () => new Promise(() => {}),
}));

const { PagesError } = await import('#lib/paged-files/index.ts');
const { edits } = await import('#lib/library/edits.svelte.ts');
const { library } = await import('#lib/library/library.svelte.ts');
const { originOf, FROM_FILES } = await import('#lib/library/versions.ts');
const { textName } = await import('#lib/text-names.ts');
const { takeOwnTexts } = await import('./own-text.ts');

const size = { width: 1000, height: 1400 };
const textOf = (words: string): Transcription =>
	readPdfText(
		[
			{ text: words, x: 100, y: 100, along: [1, 0], width: 300, height: 20, ascent: 0.8 },
			{
				text: 'Med vänlig hälsning',
				x: 600,
				y: 900,
				along: [1, 0],
				width: 300,
				height: 20,
				ascent: 0.8,
			},
		],
		size,
	)!;
const said = ({ lines }: ImageDocument): string[] => lines.map(({ text }) => text);
const open = (pages: number, more: { mayHoldText?: true } = { mayHoldText: true }) =>
	library.addFiles([{ file: new File(['%PDF-'], 'brev.pdf'), pages, size, ...more }]);

beforeEach(() => {
	for (const { id } of library.volumes.slice()) library.remove(id);
	ownTextIn.mockReset();
	ownTextIn.mockImplementation(async (_, page) => (page === 2 ? null : textOf(`Sida ${page}`)));
});

describe('the own text of a PDF', () => {
	it('is on its pages, at its places, and a page without one is as any other', async () => {
		const volume = open(3);
		expect(await takeOwnTexts(volume)).toBe(2);
		expect(volume.pages.map((page) => said(page)[0])).toEqual(['Sida 1', undefined, 'Sida 3']);
		const [first] = volume.pages;
		expect(first.lines[0].bbox).toMatchObject({ x: 100, y: 84, w: 300, h: 20 });
		expect(edits.canUndo(first)).toBe(false);
		expect(volume.pages.some(({ mayHoldText }) => mayHoldText)).toBe(false);
	});

	it('says plainly where it is from, and is not taken for a transcription that is right', async () => {
		const volume = open(1);
		await takeOwnTexts(volume);
		const [{ made }] = volume.pages;
		expect(textName({ made, models: [] })).toBe('brev.pdf (the PDF’s own text)');
		expect(originOf({ made, models: [] })).not.toBe(FROM_FILES);
	});

	it('is asked for once, and never of a volume from before that was noted, nor of a picture', async () => {
		const volume = open(2);
		await takeOwnTexts(volume);
		await takeOwnTexts(volume);
		expect(ownTextIn).toHaveBeenCalledTimes(2);
		await takeOwnTexts(open(2, {}));
		expect(ownTextIn).toHaveBeenCalledTimes(2);
	});

	it('stands beside what is on the page by then', async () => {
		const volume = open(1);
		const [page] = volume.pages;
		await edits.load(page, {
			groups: [{ id: 'g', name: 'g', lineIds: [0], collapsed: false, model: 'Lion' }],
			groupCounter: 1,
			lines: [
				{
					id: 0,
					text: 'läst',
					bbox: { x: 0, y: 0, w: 9, h: 9, confidence: 1 },
					confidence: 1,
					complete: true,
				},
			],
			lineCounter: 1,
		});
		await takeOwnTexts(volume);
		expect(said(page)).toEqual(['läst']);
		expect(library.versionsOf(page).map(textName)).toEqual(['brev.pdf (the PDF’s own text)']);
	});

	it('goes on at the next visit where the file cannot be had now', async () => {
		const volume = open(2);
		ownTextIn.mockRejectedValue(new PagesError('gone', new File([], 'brev.pdf')));
		expect(await takeOwnTexts(volume)).toBe(0);
		expect(ownTextIn).toHaveBeenCalledTimes(1);
		expect(volume.pages.every(({ mayHoldText }) => mayHoldText)).toBe(true);
	});

	it('has those of the other files where one of several is gone, and asks for that one no more than once', async () => {
		const pdf = (name: string, pages: number) => ({
			file: new File(['%PDF-'], name),
			pages,
			size,
			mayHoldText: true as const,
		});
		const volume = library.addFiles([pdf('ett.pdf', 1), pdf('flyttad.pdf', 2), pdf('fyra.pdf', 1)]);
		ownTextIn.mockResolvedValueOnce(textOf('Sida ett'));
		ownTextIn.mockRejectedValueOnce(new PagesError('gone', new File([], 'flyttad.pdf')));
		ownTextIn.mockResolvedValueOnce(textOf('Sida fyra'));
		expect(await takeOwnTexts(volume)).toBe(2);
		expect(ownTextIn).toHaveBeenCalledTimes(3);
		expect(volume.pages.map(({ mayHoldText }) => mayHoldText ?? false)).toEqual([
			false,
			true,
			true,
			false,
		]);
	});

	it('is left out on a page that is damaged, and the others have theirs', async () => {
		const volume = open(2);
		ownTextIn.mockRejectedValueOnce(new Error('bad stream'));
		ownTextIn.mockResolvedValueOnce(textOf('Sida två'));
		expect(await takeOwnTexts(volume)).toBe(1);
		expect(volume.pages[0].mayHoldText).toBeUndefined();
	});

	it('ends with its volume', async () => {
		const volume = open(100);
		ownTextIn.mockImplementation(async () => {
			library.remove(volume.id);
			return textOf('Sida');
		});
		expect(await takeOwnTexts(volume)).toBe(0);
		expect(ownTextIn).toHaveBeenCalledTimes(1);
	});
});
