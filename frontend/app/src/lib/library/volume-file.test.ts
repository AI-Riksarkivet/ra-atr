/** A volume that is saved as a file is the same one where that is opened, whatever has happened to the file meanwhile. */
import { describe, expect, it } from 'vitest';
import { onDisk } from '#lib/disk-file.fixtures.ts';
import type { AnyFile } from '#lib/disk-file.ts';
import type { TextVersion } from '#lib/types.ts';
import { contentOf } from './content.ts';
import type { KeptPage, KeptScan, KeptVolume } from './shelf.ts';
import { libraryId } from './library-id.ts';
import {
	readVolume,
	VOLUME_FILE,
	writeVolume,
	type SavedScan,
	type VolumeFileError,
} from './volume-file.ts';
import { unzip, zip, type Entry } from './zip.ts';

const at = new Date('2026-12-23T10:00:00Z');
const size = { width: 2000, height: 1000 };
const rect = { x: 10, y: 20, w: 300, h: 40 };

const volume: KeptVolume = {
	id: 'files-abc123',
	title: 'Brev från Amerika',
	kind: 'files',
	addedAt: 5,
	pages: [{ number: 1, size }, { number: 2, size }, { number: 3 }],
};

const pageOf = (pageNumber: number, texts: readonly string[] = []): KeptPage => ({
	volumeId: volume.id,
	pageNumber,
	name: `sida ${pageNumber}.jpg`,
	groups:
		texts.length === 0
			? []
			: [{ id: 'group-1', name: 'Text 1', lineIds: texts.map((_, i) => i), collapsed: false }],
	groupCounter: texts.length === 0 ? 0 : 1,
	lines: texts.map((text, id) => ({
		id,
		bbox: { ...rect, confidence: 1 },
		text,
		confidence: 0.9,
		complete: true,
	})),
	lineCounter: texts.length,
});

/** The first scan, cut in two: its left page read and corrected, with the places of a word; the right one checked. */
function opening(): KeptScan {
	const halfOf = (side: 'left' | 'right', x: number) =>
		({ part: { scan: size, rect: { x, y: 0, w: 1000, h: 1000 }, turn: 0, side } }) as const;
	const first: KeptPage = {
		...pageOf(1, ['Monmouth den 29', 'Elskade Syster']),
		...halfOf('left', 0),
		reads: [
			{
				id: 'read-1',
				rect,
				whole: true,
				status: 'done',
				prompt: { words: 'Läs sidan.', asRegions: true },
				groupIds: ['group-1'],
			},
		],
		readCounter: 1,
		mayHoldText: true,
		about: { title: 'Brev till Anna', date: 'mars 1882', reference: 'A:1' },
	};
	first.lines[0].bbox.baseline = [
		{ x: 0, y: 40 },
		{ x: 300, y: 41 },
	];
	Object.assign(first.lines[0], {
		words: [
			{
				text: 'Monmouth',
				bbox: rect,
				certainty: 0.75,
				looked: { spot: [64, 32], at: Float32Array.from([96, 48, 0.125]) },
			},
		],
	});
	const tags = [{ kind: 'person', from: 1, to: 2 }];
	const taken = { edited: true, read: 'Elskade Systir', takenFrom: 'Nemotron', tags };
	Object.assign(first.lines[1], taken);
	Object.assign(first.groups[0], { blockClass: 'Section-header', kindByHand: true });
	const right: KeptPage = { ...pageOf(1, ['samt Swåger']), ...halfOf('right', 1000) };
	right.lines[0].checked = true;
	return { ...first, right };
}

const pictureOf = (bytes: string, name = 'x.jpg') => new File([bytes], name);
const all = (): SavedScan[] => [
	{ scan: opening(), picture: pictureOf('one') },
	{ scan: pageOf(2, ['två']), picture: pictureOf('two') },
	{ scan: pageOf(3), picture: null },
];

async function* each(scans: readonly SavedScan[]) {
	yield* scans;
}
const fileOf = (blob: Blob) => new File([blob], `Brev${VOLUME_FILE}`);
const save = async (scans = all(), of = volume) => fileOf(await writeVolume(of, each(scans), at));

