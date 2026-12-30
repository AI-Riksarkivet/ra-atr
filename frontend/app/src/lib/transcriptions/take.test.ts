/** Files with texts, and the pages that they end up on. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '@ra-atr/document';
import { edits } from '#lib/library/edits.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { DiskFile } from '#lib/disk-file.ts';
import { hearNotes } from '#lib/log/note.fixtures.ts';
import type { ImageDocument } from '#lib/types.ts';
import { fileOf, jpeg, METS, pageXml } from './fixtures.ts';
import { matchTexts } from './match.ts';
import { scansIn, takeTexts, textsIn } from './take.ts';

const size = { width: 2000, height: 1000 };

let volume: Volume;
beforeEach(() => {
	library.remove('R1');
	const pages = [1, 2, 3].map((number) => ({ number, size }));
	volume = library.addArchive({ id: 'R1', title: 'Volume', pages });
});

const said = ({ lines }: ImageDocument): string[] => lines.map(({ text }) => text);
const files = (page: ImageDocument): (string | undefined)[] =>
	library.versionsOf(page).map(({ made }) => made?.file);

type Given = readonly [path: string, text: string];
/** The files with where they lie: all that is before the last `/` of what they are called here. */
function given(...all: readonly Given[]) {
	const paths = new Map(all.map(([path, text]) => [fileOf(path.split('/').at(-1)!, text), path]));
	return { files: [...paths.keys()], paths };
}
/** Take the files to the volume, whose scans are called `R1_00001.jpg` and so on. */
async function take(all: readonly Given[], how?: Parameters<typeof takeTexts>[1]) {
	const { texts } = await textsIn(given(...all));
	return takeTexts(matchTexts(texts, scansIn(volume)).matches, how);
}
const cut = (page: ImageDocument): void =>
	edits.arrange(page, partsOf({ as: 'pages', turn: 0, at: 0.5 }, size));

describe('the texts in files', () => {
	it('come in the order of the files, each with where it is from', async () => {
		const { texts } = await textsIn(
			given(
				['Bok/page/2.xml', pageXml([['två', 0]])],
				['C:\\Bok\\1.txt', 'ett'],
				['3.txt', 'tre'],
				['Bok/alla.txt', '[a.jpg]\n\nfyra\n\n\n[b.jpg]\n\nfem\n'],
			),
		);
		expect(texts.map(({ folder, lines }) => [folder, lines[0].text])).toEqual([
			['Bok/page', 'två'],
			['C:\\Bok', 'ett'],
			['', 'tre'],
			['Bok', 'fyra'],
			['Bok', 'fem'],
		]);
	});

	it('are none in what says something else, and those that are damaged are named', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const notes = hearNotes();
		const found = await textsIn(
			given(
				['mets.xml', METS],
				['tom.txt', ''],
				['blank.xml', pageXml([])],
				['Kalle.xml', pageXml([['ett', 0]]).slice(0, 400)],
				['Lisa.xml', '<PcGts><Page>'],
			),
		);
		expect(found).toEqual({ texts: [], damaged: ['Kalle.xml', 'Lisa.xml'] });
		expect(notes).toMatchObject([
			{ level: 'warning', name: 'files.open', facts: { outcome: 'damaged', files: 2 } },
		]);
		expect(JSON.stringify(notes)).not.toMatch(/Kalle|Lisa/);
	});
});

it('a file far too large for the text of a page is not read', async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	const file = new DiskFile({ name: '1.txt', type: '', size: 2 ** 27 }, () => {
		throw new Error('It was read.');
	});
	const read = vi.spyOn(file, 'arrayBuffer');
	expect(await textsIn({ files: [file] })).toEqual({ texts: [], damaged: ['1.txt'] });
	expect(read).not.toHaveBeenCalled();
});

it('the scans of a new volume are known by the folders of its files', () => {
	const [bok, blad] = [fileOf('bok.pdf'), fileOf('blad.jpg')];
	const files = [
		{ file: bok, pages: 2 },
		{ file: blad, pages: 1 },
	];
	const paths = new Map([
		[bok, 'Arkiv/a/bok.pdf'],
		[blad, 'Arkiv/b/blad.jpg'],
	]);
	const scans = scansIn(library.addFiles(files), files, paths);
	expect(scans.map(({ name, folder }) => [name, folder])).toEqual([
		['bok-1.jpg', 'Arkiv/a'],
		['bok-2.jpg', 'Arkiv/a'],
		['blad.jpg', 'Arkiv/b'],
	]);
});

