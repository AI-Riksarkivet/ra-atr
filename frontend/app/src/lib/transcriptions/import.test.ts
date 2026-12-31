/** Which pages an import is for, and what the person is told of it. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { hearNotes } from '#lib/log/note.fixtures.ts';
import { volumeActions } from '#lib/shell/volume-actions.svelte.ts';
import { zip } from '#lib/library/zip.ts';
import type { ImageDocument } from '#lib/types.ts';
import { comparing } from '#lib/workspace/comparing.svelte.ts';
import { fileOf, METS, pageXml } from './fixtures.ts';

interface Notice {
	description?: string;
	action?: { label: string; onClick: () => void };
	cancel?: { label: string; onClick: () => void };
}
const { opened, said } = vi.hoisted(() => ({
	opened: { volume: undefined as unknown, page: undefined as unknown },
	said: [] as [text: string, about?: unknown][],
}));
vi.mock('#lib/opened.ts', () => ({ opened }));
vi.mock('@ui-kit/core/toast', () => {
	const say = (text: string, about?: unknown): void => void said.push([text, about]);
	const kinds = { success: say, warning: say, loading: () => {}, dismiss: () => {} };
	return { toast: Object.assign(say, kinds) };
});

const { importFiles, ImportError, importWith } = await import('./import.ts');
const { textsIn } = await import('./take.ts');

let volume: Volume;
let other: Volume;
beforeEach(() => {
	for (const id of library.volumes.map(({ id }) => id)) library.remove(id);
	const size = { width: 2000, height: 1000 };
	const scans = (n: number) => Array.from({ length: n }, (_, i) => ({ number: i + 1, size }));
	volume = library.addArchive({ id: 'R1', title: 'One', pages: scans(3) });
	other = library.addArchive({ id: 'R2', title: 'Two', pages: scans(2) });
	Object.assign(opened, { volume: undefined, page: undefined });
	volumeActions.done();
	comparing.end();
	said.length = 0;
});

const open = (page: ImageDocument): void =>
	void Object.assign(opened, { page, volume: library.volumeOf(page) });
/** Files of plain text, each with its own name in it. */
const given = (...names: string[]) => ({
	files: names.map((name) => fileOf(name, `text ${name}`)),
});
/** The pages that have a text, each with the text of its first line. */
const written = () =>
	library.volumes
		.flatMap(({ pages }) => pages)
		.filter(({ lines }) => lines.length > 0)
		.map(({ id, lines }) => `${id}: ${lines[0].text}`)
		.toSorted();
const notices = () => said.map(([text, about]) => [text, (about as Notice)?.description]);

it('a folder with links in it is imported without what they lead to, and says so', async () => {
	await importFiles({ ...given('a.txt'), links: ['b.txt'] }, volume.pages[0]);
	expect(said.map(([text]) => text)).toContainEqual(expect.stringMatching(/^b\.txt was left out/));
});

describe('one transcription', () => {
	it('goes to the page that it is asked for, whatever it is called', async () => {
		const [, page] = volume.pages;
		open(page);
		expect(await importFiles(given('R1_00001.txt'), page)).toEqual({ volume, page });
		expect(written()).toEqual(['R1/2: text R1_00001.txt']);
		expect(notices()).toEqual([['The text from R1_00001.txt is on the page', undefined]]);
	});

	it('is compared at once with the text that the page has', async () => {
		const [page] = volume.pages;
		open(page);
		await importFiles(given('R1_00001.txt'));
		expect(comparing.isOn).toBe(false);
		await importFiles(given('facit.txt'), page);
		expect(written()).toEqual(['R1/1: text R1_00001.txt']);
		expect(comparing.otherOf(page)?.made?.file).toBe('facit.txt');
		expect(said.at(-1)?.[0]).toBe('facit.txt is imported, beside the text on the page');
	});

	it('goes by its name to another page than the open one, and else to that', async () => {
		const [first, second] = volume.pages;
		open(second);
		expect(await importFiles(given('R1_00001.txt'))).toEqual({ volume, page: first });
		await importFiles(given('facit.txt'));
		expect(written()).toEqual(['R1/1: text R1_00001.txt', 'R1/2: text facit.txt']);
		expect(said.map(([text]) => text)).toEqual([
			'Text imported for page 1',
			'The text from facit.txt is on the page',
		]);
	});

	it('that the page has already is no other one', async () => {
		const [, page] = volume.pages;
		await importFiles(given('a.txt'), page);
		said.length = 0;
		expect(await importFiles(given('a.txt'), page)).toEqual({ volume, page });
		expect(notices()).toEqual([['Page 2 has this text already', undefined]]);
	});
});

describe('transcriptions in a ZIP', () => {
	const zipOf = async (...names: string[]) => {
		const entries = names.map((name) => ({
			name,
			data: new Blob([`text ${name}`]),
			shrinks: true,
		}));
		return { files: [new File([await zip(entries)], 'text.zip')] };
	};

	it('go to their pages as those in a folder do', async () => {
		expect(await importFiles(await zipOf('R1_00001.txt', 'R1_00003.txt'))).toMatchObject({
			volume,
		});
		expect(written()).toEqual(['R1/1: text R1_00001.txt', 'R1/3: text R1_00003.txt']);
	});

	it('are missed where there are none', async () => {
		await expect(importFiles(await zipOf('1.jpg'))).rejects.toMatchObject({ why: 'nothing' });
	});
});