/** The same file with something else in it; `null` takes it out. */
async function changed(changes: Record<string, unknown>, file?: File): Promise<File> {
	const files = await unzip(file ?? (await save()));
	const entries: Entry[] = [];
	for (const [name, { blob }] of files) {
		const to = name in changes ? changes[name] : await blob();
		if (to === null) continue;
		const data = to instanceof Blob ? to : new Blob([JSON.stringify(to)]);
		entries.push({ name, data });
	}
	return fileOf(await zip(entries));
}
/** The file with one byte of this text changed on the way. */
async function damaged(name: string, file: File): Promise<File> {
	const bytes = new Uint8Array(await file.arrayBuffer());
	bytes[new TextDecoder('latin1').decode(bytes).indexOf(name) + name.length + 20] ^= 1;
	return fileOf(new Blob([bytes]));
}
const jsonOf = async (name: string, file?: File) => {
	const files = await unzip(file ?? (await save()));
	return JSON.parse(await files.get(name)!.text());
};
const [region] = pageOf(2, ['a']).groups;
const failureOf = (file: AnyFile) =>
	readVolume(file).then(
		() => null,
		(error: VolumeFileError) => [error.name, error.why, error.file],
	);

describe('a volume that was saved', () => {
	it('is the same when it is opened', async () => {
		const saved = await readVolume(await save());
		expect(saved.volume).toStrictEqual(volume);
		expect(saved.at).toEqual(at);
		expect(saved.scans).toStrictEqual(all().map(({ scan }) => scan));
		expect(saved.scans[0].lines[0].words![0].looked!.at).toBeInstanceOf(Float32Array);
	});

	it('says which of its pictures it should have and has not', async () => {
		const missing = async (file: File) => (await readVolume(file)).missing;
		// The third scan was saved without its picture.
		expect(await missing(await save())).toEqual({ texts: [], versions: [], pictures: [3] });
		// The pages of one file have it with their first.
		const together = await save(all(), { ...volume, documents: [{ first: 2, pages: 2 }] });
		expect((await missing(together)).pictures).toEqual([]);
		const without = await changed({ 'pictures/00002 x.jpg': null }, together);
		expect((await missing(without)).pictures).toEqual([2, 3]);
		// An archive's are fetched from there.
		const archive = await save([], { ...volume, id: 'A0065848', kind: 'archive' });
		expect((await missing(archive)).pictures).toEqual([]);
	});

	it('knows which of its scans are the pages of one file', async () => {
		const documents = [{ first: 1, pages: 2 }];
		const saved = await readVolume(await save(all(), { ...volume, documents }));
		expect(saved.volume.documents).toEqual(documents);
	});

	it('has its pictures as they were opened, by their scans, for any program to show', async () => {
		const scans = all();
		scans[0].picture = pictureOf('one', 'sida 1.jpg');
		scans[1].picture = pictureOf('two', 'mapp/sida:2.PNG');
		const { pictures } = await readVolume(await save(scans));
		const found = [...pictures].map(async ([n, p]) => [
			n,
			(p as File).name,
			p.type,
			await p.text(),
		]);
		expect(await Promise.all(found)).toEqual([
			[1, 'sida 1.jpg', 'image/jpeg', 'one'],
			[2, expect.stringMatching(/^[^/:]+\.PNG$/), 'image/png', 'two'],
		]);
	});

	it('leaves its pictures on the disk until each is asked for', async () => {
		const scans = all();
		scans[0].picture = pictureOf('one '.repeat(20_000), 'sida 1.jpg');
		scans[1].picture = pictureOf('two '.repeat(20_000), 'sida 2.jpg');
		const content = new Uint8Array(await (await save(scans)).arrayBuffer());
		const { file, reads } = onDisk('Brev.ra-atr', content);
		const read = () => reads.reduce((sum, [from, to]) => sum + to - from, 0);
		const saved = await readVolume(file);
		expect(saved.scans).toHaveLength(3);
		expect(read()).toBeLessThan(80_000);
		const [[, picture]] = saved.pictures;
		expect([picture.name, picture.type, picture.size]).toEqual([
			'sida 1.jpg',
			'image/jpeg',
			80_000,
		]);
		const before = read();
		expect(await picture.text()).toBe('one '.repeat(20_000));
		expect(read() - before).toBe(80_000);
	});

	it('is a ZIP whose text gets smaller and whose pictures stay as they are', async () => {
		const scans = [
			{ scan: pageOf(1, ['ord '.repeat(5000)]), picture: pictureOf('jpeg '.repeat(5000)) },
		];
		const { size } = await save(scans);
		expect(size).toBeGreaterThan(25_000);
		expect(size).toBeLessThan(27_000);
	});

	it('is open to numbers that JSON cannot write', async () => {
		const scan = pageOf(1, ['ett']);
		scan.lines[0].confidence = Number.NaN;
		scan.lines[0].words = [
			{ text: 'ett', bbox: rect, looked: { spot: [1, 1], at: Float32Array.of(1 / 3, Infinity) } },
		];
		const [{ lines }] = (await readVolume(await save([{ scan, picture: null }]))).scans;
		expect(lines[0].confidence).toBe(0);
		expect([...lines[0].words![0].looked!.at]).toEqual([Math.fround(0.333), 0]);
	});

	it('tells how much of it has been read', async () => {
		const pages = Array.from({ length: 20 }, (_, i) => ({ number: i + 1 }));
		const scans = pages.map(({ number }) => ({ scan: pageOf(number), picture: null }));
		const file = await save(scans, { ...volume, pages });
		const shares: number[] = [];
		expect((await readVolume(file, (share) => shares.push(share))).scans).toHaveLength(20);
		expect(shares.length).toBeGreaterThan(1);
		expect(shares).toEqual(shares.toSorted((a, b) => a - b));
		expect(shares.at(-1)).toBe(1);
	});
});

