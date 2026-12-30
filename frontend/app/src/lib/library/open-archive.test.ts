import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ArchiveError, LibraryError, type ArchiveProblem } from '@ra-atr/reading';
import type { Volume } from './library.svelte.ts';
import { hearNotes } from '#lib/log/note.fixtures.ts';

const { findVolume, findLibraryVolume, library, serverCopy } = vi.hoisted(() => ({
	findVolume: vi.fn(),
	findLibraryVolume: vi.fn(),
	library: {
		volume: vi.fn(),
		addArchive: vi.fn((found: object) => ({ ...found, opened: true })),
		addLibrary: vi.fn((found: object) => ({ ...found, opened: true })),
	},
	serverCopy: { on: false, fill: vi.fn() },
}));
vi.mock('@ra-atr/reading', async (original) => ({
	...(await original<object>()),
	findVolume,
	findLibraryVolume,
}));
vi.mock('./library.svelte.ts', () => ({ library }));
vi.mock('./server-copy.svelte.ts', () => ({ serverCopy }));

const { findMore, findToOpen, mayGrow, mayOpenLater, openArchive, whyNotOpened } =
	await import('./open-archive.ts');

const found = { id: 'R0001203', title: 'Brev', pages: [{ number: 1 }, { number: 2 }] };
beforeEach(() => {
	vi.clearAllMocks();
	library.volume.mockReset();
	findVolume.mockReset().mockResolvedValue({ volume: found, page: 2 });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('finding a volume before it is opened', () => {
	it('opens only the pages that are asked for', async () => {
		const volume = await findToOpen('R0001203');
		expect(library.addArchive).not.toHaveBeenCalled();
		expect(volume).toMatchObject({ title: 'Brev', page: 2, mayBePart: true });
		expect(volume.pages.map(({ thumb }) => thumb)).toEqual([
			expect.stringMatching(/R0001203_00001\/full\/,\d+\//),
			expect.stringMatching(/R0001203_00002\/full\/,\d+\//),
		]);
		volume.open(new Set([2]));
		expect(library.addArchive.mock.lastCall![0]).toEqual({ ...found, pages: [{ number: 2 }] });
	});

	it('says which pages are open already', async () => {
		library.volume.mockReturnValueOnce({ pages: [{ pageNumber: 2 }] });
		expect((await findToOpen('R0001203')).here).toEqual(new Set([2]));
	});

	it('takes the whole volume where a server keeps a copy of it', async () => {
		serverCopy.on = true;
		expect((await findToOpen('R0001203')).mayBePart).toBe(false);
		serverCopy.on = false;
	});
});

describe('adding pages to a volume that is open', () => {
	const pages = [{ pageNumber: 2 }];
	const address = 'https://library.example/iiif/1/manifest';
	const archives = { id: 'R0001203', kind: 'archive', pages } as unknown as Volume;
	const librarys = {
		id: 'iiif-1',
		kind: 'library',
		pages,
		origin: { address },
	} as unknown as Volume;

	it('finds it where it is from, with the pages that are open', async () => {
		library.volume.mockReturnValue(archives);
		findLibraryVolume.mockResolvedValue({ ...found, address });
		expect((await findMore(archives)).here).toEqual(new Set([2]));
		expect(findVolume).toHaveBeenCalledExactlyOnceWith('R0001203');
		expect((await findMore(librarys)).host).toBe('library.example');
		expect(findLibraryVolume.mock.lastCall![0]).toBe(address);
	});

	it('is for what an archive or a library has more of', () => {
		const files = { ...archives, kind: 'files' } as Volume;
		expect([archives, librarys, files].map(mayGrow)).toEqual([true, true, false]);
		// Such a volume is always whole.
		serverCopy.on = true;
		expect([archives, librarys].map(mayGrow)).toEqual([false, true]);
		serverCopy.on = false;
	});
});

describe('opening a volume of the archive’s', () => {
	it('gives it with the page that was asked for, and notes that without saying which', async () => {
		const notes = hearNotes();
		expect(await openArchive('R0001203_00002')).toEqual({
			volume: { ...found, opened: true },
			page: 2,
		});
		expect(serverCopy.fill).toHaveBeenCalledOnce();
		expect(notes).toMatchObject([
			{
				level: 'info',
				name: 'archive.open',
				what: 'A volume of the archive was opened',
				facts: { outcome: 'opened' },
				took: expect.any(Number),
			},
		]);
		expect(JSON.stringify(notes)).not.toMatch(/R0001203|Brev/);
	});

	it('asks for no text of one that is open', async () => {
		const pages = found.pages.map(({ number }) => ({ pageNumber: number }));
		library.volume.mockReturnValue({ pages });
		await openArchive('R0001203');
		expect(serverCopy.fill).not.toHaveBeenCalled();
	});

	it.each<[ArchiveProblem, string]>([
		['pictures', 'warning'],
		['catalogue', 'warning'],
		// There is nothing wrong with an answer that there is no such volume.
		['none', 'info'],
		['unknown', 'info'],
	])('that cannot be had rejects, and is noted: %s', async (problem, level) => {
		const notes = hearNotes();
		const error = new ArchiveError(problem, 'R0001203');
		findVolume.mockRejectedValue(error);
		await expect(openArchive('R0001203')).rejects.toBe(error);
		expect(notes).toMatchObject([
			{ level, facts: { outcome: problem }, fault: { type: 'ArchiveError' } },
		]);
		expect(notes[0].what).toBe('A volume of the archive could not be opened');
	});

	it('may fail in a way that nobody has thought of', async () => {
		const notes = hearNotes();
		findVolume.mockRejectedValue(new SyntaxError('no JSON'));
		await expect(openArchive('R0001203')).rejects.toThrow('no JSON');
		expect(notes).toMatchObject([{ level: 'warning', facts: { outcome: 'failed' } }]);
	});
});

it('is worth another try where the archive did not answer, and not where it has no such volume', () => {
	const of = (problem: ArchiveProblem) => mayOpenLater(new ArchiveError(problem, 'R0001203'));
	expect([of('pictures'), of('catalogue'), of('unknown'), of('none')]).toEqual([
		true,
		true,
		false,
		false,
	]);
	expect(mayOpenLater(new SyntaxError('no JSON'))).toBe(true);
});

describe('the address of a manifest', () => {
	const address = 'https://library.example/iiif/12345678/manifest';

	it('opens a volume of that library, also where its number looks like one of the archive’s', async () => {
		findLibraryVolume.mockResolvedValue({ ...found, address });
		expect(await openArchive(address)).toEqual({
			volume: { ...found, address, opened: true },
		});
		expect(findVolume).not.toHaveBeenCalled();
	});

	it('of the archive’s opens the volume as its id does, and as any other library’s where there is none', async () => {
		await openArchive('https://lbiiif.riksarkivet.se/arkis!R0001203/manifest');
		expect(findVolume).toHaveBeenCalledOnce();
		findLibraryVolume.mockResolvedValue({ ...found, address });
		await openArchive('https://lbiiif.riksarkivet.se/sdhk!85/manifest');
		expect(findLibraryVolume).toHaveBeenCalledOnce();
	});

	it('may be tried again only where there was no answer', async () => {
		const [away, none] = (['away', 'none'] as const).map((why) => new LibraryError(why, address));
		expect([away, none].map(mayOpenLater)).toEqual([true, false]);
		findLibraryVolume.mockRejectedValue(away);
		await expect(openArchive(address)).rejects.toBe(away);
		expect(whyNotOpened(away)).toContain('library.example');
	});
});