describe('several transcriptions', () => {
	it('go by their names to the volume that is open, or that most of them fit', async () => {
		const names = ['R1_00001.txt', 'R2_00001.txt', 'R2_00002.txt'];
		expect(await importFiles(given(...names))).toEqual({ volume: other, page: undefined });
		expect(written()).toEqual(['R2/1: text R2_00001.txt', 'R2/2: text R2_00002.txt']);
		open(volume.pages[2]);
		await importFiles(given(...names));
		expect(written()).toContain('R1/1: text R1_00001.txt');
	});

	it('go to the volume whose dialog asks for them, which closes', async () => {
		open(other.pages[0]);
		volumeActions.ask('import', volume);
		await expect(importFiles(given('R2_00001.txt'))).rejects.toBeInstanceOf(ImportError);
		expect([written(), volumeActions.asking]).toEqual([[], 'import']);
		await importFiles(given('R1_00001.txt', 'R1_00003.txt'));
		expect(written()).toEqual(['R1/1: text R1_00001.txt', 'R1/3: text R1_00003.txt']);
		expect(volumeActions.asking).toBeNull();
	});

	it('are told of together, with the way back', async () => {
		open(volume.pages[0]);
		await importFiles(given('R1_00001.txt'));
		await importFiles({ files: [fileOf('R1_00002.txt', 'my own')] });
		said.length = 0;
		await importFiles(given('R1_00001.txt', 'R1_00002.txt', 'R1_00003.txt'));
		expect(notices()).toEqual([
			[
				'Text imported for 2 pages',
				'1 page had a text already. The imported one is beside it, to compare or to use. 1 other page has the text of its file already.',
			],
		]);
		const { action, cancel } = said[0][1] as Notice;
		// Beside what stood there, they can tell how much of that is wrong.
		action?.onClick();
		expect([volumeActions.asking, volumeActions.volume]).toEqual(['accuracy', volume]);
		cancel?.onClick();
		expect(written()).toEqual(['R1/1: text R1_00001.txt', 'R1/2: my own']);
		expect(library.versionsOf(volume.pages[1])).toEqual([]);
	});

	it('that fit no page or are damaged are named with what was done, which another notice would hide', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		open(volume.pages[0]);
		const damaged = fileOf('R1_00002.xml', '<PcGts><Page>');
		await importFiles({ files: [...given('omslag.txt', 'R1_00001.txt').files, damaged] });
		const left = 'omslag.txt fits no page. R1_00002.xml is damaged.';
		expect(notices()).toEqual([['The text from R1_00001.txt is on the page', left]]);
		said.length = 0;
		// All that could be taken is there already.
		await importFiles({ files: [...given('omslag.txt', 'R1_00001.txt').files, damaged] });
		expect(notices()).toEqual([['Page 1 has this text already', left]]);
		said.length = 0;
		await importFiles({
			files: [
				...given('a.txt', 'b.txt', 'c.txt', 'd.txt', 'R1_00002.txt', 'R1_00003.txt').files,
				damaged,
			],
		});
		expect(notices()).toEqual([
			[
				'Text imported for 2 pages',
				'4 files fit no page: a.txt, b.txt, c.txt, and 1 more. R1_00002.xml is damaged.',
			],
		]);
	});

	it('are told by the name of the one that was taken, whichever was chosen first', async () => {
		const [page] = volume.pages;
		open(page);
		await importFiles(given('omslag.txt', 'R1_00001.txt'));
		await importFiles({
			files: [...given('omslag.txt').files, fileOf('R1_00001.xml', pageXml([['ett', 0]]))],
		});
		expect(said.map(([text]) => text)).toEqual([
			'The text from R1_00001.txt is on the page',
			'R1_00001.xml is imported, beside the text on the page',
		]);
	});
});

describe('nothing is imported', () => {
	const why = (...files: File[]): Promise<unknown> =>
		importFiles({ files }).then(
			() => 'imported',
			(error: Error) => error.message,
		);

	it('of files that fit no page, that are damaged, or that hold no text', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(await why(...given('a.txt').files)).toMatch(/^a\.txt fits no page\./);
		expect(await why(...given('a.txt', 'b.txt').files)).toMatch(
			/^2 files fit no page: a\.txt and b\.txt\./,
		);
		const damaged = fileOf('R1_00001.xml', '<PcGts><Page>');
		expect(await why(damaged)).toBe('R1_00001.xml could not be read: the file is damaged.');
		const mets = fileOf('mets.xml', METS);
		expect(await why(mets)).toBe('There is no text of a page in mets.xml.');
		expect(await why(mets, fileOf('tom.txt'))).toBe('There is no text of a page in these 2 files.');
		expect([said, written()]).toEqual([[], []]);
	});
});

describe('transcriptions that are opened with their pictures', () => {
	it('are the text of their pages, with nothing to take back', async () => {
		const files = [
			fileOf('R1_00001.xml', pageXml([['ett', 0]])),
			fileOf('R1_00001.txt', 'ett, once more'),
			fileOf('R2_00002.txt', 'två'),
			fileOf('omslag.txt', 'omslag'),
		];
		await importWith(await textsIn({ files }), [{ volume }, { volume: other }]);
		expect(written()).toEqual(['R1/1: ett', 'R2/2: två']);
		expect(notices()).toEqual([['Text imported for 2 of 5 pages', 'omslag.txt fits no page.']]);
	});
});

it('is noted by how many there were, and not by what they are called', async () => {
	const notes = hearNotes();
	await importFiles(given('R1_00001.txt', 'R1_00002.txt', 'Kalle.txt'));
	expect(notes).toMatchObject([
		{ level: 'info', name: 'files.open', facts: { outcome: 'imported', files: 3, pages: 2 } },
	]);
	expect(JSON.stringify(notes)).not.toMatch(/Kalle|R1/);
});