describe('the versions of a page', () => {
	const version: TextVersion = {
		id: 'v-m1x2',
		made: { at: 7, file: '2.xml' },
		models: ['First model'],
		lines: 2,
		seen: 1,
	};
	const text = { ...contentOf(pageOf(2, ['tva', 'tre'])), made: version.made };
	const [, second] = all();
	/** The volume, with one version of its second page. */
	const withOne = (versions = [version]) =>
		save([
			{ ...second, scan: { ...second.scan, versions }, texts: [{ version: versions[0], text }] },
		]);

	it('are in the file each by itself, and are the same when they are asked for', async () => {
		const file = await withOne();
		expect([...(await unzip(file)).keys()]).toContain('versions/00002 v-m1x2.json');
		const { scans, texts } = await readVolume(file);
		// They come one by one: the page has none of them before it is there.
		expect(scans[0]).toStrictEqual(second.scan);
		expect(texts).toEqual([{ pageNumber: 2, version, open: expect.any(Function) }]);
		expect(texts[0].version).toStrictEqual(version);
		const again = await texts[0].open();
		expect(again.lines.map(({ text }) => text)).toEqual(['tva', 'tre']);
		expect(again.made).toStrictEqual(version.made);
	});

	const name = 'versions/00002 v-m1x2.json';
	it.each([
		['is not in the file', (file: File) => changed({ [name]: null }, file)],
		['is damaged', (file: File) => damaged(name, file)],
	])('are left out where their text %s, and it says of which page', async (_, after) => {
		const { scans, texts, missing } = await readVolume(await after(await withOne()));
		expect([texts, missing.versions, missing.texts]).toEqual([[], [2], []]);
		expect(scans[0]).toStrictEqual(second.scan);
	});

	it('are refused when they are asked for where they are no text of a page', async () => {
		const file = await changed({ [name]: { ...text, lines: [] } }, await withOne());
		await expect((await readVolume(file)).texts[0].open()).rejects.toThrow();
	});

	it.each([
		['one that leads elsewhere', [{ ...version, id: '../volume' }]],
		['two of one name', [version, version]],
	])('do not open a page with %s', async (_, versions) => {
		expect((await readVolume(await withOne(versions))).missing.texts).toEqual([2]);
	});
});

