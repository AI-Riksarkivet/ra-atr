import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { wholeOf } from '@ra-atr/document';
import { ArchiveError, type ArchiveVolume } from '@ra-atr/reading';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BLUE, pictureOf, RED } from './pictures.fixtures.ts';
import { pictures } from './pictures.ts';
import { findScan, isOfArchive, isWhole, rangesIn, scanOfFile } from './scans.ts';

const archive = vi.hoisted(() => ({
	findVolume: vi.fn<(text: string) => Promise<{ volume: ArchiveVolume; page?: number }>>(),
	fetchPageImage: vi.fn<(id: string, page: number, part?: unknown) => Promise<Blob | null>>(),
}));
vi.mock('@ra-atr/reading', async (original) => ({
	...(await original<typeof import('@ra-atr/reading')>()),
	...archive,
}));

afterEach(() => {
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

const size = { width: 80, height: 40 };
const opening = pictureOf(80, 40, (x) => (x < 40 ? RED : BLUE));
const volume: ArchiveVolume = {
	id: 'A0065848',
	title: 'Domböcker',
	reference: 'SE/KrA/0082/I/1',
	date: '1688-1693',
	pages: [1, 2, 3, 5].map((number) => ({ number, size })),
};
const right = { rect: { x: 40, y: 0, w: 40, h: 40 }, turn: 0, scan: size, side: 'right' } as const;

it('knows what is the archive’s', () => {
	expect(
		['A0065848_00010', ' se/kra/0082/I/1', 'https://sok.riksarkivet.se/bildvisning/R0001203'].map(
			isOfArchive,
		),
	).toEqual([true, true, true]);
	expect(['letter.jpg', '/home/me/SE/x.jpg', 'SE/', 'a letter'].map(isOfArchive)).toEqual([
		false,
		false,
		false,
		false,
	]);
});

it('says which numbers there are in as few words as it can', () => {
	expect(rangesIn([1, 2, 3, 5, 7, 8])).toBe('1–3, 5, 7–8');
	expect(rangesIn([])).toBe('');
});

it('knows a part that is all of its scan', () => {
	expect(isWhole(wholeOf(size))).toBe(true);
	expect(isWhole(wholeOf(size, 180))).toBe(false);
	expect(isWhole(right)).toBe(false);
	expect(isWhole({ ...right, rect: { x: 0, y: 0, w: 80, h: 20 } })).toBe(false);
});

describe('a scan of the archive', () => {
	it('is the one that the source says, or the one that was asked for', async () => {
		archive.findVolume.mockResolvedValue({ volume, page: 2 });
		const scan = await findScan({ source: 'A0065848_00002' }, []);
		expect(archive.findVolume).toHaveBeenCalledWith('A0065848_00002');
		expect(scan).toMatchObject({
			name: 'A0065848_00002',
			size,
			volume: {
				id: 'A0065848',
				title: 'Domböcker',
				reference: 'SE/KrA/0082/I/1',
				date: '1688-1693',
				scan: 2,
			},
		});
		expect((await findScan({ source: 'A0065848_00002', scan: 5 }, [])).name).toBe('A0065848_00005');
	});

	it('knows the scans beside it, over a gap in the numbers too', async () => {
		archive.findVolume.mockResolvedValue({ volume });
		const beside = async (scan: number) => {
			const { volume: its } = await findScan({ source: 'A0065848', scan }, []);
			return [its?.before, its?.after];
		};
		expect([await beside(1), await beside(3), await beside(5)]).toEqual([
			[undefined, 2],
			[2, 5],
			[3, undefined],
		]);
	});

	it('gives its parts as the archive’s server cuts them, and the whole as it lies there', async () => {
		archive.findVolume.mockResolvedValue({ volume, page: 2 });
		archive.fetchPageImage.mockResolvedValue(opening);
		const scan = await findScan({ source: 'A0065848_00002' }, []);
		expect(await scan.picture(right)).toBe(opening);
		expect(archive.fetchPageImage).toHaveBeenLastCalledWith('A0065848', 2, right);
		await scan.picture(wholeOf(size));
		expect(archive.fetchPageImage).toHaveBeenLastCalledWith('A0065848', 2, undefined);
		const at = 'https://lbiiif.riksarkivet.se/arkis!A0065848_00002';
		expect(scan.address(wholeOf(size))).toBe(`${at}/full/max/0/default.jpg`);
		expect(scan.address(right)).toBe(`${at}/40,0,40,40/max/0/default.jpg`);
		const fetched = vi.fn(async (_: string) => new Response(opening));
		vi.stubGlobal('fetch', fetched);
		expect(await pictures.sizeOf(await scan.small())).toEqual(size);
		expect(fetched).toHaveBeenCalledWith(`${at}/full/,440/0/default.jpg`);
	});

	it('is measured where the archive does not say its size', async () => {
		archive.findVolume.mockResolvedValue({
			volume: { ...volume, pages: [{ number: 1 }] },
			page: 1,
		});
		archive.fetchPageImage.mockResolvedValue(opening);
		expect((await findScan({ source: 'A0065848_00001' }, [])).size).toEqual(size);
		archive.fetchPageImage.mockResolvedValue(new Blob(['no picture']));
		await expect(findScan({ source: 'A0065848_00001' }, [])).rejects.toThrow('is damaged');
	});

	it('is refused with what would work', async () => {
		archive.findVolume.mockResolvedValue({ volume });
		await expect(findScan({ source: 'SE/KrA/0082/I/1' }, [])).rejects.toThrow(
			'Say which scan to read. The volume A0065848 has the scans 1–3, 5.',
		);
		await expect(findScan({ source: 'SE/KrA/0082/I/1', scan: 4 }, [])).rejects.toThrow(
			'There is no scan 4. The volume A0065848 has the scans 1–3, 5.',
		);
		archive.fetchPageImage.mockResolvedValue(null);
		const closed = await findScan({ source: 'SE/KrA/0082/I/1', scan: 1 }, []);
		await expect(closed.picture(right)).rejects.toThrow('does not give out the picture');
		archive.findVolume.mockRejectedValue(new ArchiveError('unknown', 'SE/X/1'));
		await expect(findScan({ source: 'SE/X/1' }, [])).rejects.toBeInstanceOf(ArchiveError);
	});
});

describe('a picture of a folder', () => {
	it('goes before the archive’s of the same name', async () => {
		const folder = await mkdtemp(join(tmpdir(), 'ra-atr-mcp-'));
		await writeFile(join(folder, 'A0065848_00002.jpg'), await opening.bytes());
		const scan = await findScan({ source: 'A0065848_00002.jpg' }, [folder]);
		await rm(folder, { recursive: true });
		expect(scan).toMatchObject({ name: 'A0065848_00002.jpg', size });
		expect(scan.volume).toBeUndefined();
		expect(archive.findVolume).not.toHaveBeenCalled();
	});

	it('is refused with what would work', async () => {
		await expect(findScan({ source: 'letter.jpg' }, [])).rejects.toThrow(
			/nor a reference code[^,]*$/,
		);
		await expect(findScan({ source: 'letter.jpg' }, ['/nowhere'])).rejects.toThrow('list_scans');
	});
});

describe('a picture that was handed in', () => {
	it('has a small copy as high as the archive’s, and parts, and no address', async () => {
		const large = pictureOf(1200, 900, (x) => (x < 600 ? RED : BLUE));
		const scan = await scanOfFile(large, 'letter.jpg');
		expect(scan).toMatchObject({ name: 'letter.jpg', size: { width: 1200, height: 900 } });
		expect(await pictures.sizeOf(await scan.small())).toEqual({ width: 587, height: 440 });
		const half = { rect: { x: 600, y: 0, w: 600, h: 900 }, turn: 0, scan: scan.size } as const;
		expect(await pictures.sizeOf(await scan.picture(half))).toEqual({ width: 600, height: 900 });
		expect(scan.address(half)).toBeUndefined();
	});

	it('is refused where it is no picture', async () => {
		await expect(scanOfFile(new Blob(['%PDF-1.7']), 'letter.pdf')).rejects.toThrow(
			'"letter.pdf" is no picture that can be read here',
		);
	});
});
