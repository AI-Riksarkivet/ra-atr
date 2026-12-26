import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ArchiveError, type ArchiveProblem } from '@ra-atr/reading';
import { hearNotes } from '#lib/log/note.fixtures.ts';

const { findVolume, library, serverCopy } = vi.hoisted(() => ({
	findVolume: vi.fn(),
	library: { volume: vi.fn(), addArchive: vi.fn((found: object) => ({ ...found, opened: true })) },
	serverCopy: { fill: vi.fn() },
}));
vi.mock('@ra-atr/reading', async (original) => ({ ...(await original<object>()), findVolume }));
vi.mock('./library.svelte.ts', () => ({ library }));
vi.mock('./server-copy.svelte.ts', () => ({ serverCopy }));

const { mayOpenLater, openArchive } = await import('./open-archive.ts');

const found = { id: 'R0001203', title: 'Brev', pages: [{ number: 1 }, { number: 2 }] };
beforeEach(() => {
	vi.clearAllMocks();
	findVolume.mockReset().mockResolvedValue({ volume: found, page: 2 });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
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
		library.volume.mockReturnValueOnce({});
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