describe('a file that something has happened to', () => {
	it.each([
		['is a text', async () => fileOf(new Blob(['Monmouth den 29'.repeat(40)]))],
		['is another ZIP', async () => fileOf(await zip([{ name: 'a.txt', data: new Blob(['a']) }]))],
		['is cut off', async () => fileOf((await save()).slice(0, 700))],
		['is of another format', () => changed({ 'volume.json': { format: 'x', version: 1, volume } })],
		[
			'has a volume that cannot be',
			async () => {
				const head = await jsonOf('volume.json');
				return changed({ 'volume.json': { ...head, volume: { ...volume, id: '../examples' } } });
			},
		],
		[
			'has a scan twice',
			async () => {
				const head = await jsonOf('volume.json');
				const pages = [{ number: 1 }, { number: 1 }];
				return changed({ 'volume.json': { ...head, volume: { ...volume, pages } } });
			},
		],
	])('is refused where it %s', async (_, make) => {
		expect(await failureOf(await make())).toEqual(['VolumeFileError', 'other', 'Brev.ra-atr']);
	});

	it('says so when it is not there any more', async () => {
		const disk = onDisk('Brev.ra-atr', 'a volume');
		disk.isGone = true;
		expect(await failureOf(disk.file)).toEqual(['VolumeFileError', 'gone', 'Brev.ra-atr']);
	});

	it('says so when a later version of the app has saved it', async () => {
		const head = await jsonOf('volume.json');
		const later = await changed({ 'volume.json': { ...head, version: 2, volume: 'a new shape' } });
		expect(await failureOf(later)).toEqual(['VolumeFileError', 'newer', 'Brev.ra-atr']);
	});

	it.each([
		['files', 'files-../../a'],
		['archive', 'A0065848_00001'],
		['examples', volume.id],
	] as const)('is refused where a volume of the kind %s is called %s', async (kind, id) => {
		const head = await jsonOf('volume.json');
		const file = await changed({ 'volume.json': { ...head, volume: { ...volume, kind, id } } });
		expect(await failureOf(file)).toEqual(['VolumeFileError', 'other', 'Brev.ra-atr']);
	});

	it('of another library says where its pictures are, and nowhere but on the web', async () => {
		const address = 'https://library.example/iiif/1/manifest';
		const head = await jsonOf('volume.json');
		const from = async (image: string, id = libraryId(address)) => {
			const pictures = volume.pages.map(({ number }) => ({ number, image }));
			const origin = { address, pictures };
			const its = { ...volume, kind: 'library', id, origin };
			return changed({ 'volume.json': { ...head, volume: its } });
		};
		const image = 'https://library.example/1.jpg';
		const { volume: read } = await readVolume(await from(image));
		expect(read.origin?.pictures[0]).toMatchObject({ image });
		for (const wrong of [from('http://192.168.1.1/1.jpg'), from(image, 'iiif-other')])
			expect(await failureOf(await wrong)).toEqual(['VolumeFileError', 'other', 'Brev.ra-atr']);
	});

	it('is opened with a trouble that this version has no words for, in the program’s own', async () => {
		const page = await jsonOf('text/00002.json');
		const [known, unknown] = ['memory', 'one of a later version'].map(async (trouble) => {
			const failure = { trouble, detail: 'It broke.' };
			const file = await changed({ 'text/00002.json': { ...page, failure } });
			return (await readVolume(file)).scans[1].failure;
		});
		expect(await known).toStrictEqual({ trouble: 'memory', detail: 'It broke.' });
		expect(await unknown).toStrictEqual({ detail: 'It broke.' });
	});

	it('loses only the page that cannot be read any more', async () => {
		const saved = await readVolume(
			await changed({ 'text/00001.json': new Blob(['{"volumeId":"files-ab']) }),
		);
		expect(saved.missing.texts).toEqual([1]);
		expect(saved.scans.map(({ pageNumber }) => pageNumber)).toEqual([2, 3]);
		expect([...saved.pictures.keys()]).toEqual([1, 2]);
	});

	it('has nothing to say of a page that it does not hold', async () => {
		const saved = await readVolume(await changed({ 'text/00002.json': null }));
		expect(saved.missing.texts).toEqual([]);
		expect(saved.scans.map(({ pageNumber }) => pageNumber)).toEqual([1, 3]);
	});

	it.each([
		['is of another scan', { pageNumber: 3 }],
		['is of another volume', { volumeId: 'R0000001' }],
		['has a line that is no text', { lines: [{ id: 0, text: 7 }] }],
		['has a line in two regions', { groups: ['a', 'b'].map((id) => ({ ...region, id })) }],
		['has two regions of one name', { groups: [region, { ...region, lineIds: [] }] }],
		['has a region whose line is not there', { lines: [] }],
		[
			'has two lines of one name',
			{ lines: [pageOf(2, ['a']).lines[0], pageOf(2, ['b']).lines[0]] },
		],
		['would give a new line the name of an old one', { lineCounter: 0 }],
		['has a right page of another scan', { right: pageOf(3) }],
	])('does not open a page that %s', async (_, wrong) => {
		const page = await jsonOf('text/00002.json');
		const saved = await readVolume(await changed({ 'text/00002.json': { ...page, ...wrong } }));
		expect(saved.missing.texts).toEqual([2]);
	});

	it('brings nothing that is not of the volume, as an address that a picture would come from', async () => {
		const page = await jsonOf('text/00002.json');
		const more = { imageUrl: 'https://example.org/a.jpg', thumbUrl: 'https://example.org/b.jpg' };
		const lines = page.lines.map((line: object) => ({ ...line, onclick: 'alert(1)' }));
		const saved = await readVolume(
			await changed({ 'text/00002.json': { ...page, ...more, lines } }),
		);
		expect(saved.scans[1]).toEqual(pageOf(2, ['två']));
	});
});
