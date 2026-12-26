import { flushSync } from 'svelte';
import type { CallToolResult } from '@modelcontextprotocol/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { opening } from '../src/reading.fixtures.ts';
import { PIECE, type Reading } from '../src/wire.ts';
import { PagePictures, resized } from './page-pictures.svelte.ts';
import type { Tools } from './session.svelte.ts';

const pictures = vi.hoisted(() => ({
	cut: vi.fn<(picture: { address: string }, part: unknown) => Promise<string>>(),
	fetched: vi.fn<(address: string, signal: AbortSignal) => Promise<string>>(),
}));
vi.mock('./pictures.ts', async (original) => ({
	...(await original<typeof import('./pictures.ts')>()),
	...pictures,
}));
const ink = vi.hoisted(() => ({
	grayOf: vi.fn<(picture: Blob) => Promise<unknown>>(),
	placeInTurn:
		vi.fn<
			(
				gray: unknown,
				lines: { words: string[]; near?: unknown }[],
				pause: () => Promise<void>,
			) => Promise<unknown>
		>(),
}));
vi.mock('@ra-atr/reading', async (original) => ({
	...(await original<typeof import('@ra-atr/reading')>()),
	...ink,
}));

const call = vi.fn<Tools['call']>();
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';
const [left, right] = opening.pages;

beforeEach(() => {
	vi.resetAllMocks();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	pictures.fetched.mockResolvedValue(JPEG);
	pictures.cut.mockResolvedValue(JPEG);
	ink.placeInTurn.mockImplementation(async (_, lines) =>
		lines.map(({ words }) => words.map(() => null)),
	);
});

const piece = (data: string, next?: number): CallToolResult => ({
	content: [],
	_meta: { [PIECE]: { mimeType: 'image/jpeg', width: 150, height: 200, data, next } },
});
/** Read by a server that did not say where the picture is. */
const ofFolder: Reading = {
	...opening,
	pages: [{ ...left!, picture: undefined }],
};

describe('the picture of a page', () => {
	it('is the archive’s own, where the chat lets the app ask it', async () => {
		const held = new PagePictures(opening, undefined, { call });
		expect(held.address(0)).toBe('');
		const load = held.load(0);
		expect(held.load(0)).toBe(load);
		await load;
		await held.load(0);
		expect(pictures.fetched).toHaveBeenCalledExactlyOnceWith(left!.picture, expect.anything());
		expect(held.address(0)).toBe(JPEG);
		expect(held.address(1)).toBe('');
		expect(call).not.toHaveBeenCalled();
	});

	it('comes from the server in pieces, where the chat does not', async () => {
		pictures.fetched.mockRejectedValue(new TypeError('Failed to fetch'));
		call.mockResolvedValueOnce(piece('/9j/', 480_000)).mockResolvedValueOnce(piece('4AAQ'));
		const held = new PagePictures(opening, undefined, { call });
		await held.load(0);
		expect(held.address(0)).toBe(JPEG);
		expect(call.mock.calls.map(([name, args]) => [name, args])).toEqual(
			[0, 480_000].map((offset) => [
				'page_picture',
				{ source: 'A0065848_00010', part: left!.part, offset },
			]),
		);
		// Half as large as the page that was read: so are its places.
		expect(held.page(0).imageSize).toEqual({ width: 150, height: 200 });
		expect(held.page(0).groups[0]!.rect).toEqual({ x: 10, y: 5, w: 100, h: 15 });
	});

	it('comes from the server too, where nobody else has it', async () => {
		call.mockResolvedValue(piece('/9j/4AAQ'));
		const held = new PagePictures(ofFolder, undefined, { call });
		await held.load(0);
		expect(held.address(0)).toBe(JPEG);
		expect(pictures.fetched).not.toHaveBeenCalled();
	});

	it('is the person’s own, or the part of it that is the page', async () => {
		const own = { name: 'letter.jpg', address: 'data:image/jpeg;base64,own' };
		const held = new PagePictures(
			{ ...opening, pages: [left!, { ...right!, part: undefined }] },
			own,
			{ call },
		);
		await Promise.all([held.load(0), held.load(1)]);
		expect([held.address(0), held.address(1)]).toEqual([JPEG, own.address]);
		expect(pictures.cut).toHaveBeenCalledExactlyOnceWith(own, left!.part);
		expect(pictures.fetched).not.toHaveBeenCalled();
	});

	it('is said to be missing, and asked for again only when somebody asks', async () => {
		call.mockResolvedValueOnce({ content: [{ type: 'text', text: 'gone' }], isError: true });
		const held = new PagePictures(ofFolder, undefined, { call });
		let runs = 0;
		const stop = $effect.root(() => {
			$effect(() => {
				runs++;
				void held.load(0);
			});
		});
		flushSync();
		await vi.waitUntil(() => held.hasFailed(0));
		flushSync();
		expect([runs, call.mock.calls.length]).toEqual([1, 1]);
		call.mockResolvedValueOnce(piece('/9j/4AAQ'));
		const again = held.load(0);
		expect(held.hasFailed(0)).toBe(false);
		await again;
		expect(held.address(0)).toBe(JPEG);
		stop();
	});

	it('is not missed by who has left', async () => {
		pictures.fetched.mockImplementation(async (_, signal) => {
			await Promise.resolve();
			throw signal.reason ?? new Error('not stopped');
		});
		call.mockImplementation(async (_name, _args, signal) => {
			throw signal.reason ?? new Error('not stopped');
		});
		const held = new PagePictures(opening, undefined, { call });
		const load = held.load(0);
		held.close();
		await load;
		expect(held.hasFailed(0)).toBe(false);
	});
});

