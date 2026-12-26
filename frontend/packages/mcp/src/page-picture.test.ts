import { beforeEach, expect, it, vi } from 'vitest';
import { pieceOf } from './page-picture.ts';
import { pictures } from './pictures.ts';
import { BLUE, GREEN, pictureOf, RED } from './pictures.fixtures.ts';
import type { Scan } from './scans.ts';

const scans = vi.hoisted(() => ({
	findScan: vi.fn<(asked: { source: string }, folders: readonly string[]) => Promise<Scan>>(),
}));
vi.mock('./scans.ts', async (original) => ({
	...(await original<typeof import('./scans.ts')>()),
	...scans,
}));

const { scanOfFile } = await vi.importActual<typeof import('./scans.ts')>('./scans.ts');

/** An opening whose left page is red and whose right one is blue. */
const spread = pictureOf(400, 200, (x) => (x < 200 ? RED : BLUE));
const right = { rect: { x: 200, y: 0, w: 200, h: 200 }, turn: 0 } as const;

beforeEach(async () => {
	vi.resetAllMocks();
	scans.findScan.mockResolvedValue(await scanOfFile(spread, 'opening.bmp'));
});

const colourOf = async (data: string) => {
	const { pixelsOf } = await import('./pictures.ts');
	const { data: pixels } = await pixelsOf(new Blob([Buffer.from(data, 'base64')]));
	return [...pixels.subarray(0, 3)];
};

it('is the page’s part of the scan, or all of it', async () => {
	const page = await pieceOf({ source: 'opening.bmp', part: right, offset: 0 }, ['/letters']);
	expect(scans.findScan).toHaveBeenCalledWith({ source: 'opening.bmp' }, ['/letters']);
	expect(page).toMatchObject({ mimeType: 'image/jpeg', width: 200, height: 200 });
	expect(page.next).toBeUndefined();
	const [red, , blue] = await colourOf(page.data);
	expect(blue! - red!).toBeGreaterThan(150);
	const whole = await pieceOf({ source: 'opening.bmp', offset: 0 }, []);
	expect(whole).toMatchObject({ width: 400, height: 200 });
});

it('is turned as the page was', async () => {
	const part = { rect: { x: 0, y: 0, w: 400, h: 200 }, turn: 90 } as const;
	const page = await pieceOf({ source: 'opening.bmp', part, offset: 0 }, []);
	expect(page).toMatchObject({ width: 200, height: 400 });
});

it('comes in pieces that make one file, from a picture that is made once', async () => {
	// Green noise: a JPEG of it is large.
	const noise = pictureOf(1400, 1400, (x, y) => [
		(x * y * 7919) % 256,
		GREEN[1],
		(x * 31 + y * 17) % 256,
	]);
	scans.findScan.mockResolvedValue(await scanOfFile(noise, 'noise.bmp'));
	const made = vi.spyOn(pictures, 'smaller');
	let written = '';
	let count = 0;
	for (let offset: number | undefined = 0; offset !== undefined; count++) {
		const piece = await pieceOf({ source: 'noise.bmp', offset }, []);
		written += piece.data;
		offset = piece.next;
	}
	expect(count).toBeGreaterThan(1);
	expect(made).toHaveBeenCalledOnce();
	const whole = new Blob([Buffer.from(written, 'base64')]);
	expect(await pictures.sizeOf(whole)).toEqual({ width: 1400, height: 1400 });
	expect(Buffer.from(written, 'base64').toString('base64')).toBe(written);
	expect(Buffer.from(written, 'base64').subarray(-2)).toEqual(Buffer.from([0xff, 0xd9]));
});

it('is no larger than is worth looking at', async () => {
	const large = pictureOf(3200, 100, () => BLUE);
	scans.findScan.mockResolvedValue(await scanOfFile(large, 'large.bmp'));
	expect(await pieceOf({ source: 'large.bmp', offset: 0 }, [])).toMatchObject({
		width: 3000,
		height: 94,
	});
});

it.each([
	{ x: -1, y: 0, w: 10, h: 10 },
	{ x: 0, y: -1, w: 10, h: 10 },
	{ x: 391, y: 0, w: 10, h: 10 },
	{ x: 0, y: 191, w: 10, h: 10 },
	{ x: 0, y: 0, w: 0, h: 10 },
	{ x: 0, y: 0, w: 10, h: 0 },
])('is refused for a part that is not on the scan: %o', async (rect) => {
	const wanted = { source: 'opening.bmp', part: { rect, turn: 0 as const }, offset: 0 };
	await expect(pieceOf(wanted, [])).rejects.toThrow('400 × 200');
});

it('is asked for anew where it could not be had', async () => {
	scans.findScan.mockRejectedValueOnce(new Error('gone'));
	const wanted = { source: 'later.bmp', offset: 0 };
	await expect(pieceOf(wanted, [])).rejects.toThrow('gone');
	expect(await pieceOf(wanted, [])).toMatchObject({ width: 400 });
});
