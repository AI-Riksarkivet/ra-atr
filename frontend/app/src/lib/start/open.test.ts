/** Files from wherever a person takes them: what is made of each kind, and what is said of what cannot be opened. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenedFile, Volume } from '#lib/library/library.svelte.ts';
import { hearNotes } from '#lib/log/note.fixtures.ts';
import type { Contents } from '#lib/paged-files/index.ts';
import type { importFiles, importWith } from '#lib/transcriptions/import.ts';
import type { ImageDocument } from '#lib/types.ts';
import type { Dropped, SortedOut } from '#lib/ui/drop-zone/index.ts';

const {
	askForFiles,
	canBeShown,
	goto,
	here,
	imports,
	library,
	lookInto,
	opened,
	openVolume,
	takeOwnTexts,
	told,
	warned,
	whileOpening,
} = vi.hoisted(() => ({
	askForFiles: vi.fn<(accept: string, name: string) => Promise<Dropped | null>>(),
	/** It says so in its name when it cannot be. */
	canBeShown: vi.fn(async ({ name }: File) => !name.startsWith('damaged')),
	goto: vi.fn(async (_: string) => {}),
	/** Whether the person waits where they were. */
	here: { isStill: true },
	imports: { importFiles: vi.fn<typeof importFiles>(), importWith: vi.fn<typeof importWith>() },
	opened: { volumeId: null as string | null, volume: undefined as unknown },
	library: {
		volume: () => undefined,
		growing: new Set<string>(),
		isOnePage: ({ pages }: Pick<Volume, 'pages'>) => pages.length === 1,
		addFiles: vi.fn((files: readonly OpenedFile[], title?: string) => ({
			id: 'files-new',
			title,
			pages: files
				.flatMap(({ pages }) => Array.from({ length: pages }))
				.map((_, i) => ({
					id: `files-new/${i + 1}`,
					volumeId: 'files-new',
					pageNumber: i + 1,
				})),
		})),
		page: vi.fn((_: string): unknown => undefined),
		addExamples: vi.fn(),
		keep: vi.fn(),
		bringBack: vi.fn<(volume: Volume, files: readonly OpenedFile[]) => number>(),
	},
	openVolume: vi.fn(),
	/** As many pages as the number in its name, else one. */
	lookInto: vi.fn(async ({ name }: File): Promise<Contents> => ({
		pages: Number(/(\d+)\.pdf$/.exec(name)?.[1] ?? 1),
	})),
	/** On so many pages it finds one. */
	takeOwnTexts: vi.fn<(volume: Volume) => Promise<number>>(),
	/** What was said that is no warning, with what its button does. */
	told: [] as [text: string, press: () => void][],
	warned: [] as string[],
	whileOpening: vi.fn(
		(_: string, work: (say: (how: string) => void) => Promise<unknown>): Promise<unknown> =>
			work(() => {}),
	),
}));
vi.mock('$app/navigation', () => ({ goto }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('@ui-kit/core/toast', () => {
	const tell = (text: string, { action }: { action: { onClick: () => void } }) =>
		told.push([text, action.onClick]);
	const warning = (text: string, { description = '' } = {}) =>
		warned.push([text, description].filter(Boolean).join('. '));
	const success = (text: string) => told.push([text, () => {}]);
	return { toast: Object.assign(tell, { warning, success }) };
});
vi.mock('./still-here.ts', () => ({ staysHere: () => () => here.isStill }));
vi.mock('#lib/computer.ts', () => ({ askForFiles }));
vi.mock('#lib/library/library.svelte.ts', () => ({
	library,
	titleOf: ({ title, id }: Volume) => title || id,
}));
vi.mock('#lib/opened.ts', () => ({ opened }));
vi.mock('#lib/paged-files/index.ts', async () => ({
	...(await vi.importActual('#lib/paged-files/index.ts')),
	canBeShown,
	lookInto,
}));
vi.mock('#lib/shell/volume-files.svelte.ts', () => ({ openVolume }));
vi.mock('#lib/shell/while-opening.ts', () => ({ whileOpening }));
vi.mock('#lib/transcriptions/import.ts', () => ({
	...imports,
	ImportError: class extends Error {},
}));
vi.mock('#lib/transcriptions/own-text.ts', () => ({ takeOwnTexts }));
vi.mock('#lib/transcriptions/take.ts', () => ({
	TEXT_FILES: '.xml,.txt',
	textsIn: async ({ files }: SortedOut) => ({ texts: files.map(({ name }) => name), damaged: [] }),
}));
vi.mock('#lib/ui/drop-zone/index.ts', () => import('#lib/ui/drop-zone/files.ts'));

const { chooseMissing, goToExamples, openFiles, whyFailed } = await import('./open.ts');
const { VolumeFileError } = await import('#lib/library/volume-file.ts');
const { PagesError } = await import('#lib/paged-files/index.ts');
const { zip } = await import('#lib/library/zip.ts');
const { ImportError } = await import('#lib/transcriptions/import.ts');

const given = (...names: string[]): SortedOut => ({
	files: names.map((name) => new File([], name)),
	refused: [],
});
const saved = (id: string) => ({ id, pages: [{ id: `${id}/1` }, { id: `${id}/2` }] });
const went = () => goto.mock.calls.map(([path]) => path);
/** What each new volume is made of, and what it is called. */
const made = () =>
	library.addFiles.mock.calls.map(([files, title]) => [files.map(({ file }) => file.name), title]);

beforeEach(() => {
	vi.resetAllMocks();
	warned.length = 0;
	told.length = 0;
	here.isStill = true;
	opened.volumeId = null;
	opened.volume = undefined;
	takeOwnTexts.mockResolvedValue(0);
	openVolume.mockImplementation(async ({ name }: File) => saved(name.split('.')[0]));
});

describe('opening', () => {
	it('makes one volume of the pictures, and leads to the only one of them', async () => {
		await openFiles({ ...given('1.jpg', '2.jpg'), folder: 'Brev' });
		await openFiles(given('1.jpg'));
		expect(made()).toEqual([
			[['1.jpg', '2.jpg'], 'Brev'],
			[['1.jpg'], undefined],
		]);
		expect(went()).toEqual([
			'/viewer?volume=files-new',
			expect.stringMatching(/^\/viewer\?volume=files-new&page=1$/),
		]);
	});

	it('leads to a volume that was saved, and makes no pictures of it', async () => {
		await openFiles(given('Brev.RA-ATR'));
		expect(library.addFiles).not.toHaveBeenCalled();
		expect(went()).toEqual(['/viewer?volume=Brev']);
	});

	it('says on how many pages the own text of a PDF is, once it is there', async () => {
		takeOwnTexts.mockResolvedValueOnce(2);
		await openFiles(given('brev 3.pdf'));
		await vi.waitFor(() =>
			expect(told.map(([text]) => text)).toEqual(['The PDF’s own text is on 2 of 3 pages']),
		);
	});

	it('makes a volume of each file that has several pages', async () => {
		await openFiles(given('brev 3.pdf'));
		expect(library.addFiles.mock.calls[0][0]).toMatchObject([{ pages: 3 }]);
		expect(went()).toEqual(['/viewer?volume=files-new']);
		library.addFiles.mockClear();
		await openFiles(given('1.jpg', 'brev 3.pdf', 'dom 1.pdf', 'bok 40.pdf'));
		expect(made()).toEqual([
			[['1.jpg', 'dom 1.pdf'], undefined],
			[['brev 3.pdf'], undefined],
			[['bok 40.pdf'], undefined],
		]);
	});

	it('makes one volume of a folder, whatever is in it', async () => {
		await openFiles({ ...given('1.jpg', 'brev 3.pdf', 'bok 40.pdf'), folder: 'Arkiv' });
		expect(made()).toEqual([[['1.jpg', 'brev 3.pdf', 'bok 40.pdf'], 'Arkiv']]);
	});

	it('makes an empty volume of an empty folder that scans can come into', async () => {
		await openFiles({ ...given(), folder: 'Skanner', place: '/hem/Skanner' });
		expect(made()).toEqual([[[], 'Skanner']]);
		expect(library.growing).toContain('files-new');
		expect(went()).toEqual(['/viewer?volume=files-new']);
	});

	it('leads to where all volumes are when there are several', async () => {
		await openFiles(given('1.jpg', 'a.ra-atr', '2.jpg'));
		expect(made()).toEqual([[['1.jpg', '2.jpg'], undefined]]);
		expect(openVolume).toHaveBeenCalledTimes(1);
		await openFiles(given('brev 3.pdf', 'bok 40.pdf'));
		expect(went()).toEqual(['/volumes', '/volumes']);
	});

	it('goes nowhere when the person has kept the one that is here', async () => {
		openVolume.mockResolvedValue(null);
		await openFiles(given('a.ra-atr'));
		expect(goto).not.toHaveBeenCalled();
		// But to the pictures that were opened with it.
		await openFiles(given('a.ra-atr', '1.jpg', '2.jpg'));
		expect(went()).toEqual(['/viewer?volume=files-new']);
	});

	it('fails where nothing could be opened, and else only says what could not be', async () => {
		const error = new VolumeFileError('newer', 'a.ra-atr');
		openVolume.mockRejectedValueOnce(error);
		await expect(openFiles(given('a.ra-atr'))).rejects.toBe(error);
		expect(warned).toEqual([]);
		openVolume.mockRejectedValueOnce(error);
		await openFiles(given('a.ra-atr', 'b.ra-atr'));
		expect(warned).toEqual([expect.stringMatching(/^a\.ra-atr was saved in a newer version/)]);
		expect(went()).toEqual(['/viewer?volume=b']);
	});

	it('says which files it is at, and of several, how many it has looked at', async () => {
		const said: string[] = [];
		whileOpening.mockImplementation((name, work) => {
			said.push(name);
			return work((how) => said.push(how));
		});
		await openFiles(given('brev 3.pdf'));
		await openFiles(given('1.jpg', '2.jpg', 'a.ra-atr'));
		expect(said).toEqual(['brev 3.pdf', '2 files', '1 of 2', '2 of 2']);
	});

	it('leaves out a file whose pages cannot be had, and says why', async () => {
		const locked = new PagesError('locked', new File([], 'hemligt.pdf'));
		lookInto.mockRejectedValueOnce(locked);
		await expect(openFiles(given('hemligt.pdf'))).rejects.toBe(locked);
		lookInto.mockRejectedValueOnce(locked);
		await openFiles({ ...given('hemligt.pdf', '1.jpg'), folder: 'Arkiv' });
		expect(warned).toEqual([expect.stringMatching(/^hemligt\.pdf is locked with a password/)]);
		expect(made()).toEqual([[['1.jpg'], 'Arkiv']]);
	});
});

describe('a ZIP', () => {
	const zipOf = async (name: string, ...paths: string[]) =>
		new File([await zip(paths.map((name) => ({ name, data: new Blob(['a']) })))], name);

	it('opens as the folder that it holds, with its transcriptions', async () => {
		const file = await zipOf('export.zip', '7/Brev/1.jpg', '7/Brev/2.jpg', '7/Brev/page/1.xml');
		await openFiles({ files: [file], refused: [] });
		expect(made()).toEqual([[['1.jpg', '2.jpg'], 'Brev']]);
		const [found, [{ files, paths }]] = imports.importWith.mock.calls[0];
		expect(found.texts).toEqual(['1.xml']);
		expect(files?.map(({ file }) => paths?.get(file))).toEqual([
			'export.zip/7/Brev/1.jpg',
			'export.zip/7/Brev/2.jpg',
		]);
	});

	it('is a volume of its own beside other files', async () => {
		const zips = [await zipOf('A.zip', '1.jpg'), await zipOf('B.zip', '1.jpg', 'notes.docx')];
		await openFiles({ files: [...given('1.jpg').files, ...zips], refused: [] });
		expect(made()).toEqual([
			[['1.jpg'], undefined],
			[['1.jpg'], 'A'],
			[['1.jpg'], 'B'],
		]);
		expect(warned).toEqual([expect.stringMatching(/^notes\.docx was left out/)]);
	});

	it('of transcriptions alone brings them to the pages that are here', async () => {
		imports.importFiles.mockResolvedValue({ volume: saved('R1') as Volume });
		await openFiles({ files: [await zipOf('text.zip', '1.xml', '2.xml')], refused: [] });
		expect(imports.importFiles.mock.calls[0][0].files.map(({ name }) => name)).toEqual([
			'1.xml',
			'2.xml',
		]);
	});

	it('says why it cannot be opened, and keeps nobody from what came with it', async () => {
		const bad = new File(['none'], 'bad.zip');
		await expect(openFiles({ files: [bad], refused: [] })).rejects.toMatchObject({
			why: 'broken',
			file: 'bad.zip',
		});
		await openFiles({ files: [bad, ...given('1.jpg').files], refused: [] });
		expect(warned).toEqual([expect.stringMatching(/^bad\.zip could not be opened/)]);
		expect(made()).toEqual([[['1.jpg'], undefined]]);
		const empty = await zipOf('empty.zip', 'notes.docx');
		await expect(openFiles({ files: [empty], refused: [] })).rejects.toMatchObject({
			why: 'nothing',
		});
	});
});

describe('pictures that cannot be shown', () => {
	it('are refused where there is nothing else', async () => {
		await expect(openFiles(given('damaged.jpg'))).rejects.toMatchObject({
			why: 'noPicture',
			file: 'damaged.jpg',
		});
		const folder = { ...given('damaged 1.jpg', 'damaged 2.jpg'), folder: 'Arkiv' };
		await expect(openFiles(folder)).rejects.toMatchObject({ file: 'damaged 1.jpg' });
		expect([library.addFiles, goto].map(({ mock }) => mock.calls.length)).toEqual([0, 0]);
		// What was opened with them is there all the same.
		await openFiles(given('damaged.jpg', 'a.ra-atr'));
		expect(warned).toEqual([expect.stringMatching(/^damaged\.jpg could not be opened/)]);
		expect(went()).toEqual(['/viewer?volume=a']);
	});

	it('are told of where they are only links in a folder', async () => {
		await openFiles({ ...given('a.ra-atr'), links: ['page 1.jpg'] });
		await openFiles({ ...given('a.ra-atr'), links: ['page 1.jpg', 'page 2.jpg'] });
		expect(warned).toEqual([
			expect.stringMatching(/^page 1\.jpg was left out: it is a link/),
			expect.stringMatching(/^2 links .* page 1\.jpg among them/),
		]);
	});

	it('keep their place among others, which say it themselves where their size was read', async () => {
		const names = ['damaged 1.jpg', '2.jpg', '3.jpg'];
		await openFiles({ ...given(...names), folder: 'Arkiv' });
		expect(made()).toEqual([[names, 'Arkiv']]);
		expect(canBeShown.mock.calls.map(([{ name }]) => name)).toEqual(names.slice(0, 2));
		canBeShown.mockClear();
		lookInto.mockResolvedValue({ pages: 1, size: { width: 3000, height: 2000 } });
		await openFiles(given(...names));
		expect(canBeShown).not.toHaveBeenCalled();
		await openFiles(given('1.jpg'));
		expect(canBeShown).toHaveBeenCalledTimes(1);
	});
});

describe('a folder of many files', () => {
	const many = given(...Array.from({ length: 20 }, (_, i) => `${i + 1}.jpg`));

	it('has its pages in their order, whichever file is looked at first', async () => {
		lookInto.mockImplementation(async ({ name }) => {
			// The later ones are done before the earlier ones.
			await new Promise((resolve) => setTimeout(resolve, 20 - parseInt(name)));
			return { pages: 1 };
		});
		await openFiles({ ...many, folder: 'Arkiv' });
		expect(made()).toEqual([[many.files.map(({ name }) => name), 'Arkiv']]);
	});

	it('says in one word that several could not be opened, and opens the others', async () => {
		let gone = 3;
		lookInto.mockImplementation(async (file) => {
			if (parseInt(file.name) > gone) return { pages: 1 };
			throw new PagesError('gone', file);
		});
		await openFiles({ ...many, folder: 'Arkiv' });
		expect(warned).toEqual([1, 2, 3].map((n) => expect.stringContaining(`${n}.jpg`)));
		warned.length = 0;
		library.addFiles.mockClear();
		gone = 5;
		await openFiles({ ...many, folder: 'Arkiv' });
		expect(warned).toEqual([
			expect.stringMatching(/^5 files could not be opened: 1\.jpg, 2\.jpg, .* and 5\.jpg\./),
		]);
		expect(library.addFiles.mock.calls[0][0]).toHaveLength(15);
	});
});

describe('a transcription', () => {
	it('goes with the pictures that are opened with it, by where they lie', async () => {
		const files = given('1.jpg', 'brev 3.pdf', '1.xml', 'a.ra-atr', '2.txt');
		const paths = new Map(files.files.map((file) => [file, `Bok/${file.name}`]));
		await openFiles({ ...files, folder: 'Bok', paths });
		expect(made()).toEqual([[['1.jpg', 'brev 3.pdf'], 'Bok']]);
		expect(imports.importWith).toHaveBeenCalledExactlyOnceWith(
			{ texts: ['1.xml', '2.txt'], damaged: [] },
			[
				{ volume: saved('a') },
				{ volume: expect.anything(), files: library.addFiles.mock.calls[0][0], paths },
			],
		);
		expect(imports.importFiles).not.toHaveBeenCalled();
		expect(warned).toEqual([]);
	});

	it('is none where only pictures are opened, or where none of them could be', async () => {
		await openFiles(given('1.jpg'));
		openVolume.mockRejectedValueOnce(new VolumeFileError('newer', 'a.ra-atr'));
		await expect(openFiles(given('a.ra-atr', '1.xml'))).rejects.toThrow();
		expect(imports.importWith).not.toHaveBeenCalled();
	});

	it('goes to a page that is here where it comes alone, and leads to that', async () => {
		const volume = saved('R1') as unknown as Volume;
		const page = { pageNumber: 2 } as ImageDocument;
		library.page.mockImplementation((id) => ({ id, volumeId: 'R1', pageNumber: 2 }));
		imports.importFiles.mockResolvedValue({ volume, page });
		await openFiles(given('2.xml'));
		const [[{ files }]] = imports.importFiles.mock.calls;
		expect(files.map(({ name }) => name)).toEqual(['2.xml']);
		expect(went()).toEqual(['/viewer?volume=R1&page=2']);
		// The volume is open already.
		opened.volumeId = 'R1';
		await openFiles(given('2.xml'));
		expect(went()).toHaveLength(1);
		expect(library.addFiles).not.toHaveBeenCalled();
	});

	it('says why nothing came of it', () => {
		expect(whyFailed(new ImportError('No page is called so.'))).toBe('No page is called so.');
	});
});

describe('a list of what the pictures are', () => {
	const list = (name: string, text: string) => new File([text], name);

	it('goes with the pictures that it is opened with, and says of how many it tells', async () => {
		const files = [
			...given('1.jpg', '2.jpg', 'brev 3.pdf').files,
			list('lista.csv', 'fil;titel\n2.jpg;Kvitto\nbrev 3;Brev'),
		];
		await openFiles({ files, folder: 'Bok', refused: [] });
		const [[opened]] = library.addFiles.mock.calls;
		expect(opened.map(({ about }) => about?.title)).toEqual([undefined, 'Kvitto', 'Brev']);
		expect(told.map(([text]) => text)).toEqual(['Described in lista.csv: 4 of 5 pages']);
		expect(warned).toEqual([]);
	});

	it('is told of together with those that are none', async () => {
		const files = [
			...given('1.jpg').files,
			list('lista.csv', 'fil,titel\n1,Brev'),
			list('priser.csv', 'Mjöl,12'),
		];
		await openFiles({ files, refused: [] });
		expect(warned).toEqual([
			expect.stringMatching(/^Described in lista\.csv: 1 page\. priser\.csv was left out/),
		]);
	});

	it('is named where it is of none of them', async () => {
		const files = [...given('1.jpg').files, list('priser.csv', 'Mjöl,12'), list('a.json', '{}')];
		await openFiles({ files, refused: [] });
		expect(warned).toEqual([expect.stringMatching(/^2 files were left out, priser\.csv among/)]);
		expect(told).toEqual([]);
	});

	it('is of no use by itself, nor with transcriptions of pages that are here', async () => {
		const alone = list('lista.csv', 'fil;titel\n2.jpg;Kvitto');
		await expect(openFiles({ files: [alone], refused: [] })).rejects.toThrow(
			/^lista\.csv holds no pages/,
		);
		expect(library.addFiles).not.toHaveBeenCalled();
		imports.importFiles.mockResolvedValue({
			volume: {
				id: 'R1',
				pages: [{ id: 'R1/1', volumeId: 'R1', pageNumber: 1, name: '7.jpg' }],
			} as unknown as Volume,
		});
		await openFiles({ files: [alone, ...given('2.xml').files], refused: [] });
		expect(imports.importFiles.mock.calls[0][0].files.map(({ name }) => name)).toEqual(['2.xml']);
		expect(warned).toEqual([expect.stringMatching(/^lista\.csv was left out/)]);
	});

	it('goes to the volume that is open, and back', async () => {
		const page = (pageNumber: number, name: string, title?: string) => ({
			pageNumber,
			name,
			...(title && { about: { title } }),
		});
		const pages = [
			page(1, '1.jpg', 'Brev'),
			page(2, '2.jpg'),
			page(3, 'bok-1.jpg'),
			page(4, 'bok-2.jpg'),
		];
		opened.volume = { id: 'files-1', kind: 'files', pages, documents: [{ first: 3, pages: 2 }] };
		const titles = () => pages.map(({ about }) => about?.title);
		const files = [list('ny.csv', 'fil;titel\n1;Kvitto\nbok.pdf;Dagbok')];
		await openFiles({ files, refused: [] });
		expect(titles()).toEqual(['Kvitto', undefined, 'Dagbok', 'Dagbok']);
		expect(library.keep).toHaveBeenCalledTimes(3);
		const [[text, undo]] = told;
		expect(text).toBe('Described in ny.csv: 3 of 4 pages');
		undo();
		expect(titles()).toEqual(['Brev', undefined, undefined, undefined]);
		const strange = [list('priser.csv', 'Mjöl,12')];
		await expect(openFiles({ files: strange, refused: [] })).rejects.toThrow(
			/^priser\.csv was left/,
		);
		expect(library.addFiles).not.toHaveBeenCalled();
	});
});

describe('a person who has gone on with something else meanwhile', () => {
	beforeEach(() => {
		here.isStill = false;
	});

	it('stays there, and is told of what is open, with the way to it', async () => {
		await openFiles({ ...given('1.jpg', '2.jpg'), folder: 'Brev' });
		expect([went(), told.map(([text]) => text)]).toEqual([[], ['Brev is open']]);
		told[0][1]();
		expect(went()).toEqual(['/viewer?volume=files-new']);
	});

	it('is told of several at once', async () => {
		await openFiles(given('a.ra-atr', 'b.ra-atr'));
		expect([went(), told.map(([text]) => text)]).toEqual([[], ['a and b are open']]);
		told[0][1]();
		expect(went()).toEqual(['/volumes']);
	});

	it('is so also with transcriptions and with the examples', async () => {
		// What became of these is told by whoever imports them.
		imports.importFiles.mockResolvedValue({ volume: saved('R1') as unknown as Volume });
		await openFiles(given('2.xml'));
		library.addExamples.mockResolvedValue(saved('Examples'));
		await goToExamples();
		expect([went(), told.map(([text]) => text)]).toEqual([[], ['Examples is open']]);
	});
});

describe('files that are missing in a volume', () => {
	const volume = saved('Brev') as unknown as Volume;

	it('are looked into and brought back once they are chosen again', async () => {
		askForFiles.mockResolvedValue({ files: given('1.jpg', 'brev 3.pdf').files });
		library.bringBack.mockReturnValue(1);
		await chooseMissing(volume);
		const [[to, files]] = library.bringBack.mock.calls;
		expect(to).toBe(volume);
		expect(files.map(({ file, pages }) => [file.name, pages])).toEqual([
			['1.jpg', 1],
			['brev 3.pdf', 3],
		]);
		expect(warned).toEqual([]);
	});

	it('are none of those that were chosen, which is said', async () => {
		askForFiles.mockResolvedValue({ files: given('other.jpg').files });
		library.bringBack.mockReturnValue(0);
		await chooseMissing(volume);
		expect(warned).toEqual(['None of these files is missing here']);
	});

	it('stay missing where nothing is chosen', async () => {
		askForFiles.mockResolvedValue(null);
		await chooseMissing(volume);
		expect([library.bringBack.mock.calls, warned]).toEqual([[], []]);
	});
});

describe('what is noted of it', () => {
	it('is how many files and pages there were, and not what they are called', async () => {
		const notes = hearNotes();
		openVolume.mockResolvedValue(saved('Brev'));
		await openFiles(given('Kalle.jpg', 'dom 3.pdf', 'Brev.ra-atr'));
		expect(notes).toMatchObject([
			{
				level: 'info',
				name: 'files.open',
				facts: { outcome: 'opened', files: 3, pages: 6 },
				took: expect.any(Number),
			},
		]);
		expect(JSON.stringify(notes)).not.toMatch(/Kalle|dom|Brev/);
	});

	it('is why one could not be opened', async () => {
		const notes = hearNotes();
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		lookInto.mockRejectedValueOnce(new PagesError('locked', new File([], 'Kalle.pdf')));
		openVolume.mockRejectedValueOnce(new VolumeFileError('newer', 'Kalle.ra-atr'));
		lookInto.mockRejectedValueOnce(new Error('no room'));
		await expect(openFiles(given('Kalle.pdf', 'Kalle.ra-atr', 'Kalle.tif'))).rejects.toThrow();
		expect(notes).toMatchObject([
			{ level: 'warning', facts: { outcome: 'newer' }, fault: { message: 'newer' } },
			{ level: 'warning', facts: { outcome: 'locked' }, fault: { message: 'locked' } },
			{ level: 'warning', facts: { outcome: 'failed' }, fault: { message: 'no room' } },
		]);
		expect(JSON.stringify(notes)).not.toContain('Kalle');
	});
});

it('says what is wrong with a file, by its name', () => {
	expect(whyFailed(new VolumeFileError('other', 'a.ra-atr'))).toMatch(/^a\.ra-atr is not a volume/);
	const broken = new PagesError('broken', new File([], 'a.pdf'));
	expect(whyFailed(broken)).toMatch(/^a\.pdf could not be opened: it is damaged/);
	const gone = [
		new PagesError('gone', new File([], 'a.pdf')),
		new VolumeFileError('gone', 'a.pdf'),
	];
	for (const why of gone)
		expect(whyFailed(why)).toMatch(/^a\.pdf could not be read\. It was moved/);
	expect(whyFailed(new Error('odd'))).toContain('odd');
});