describe('the words of a page', () => {
	const at = (x: number) => ({ x, y: 14, w: 60, h: 16 });

	it('are laid on its ink once its picture is there', async () => {
		ink.placeInTurn.mockResolvedValue([[at(24), null]]);
		const held = new PagePictures(opening, undefined, { call });
		expect(held.page(0).lines[0]!.placed).toBeUndefined();
		await held.load(0);
		// Only of the first line does anybody know about where its words are.
		expect(ink.placeInTurn.mock.calls[0]![1]).toMatchObject([
			{ words: ['Anno', '1688'], near: [{ x: 22 }, { x: 120 }] },
		]);
		const [first, second] = held.page(0).lines;
		expect(first).toMatchObject({ placed: true, text: 'Anno 1688' });
		expect(first!.words!.map(({ text, certainty, bbox }) => [text, certainty, bbox.x])).toEqual([
			['Anno', 0.9, 24],
			['1688', 1, 0],
		]);
		expect(second!.placed).toBeUndefined();
		// What files are made of stays as it was read.
		expect(held.pages[0]!.lines[0]!.placed).toBeUndefined();
	});

	it('are looked for on the picture that is there, however large it is', async () => {
		pictures.fetched.mockRejectedValue(new TypeError('Failed to fetch'));
		call.mockResolvedValueOnce(piece('/9j/4AAQ'));
		const held = new PagePictures(opening, undefined, { call });
		await held.load(0);
		expect(ink.placeInTurn.mock.calls[0]![1]).toMatchObject([{ near: [{ x: 11 }, { x: 60 }] }]);
	});

	it('are looked for with pauses, and no longer once the page is gone', async () => {
		const held = new PagePictures(opening, undefined, { call });
		const steps: string[] = [];
		ink.placeInTurn.mockImplementation(async (_, __, pause) => {
			await pause();
			steps.push('one');
			held.close();
			await pause();
			steps.push('two');
		});
		await held.load(0);
		expect(steps).toEqual(['one']);
		expect(console.warn).not.toHaveBeenCalled();
	});

	it('are not looked for where nobody knows about where they are', async () => {
		const held = new PagePictures(opening, undefined, { call });
		await held.load(1);
		expect(held.address(1)).toBe('');
		pictures.cut.mockResolvedValue(JPEG);
		const own = new PagePictures(opening, { name: 'a.jpg', address: JPEG }, { call });
		await own.load(1);
		expect(own.address(1)).toBe(JPEG);
		expect(ink.grayOf).not.toHaveBeenCalled();
	});

	it('may stay where they are: the page is there to be read', async () => {
		ink.grayOf.mockRejectedValue(new Error('no canvas'));
		const held = new PagePictures(opening, undefined, { call });
		await held.load(0);
		expect([held.address(0), held.hasFailed(0)]).toEqual([JPEG, false]);
		expect(held.page(0)).toBe(held.pages[0]);
	});
});