describe('a text that was found', () => {
	it('is that of a page that has none, with its places in the pixels of the scan', async () => {
		const [page] = volume.pages;
		const half = { width: 1000, height: 500 };
		const { texts, versions } = await take([
			['R1_00001.xml', pageXml([['ett', 100]], { ...half, picture: 'R1_00001.jpg' })],
		]);
		expect([texts, versions]).toEqual([[page], []]);
		expect(page).toMatchObject({ imageSize: size, made: { file: 'R1_00001.xml' } });
		expect(page.lines).toMatchObject([{ text: 'ett', bbox: { x: 200, y: 0, w: 800, h: 80 } }]);
		expect(page.groups).toMatchObject([{ name: 'Region 1', rect: { x: 200, w: 800, h: 160 } }]);
	});

	it('is measured with the scan itself where that is of a person’s own', async () => {
		const files = [{ file: fileOf('blad.jpg', jpeg(500, 1000)), pages: 1 }];
		const own = library.addFiles(files);
		const { texts } = await textsIn(
			given(
				['a/blad.xml', pageXml([['ett', 100]], { width: 1000, height: 2000 })],
				['b/blad.xml', pageXml([['två', 100]], { width: 2000, height: 1000 })],
			),
		);
		await takeTexts(matchTexts(texts, scansIn(own, files)).matches);
		const [page] = own.pages;
		expect(page.lines).toMatchObject([{ text: 'ett', bbox: { x: 50, w: 200 } }]);
		// The other file is of a picture that lies down: its places say nothing of this one.
		const [version] = library.versionsOf(page);
		const other = await library.versionText(page, version);
		expect(other).toMatchObject({ groups: [{ reader: true }], lines: [{ bbox: { x: 0, w: 0 } }] });
	});

	it('stands beside the text that is there, and is no other one again', async () => {
		const [page] = volume.pages;
		const own = (text: string) => take([['R1_00001.txt', text]]);
		await own('ett');
		expect(await own('två')).toMatchObject({ texts: [], versions: [page], same: [] });
		expect(await own('två')).toMatchObject({ texts: [], versions: [], same: [page] });
		expect([said(page), files(page)]).toEqual([['ett'], ['R1_00001.txt']]);
	});

	it('of an opening goes to its two pages, each line where it stands', async () => {
		cut(volume.pages[1]);
		const text = pageXml([
			['vänster', 100],
			['höger', 1300],
		]);
		await take([['R1_00002.xml', text]]);
		const [left, right] = library.pagesBeside(volume.pages[1]);
		expect([said(left), said(right)]).toEqual([['vänster'], ['höger']]);
		expect(right.lines[0].bbox).toMatchObject({ x: 300, w: 400 });
	});

	it('of an opening stays on its first page where nobody knows where it stands', async () => {
		cut(volume.pages[1]);
		const { texts } = await take([['R1_00002.txt', 'ett\ntvå']]);
		expect(texts.map(({ id }) => id)).toEqual(['R1/2']);
		expect(said(volume.pages[1])).toEqual(['ett', 'två']);
	});

	it('in two halves goes to the two pages, or to the one that shows both', async () => {
		cut(volume.pages[1]);
		const halves = (n: number): Given[] => [
			[`R1_0000${n}_left.txt`, 'vänster'],
			[`R1_0000${n}_right.txt`, 'höger'],
		];
		await take([...halves(2), ...halves(3)]);
		const [left, right] = library.pagesBeside(volume.pages[1]);
		expect([said(left), said(right)]).toEqual([['vänster'], ['höger']]);
		const whole = volume.pages.at(-1)!;
		expect([said(whole), whole.made?.file]).toEqual([
			['vänster', 'höger'],
			'R1_00003_left.txt + R1_00003_right.txt',
		]);
	});

	it('is called by its folder too where the scan has another of that name', async () => {
		await take([
			['Bok/facit/R1_00001.xml', pageXml([['ett', 0]])],
			['Bok/modell/R1_00001.xml', pageXml([['två', 0]])],
		]);
		const [page] = volume.pages;
		expect([page.made?.file, ...files(page)]).toEqual([
			'facit/R1_00001.xml',
			'modell/R1_00001.xml',
		]);
	});

	it('is taken back from all pages at once, but for those that were changed since', async () => {
		const onscan = vi.fn();
		const all: Given[] = [
			['R1_00001.txt', 'ett'],
			['R1_00002.txt', 'två'],
			['R1_00003.txt', 'tre'],
		];
		const { undo } = await take(all, { onscan });
		expect(onscan.mock.calls.flat()).toEqual([1, 2, 3]);
		const [, second] = volume.pages;
		edits.write(second, second.lines[0], 'Två');
		undo();
		expect(volume.pages.map(said)).toEqual([[], ['Två'], []]);
	});

	it('is no change of a page that it came with', async () => {
		await take([['R1_00001.txt', 'ett']], { isChange: false });
		const [page] = volume.pages;
		expect([said(page), edits.canUndo(page)]).toEqual([['ett'], false]);
	});

	it('is left alone where the volume was closed meanwhile', async () => {
		const { texts } = await textsIn(given(['R1_00001.txt', 'ett']));
		const { matches } = matchTexts(texts, scansIn(volume));
		library.remove('R1');
		expect(await takeTexts(matches)).toMatchObject({ texts: [], versions: [], same: [] });
	});
});