it('cuts a part of the page out of its picture, no larger than a model needs it', async () => {
	const held = new PagePictures(opening, undefined, { call });
	const rect = { x: 10, y: 10, w: 100, h: 20 };
	expect(await held.part(0, rect)).toBeNull();
	await held.load(0);
	expect(await held.part(0, rect)).toEqual({ mimeType: 'image/jpeg', data: '/9j/4AAQ' });
	expect(pictures.cut).toHaveBeenCalledExactlyOnceWith({ address: JPEG }, { rect, turn: 0 }, 1500);
});

describe('a file of the pages', () => {
	it('needs no pictures where it is text', async () => {
		const held = new PagePictures(opening, undefined, { call });
		const file = await held.file('txt', 'Domböcker');
		expect(file.name).toBe('Domböcker.txt');
		expect(new TextDecoder().decode(file.bytes)).toContain('Commendera, swarade han');
		expect(pictures.fetched).not.toHaveBeenCalled();
	});

	it('lies on them where it is a PDF, also without the one that cannot be had', async () => {
		pictures.fetched.mockImplementation(async (address) => {
			if (address === left!.picture) return JPEG;
			throw new TypeError('Failed to fetch');
		});
		call.mockRejectedValue(new Error('gone'));
		const held = new PagePictures(opening, undefined, { call });
		const file = await held.file('pdf', 'Domböcker');
		const written = new TextDecoder('latin1').decode(file.bytes);
		expect(written.match(/\/DCTDecode/g)).toHaveLength(1);
		expect(written).toContain('/Width 300 /Height 400');
		expect(written).toContain('\xff\xd8\xff\xe0\x00\x10');
		expect(written.match(/\/Type \/Page\b/g)).toHaveLength(2);
	});
});

it('leaves a page as it is on a picture as large as the one that was read', () => {
	const page = new PagePictures(opening, undefined, { call }).pages[0]!;
	expect(resized(page, 1)).toBe(page);
});

it('moves every place of a page to a picture of another size', () => {
	const box = { x: 10, y: 20, w: 30, h: 40, confidence: 0.9 };
	const polygon = [
		{ x: 10, y: 20 },
		{ x: 40, y: 60 },
	];
	const [page] = new PagePictures(opening, undefined, { call }).pages;
	const line = { ...page!.lines[0]!, bbox: { ...box, polygon } };
	const { lines } = resized({ ...page!, lines: [line, { ...line, bbox: box }] }, 2);
	const twice = { x: 20, y: 40, w: 60, h: 80, confidence: 0.9 };
	const polygonTwice = [
		{ x: 20, y: 40 },
		{ x: 80, y: 120 },
	];
	expect(lines[0]!.bbox).toEqual({ ...twice, polygon: polygonTwice });
	expect(lines[1]!.bbox).toEqual(twice);
});

it('moves its words too, and where the model looked for them', () => {
	const page = new PagePictures(opening, undefined, { call }).pages[0]!;
	const [word] = resized(page, 2).lines[0]!.words!;
	expect(word).toEqual({
		text: 'Anno',
		certainty: 0.9,
		bbox: { x: 44, y: 24, w: 160, h: 40 },
		looked: { spot: [32, 16], at: new Float32Array([60, 40, 0.75, 120, 40, 0.25]) },
	});
});
