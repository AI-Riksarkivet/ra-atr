import { beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '@ra-atr/document';
import type { Finding } from '@ra-atr/reading';
import { edits } from '#lib/library/edits.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { jpeg } from '#lib/transcriptions/fixtures.ts';
import type { ImageDocument, Size } from '#lib/types.ts';
import { pageFinder } from './page-finder.ts';
import { PATIENCE, scans } from './scans.svelte.ts';
import { tallyOf } from './tally.ts';

const size = { width: 2000, height: 1000 };
const opening: Finding = { kind: 'two', opening: 0.98, fold: 0.5, turns: [0, 0] };
const single: Finding = { kind: 'one', opening: 0.01, fold: 0.5, turns: [0] };

/** What the networks say of each scan, which are asked in this order, and the size of its small picture. */
const { found, asked, opened, small } = vi.hoisted(() => ({
	found: new Map<string, unknown>(),
	asked: [] as string[],
	opened: { page: undefined as unknown },
	small: { size: { width: 400, height: 200 } as Size },
}));
vi.mock('./page-finder.ts', () => ({
	pageFinder: {
		async find(picture: Blob) {
			const id = await picture.text();
			asked.push(id);
			return found.get(id) ?? null;
		},
	},
}));
vi.mock('#lib/opened.ts', () => ({ opened }));
vi.mock('#lib/library/pictures.ts', async (original) => ({
	...(await original<object>()),
	sizeOf: async () => small.size,
}));

/** Nothing takes too long. */
const inTime = new AbortController().signal;

let volume: Volume;
const ids = () => volume.pages.map(({ id }) => id.replace('R1/', ''));
const page = (n: number) => volume.pages.find(({ pageNumber }) => pageNumber === n)!;

function write(on: ImageDocument): void {
	const bbox = { x: 100, y: 100, w: 400, h: 40, confidence: 1 };
	on.lines = [{ id: 0, bbox, text: 'text', confidence: 1, complete: true }];
	on.groups = [{ id: 'group-1', name: 'text', lineIds: [0], collapsed: false }];
}

beforeEach(() => {
	library.remove('R1');
	vi.restoreAllMocks();
	vi.spyOn(library, 'smallPicture').mockImplementation(async ({ id }) => new Blob([id]));
	found.clear();
	asked.length = 0;
	opened.page = undefined;
	small.size = { width: 400, height: 200 };
	scans.automatic = { cut: true, turn: true, skip: false };
	const pages = [1, 2, 3, 4].map((number) => ({ number, size }));
	volume = library.addArchive({ id: 'R1', title: 'Volume', pages });
	for (const { id } of volume.pages) found.set(id, single);
	found.set('R1/2', opening);
});

describe('a letter of the archive’s register of medieval ones', () => {
	const letter = (name: string) => {
		const address = `https://lbiiif.riksarkivet.se/${name}/manifest`;
		const pages = [{ number: 1, size, image: 'https://lbiiif.riksarkivet.se/1' }];
		return library.addLibrary({ title: 'Letter', address, pages } as never);
	};
	const cover: Finding = { kind: 'card', opening: 0.04, fold: 0.5, turns: [0], empty: [false] };

	it('is one sheet, whatever it looks like: it is read, and not cut', async () => {
		scans.automatic = { cut: true, turn: true, skip: true };
		for (const [name, seen] of [
			['sdhk!1', cover],
			['sdhk!2', opening],
		] as const) {
			const { pages } = letter(name);
			found.set(pages[0].id, seen);
			await scans.see(pages[0]);
			expect([pages.length, pages[0].finding?.kind]).toEqual([1, 'one']);
			expect(scans.leftOutAs(pages[0])).toBe(null);
		}
	});

	it('has an empty back, which is left out', async () => {
		scans.automatic = { cut: true, turn: true, skip: true };
		const { pages } = letter('sdhk!3');
		found.set(pages[0].id, { ...cover, empty: [true] });
		await scans.see(pages[0]);
		expect(scans.leftOutAs(pages[0])).toBe('empty');
	});

	it('is told by its address: in another volume a cover stays one', async () => {
		scans.automatic = { cut: true, turn: true, skip: true };
		const { pages } = letter('arkis!R1');
		found.set(pages[0].id, cover);
		await scans.see(pages[0]);
		expect(scans.leftOutAs(pages[0])).toBe('cover');
	});
});

describe('an opening', () => {
	it('becomes its two pages when it comes into view, and a single page stays as it is', async () => {
		await Promise.all(volume.pages.map((each) => scans.see(each)));
		expect(ids()).toEqual(['1', '2', '2-right', '3', '4']);
		expect(page(2).imageSize).toEqual({ width: 1000, height: 1000 });
		expect(edits.canUndo(page(2))).toBe(false);
	});

	it('stays as it is while the person has it open, until it is read', async () => {
		opened.page = Object.assign(page(2), { imageUrl: 'blob:' });
		await scans.see(page(2));
		expect(ids()).toEqual(['1', '2', '3', '4']);
		expect(scans.offered(page(2))).toMatchObject({ as: 'pages', at: 0.5 });
		await scans.settle(page(2), inTime);
		expect(ids()).toEqual(['1', '2', '2-right', '3', '4']);
	});

	it('that has been read stays as it is until it is read again', async () => {
		write(page(2));
		await scans.see(page(2));
		expect(ids()).toEqual(['1', '2', '3', '4']);
		await scans.settle(page(2), inTime);
		expect(ids()).toEqual(['1', '2', '2-right', '3', '4']);
	});

	it('that has been read is not cut by a link to its right page', async () => {
		write(page(2));
		await scans.open(page(2), '2-right');
		expect(ids()).toEqual(['1', '2', '3', '4']);
	});

	it('is read uncut when it takes too long to look at it, and can be cut afterwards', async () => {
		const small = Promise.withResolvers<Blob>();
		vi.spyOn(library, 'smallPicture').mockReturnValueOnce(small.promise);
		const tooLong = new AbortController();
		const settled = scans.settle(page(2), tooLong.signal);
		tooLong.abort();
		await settled;
		write(page(2));
		small.resolve(new Blob(['R1/2']));
		await vi.waitUntil(() => page(2).finding);
		expect(ids()).toEqual(['1', '2', '3', '4']);
		expect(scans.offered(page(2))).toMatchObject({ as: 'pages', at: 0.5 });
	});

	it('is waited for longer where the address asks for its right page', async () => {
		vi.useFakeTimers();
		try {
			const small = Promise.withResolvers<Blob>();
			vi.spyOn(library, 'smallPicture').mockReturnValueOnce(small.promise);
			const opened: string[] = [];
			void scans.open(page(2), '2').then(() => opened.push('2'));
			void scans.open(page(2), '2-right').then(() => opened.push('2-right'));
			await vi.advanceTimersByTimeAsync(2 * PATIENCE);
			expect(opened).toEqual(['2']);
			small.resolve(new Blob(['R1/2']));
			await vi.waitUntil(() => opened.length > 1);
			expect(ids()).toEqual(['1', '2', '2-right', '3', '4']);
		} finally {
			vi.useRealTimers();
		}
	});

	it('that a person has put together stays so', async () => {
		await scans.see(page(2));
		edits.arrange(page(2), []);
		await scans.settle(page(2), inTime);
		expect(ids()).toEqual(['1', '2', '3', '4']);
		expect(scans.offered(page(2))).toBeNull();
	});

	it('that a person arranges while it is measured stays as they have it', async () => {
		const late = Promise.withResolvers<Blob>();
		const picture = new Blob(['R1/2']);
		vi.spyOn(library, 'smallPicture')
			.mockResolvedValueOnce(picture)
			.mockReturnValueOnce(late.promise);
		const seen = scans.see(page(2));
		await vi.waitUntil(() => page(2).finding);
		edits.arrange(page(2), partsOf({ as: 'pages', turn: 0, at: 0.3 }, size));
		late.resolve(picture);
		await seen;
		expect(page(2).part?.rect.w).toBe(600);
	});

	it('that a person has cut, or has before them, is not put together with the others', async () => {
		found.set('R1/3', opening);
		await Promise.all(volume.pages.map((each) => scans.see(each)));
		edits.arrange(page(2), partsOf({ as: 'pages', turn: 0, at: 0.3 }, size));
		opened.page = Object.assign(page(3), { imageUrl: 'blob:' });
		scans.automatic = { cut: false, turn: true, skip: false };
		expect(ids()).toEqual(['1', '2', '2-right', '3', '3-right', '4']);
	});

	it('is not made anew by a switch that is not about it', async () => {
		await scans.see(page(2));
		const arrange = vi.spyOn(edits, 'arrange');
		scans.automatic = { cut: true, turn: false, skip: true };
		expect(arrange).not.toHaveBeenCalled();
	});

	it('is put together when openings are not to be cut, and cut again when they are', async () => {
		found.set('R1/3', opening);
		await Promise.all(volume.pages.map((each) => scans.see(each)));
		write(page(3));
		scans.automatic = { cut: false, turn: true, skip: false };
		// The one with text on it is left as it was read.
		expect(ids()).toEqual(['1', '2', '3', '3-right', '4']);
		await scans.see(page(2));
		expect(ids()).toEqual(['1', '2', '3', '3-right', '4']);
	});
});

it('a page that lies on its side is put upright', async () => {
	found.set('R1/1', { ...single, turns: [90] });
	await scans.see(page(1));
	expect(page(1)).toMatchObject({ part: { turn: 90 }, imageSize: { width: 1000, height: 2000 } });
	scans.automatic = { cut: true, turn: false, skip: false };
	expect(page(1).part).toBeUndefined();
});

describe('scans that are asked for while another one is looked at', () => {
	it('are looked at once each, first the one that is waited for, then the one that came last', async () => {
		const [first, second, third, fourth] = volume.pages;
		const seen = [
			scans.see(first),
			scans.see(second),
			scans.see(third, 'awaited'),
			// It has come into view as well.
			scans.see(third),
			scans.see(fourth),
		];
		await Promise.all([...seen, scans.see(first)]);
		expect(asked).toEqual(['R1/1', 'R1/3', 'R1/4', 'R1/2']);
	});

	it('come next when they come into view again', async () => {
		await Promise.all([1, 2, 3, 4, 2].map((n) => scans.see(page(n))));
		expect(asked).toEqual(['R1/1', 'R1/2', 'R1/4', 'R1/3']);
	});
});

it('what was found out is kept for the next visit', async () => {
	const keep = vi.spyOn(library, 'keepFound');
	await scans.look(page(1));
	expect(keep).toHaveBeenCalledExactlyOnceWith(page(1));
});

it('a scan is cut also where it is opened before anything is known of its file', async () => {
	const opened = library.addFiles([{ file: new File([jpeg(2000, 1000)], 'a.jpg'), pages: 1 }]);
	const [scan] = opened.pages;
	found.set(scan.id, opening);
	expect(scan.imageSize).toBeUndefined();
	await scans.see(scan, 'awaited');
	expect(opened.pages.map(({ part, imageSize }) => [part?.side, imageSize])).toEqual([
		['left', { width: 1000, height: 1000 }],
		['right', { width: 1000, height: 1000 }],
	]);
	library.remove(opened.id);
});

describe('a volume that is on this computer', () => {
	beforeEach(() => {
		// The small picture of this one is not made yet.
		page(4).thumbUrl = undefined;
	});

	it('is looked at from its first scan on, what comes into view meanwhile before the rest', async () => {
		page(4).thumbUrl = 'blob:';
		scans.seeAhead(volume);
		scans.seeAhead(volume);
		expect(scans.waitingIn(volume)).toBe(4);
		expect(scans.waitingIn({ ...volume, id: 'R2' })).toBe(0);
		void scans.see(page(3));
		await vi.waitUntil(() => scans.waitingIn(volume) === 0);
		expect(asked).toEqual(['R1/1', 'R1/3', 'R1/2', 'R1/4']);
		expect(ids()).toEqual(['1', '2', '2-right', '3', '4']);
	});

	it('is not asked about again where nothing is left to do', async () => {
		// Nothing can be found out about this one.
		found.delete('R1/3');
		scans.seeAhead(volume);
		await vi.waitUntil(() => scans.waitingIn(volume) === 0);
		expect(asked).toEqual(['R1/1', 'R1/2', 'R1/3']);
		const see = vi.spyOn(scans, 'see');
		scans.seeAhead(volume);
		expect(see).not.toHaveBeenCalled();
		scans.automatic = { cut: false, turn: true, skip: false };
		expect(ids()).toEqual(['1', '2', '3', '4']);
		scans.automatic = { cut: true, turn: true, skip: false };
		scans.seeAhead(volume);
		expect(see.mock.calls.map(([{ id }]) => id)).toEqual(['R1/2']);
		await vi.waitUntil(() => volume.pages.length > 4);
	});

	it('is let go of when it is closed', async () => {
		scans.seeAhead(volume);
		library.remove('R1');
		await vi.waitUntil(() => scans.waitingIn(volume) === 0);
		expect(asked).toEqual(['R1/1']);
	});

	it('is left as it is when nothing is to be done unasked', () => {
		scans.automatic = { cut: false, turn: false, skip: false };
		scans.seeAhead(volume);
		expect([scans.isOn, scans.waitingIn(volume)]).toEqual([false, 0]);
	});
});

it('a scan that is cut while somebody else is about to is not measured by its half', async () => {
	const late = Promise.withResolvers<Blob>();
	const picture = new Blob(['R1/2']);
	vi.spyOn(library, 'smallPicture')
		.mockResolvedValueOnce(picture)
		.mockResolvedValueOnce(picture)
		.mockReturnValueOnce(late.promise);
	const whole = vi.spyOn(library, 'picture').mockResolvedValue(null);
	const [cuts, comesLate] = [scans.see(page(2)), scans.see(page(2))];
	await cuts;
	expect(ids()).toContain('2-right');
	late.resolve(picture);
	await comesLate;
	expect(whole).not.toHaveBeenCalled();
});

it('a volume says how many of its scans were cut and turned', async () => {
	found.set('R1/1', { ...single, turns: [90] });
	expect(tallyOf(volume.pages)).toEqual({ scans: 4, settled: 0, cut: 0, turned: 0 });
	await Promise.all([1, 2, 3].map((n) => scans.see(page(n))));
	expect(tallyOf(volume.pages)).toEqual({ scans: 4, settled: 3, cut: 1, turned: 1 });
	edits.arrange(page(4), partsOf({ as: 'pages', turn: 0, at: 0.4 }, size));
	expect(tallyOf(volume.pages)).toEqual({ scans: 4, settled: 4, cut: 2, turned: 1 });
});

describe('a cover or a card', () => {
	const leftOut = () => volume.pages.filter((each) => scans.leftOutAs(each)).map(({ id }) => id);

	beforeEach(async () => {
		found.set('R1/1', { ...single, kind: 'card' });
		scans.automatic = { cut: false, turn: false, skip: true };
		await Promise.all(volume.pages.map((each) => scans.see(each)));
	});

	it('is looked for even where scans are neither cut nor turned, and left out', () => {
		expect(leftOut()).toEqual(['R1/1']);
	});

	it('is read like any page when that is wanted', () => {
		scans.automatic = { cut: true, turn: true, skip: false };
		expect(leftOut()).toEqual([]);
	});

	it('is a page once a person has arranged it', () => {
		const to = { x: 0, y: 0, w: 0.5, h: 1 };
		edits.arrange(page(1), partsOf({ as: 'crop', turn: 0, to }, size));
		expect(leftOut()).toEqual([]);
	});
});

describe('a page with nothing on it', () => {
	const leftOut = () => volume.pages.flatMap((each) => scans.leftOutAs(each) ?? 'read');

	it('is left out, of an opening only the side that it is on', async () => {
		found.set('R1/1', { ...single, empty: [true] });
		found.set('R1/2', { ...opening, empty: [false, true] });
		scans.automatic = { cut: true, turn: true, skip: true };
		await Promise.all(volume.pages.map((each) => scans.see(each)));
		expect(ids()).toEqual(['1', '2', '2-right', '3', '4']);
		expect(leftOut()).toEqual(['empty', 'read', 'empty', 'read', 'read']);
		scans.automatic = { cut: true, turn: true, skip: false };
		expect(new Set(leftOut())).toEqual(new Set(['read']));
	});

	it('leaves out an opening that is not cut only where both its sides are empty', async () => {
		found.set('R1/1', { ...opening, empty: [true, true] });
		found.set('R1/2', { ...opening, empty: [true, false] });
		scans.automatic = { cut: false, turn: true, skip: true };
		await Promise.all(volume.pages.map((each) => scans.see(each)));
		expect(leftOut()).toEqual(['empty', 'read', 'read', 'read']);
	});
});

it('a volume that is removed and opened again is looked at again', async () => {
	await scans.see(page(2));
	library.remove('R1');
	volume = library.addArchive({ id: 'R1', title: 'Volume', pages: [{ number: 2, size }] });
	await scans.see(page(2));
	expect(ids()).toEqual(['2', '2-right']);
});

describe('one side of a scan that is asked for', () => {
	const called = async (typed: string, within = inTime) =>
		(await scans.pageCalled(typed, volume, within))?.id.replace('R1/', '');

	it('is there once the scan is made into its pages, also of the one that is open', async () => {
		expect(await called('2 right')).toBe('2-right');
		expect(await called('2')).toBe('2');
		library.remove('R1');
		volume = library.addArchive({ id: 'R1', title: 'Volume', pages: [{ number: 2, size }] });
		opened.page = Object.assign(page(2), { imageUrl: 'blob:' });
		await scans.see(page(2));
		expect(ids()).toEqual(['2']);
		expect(await called('2r')).toBe('2-right');
	});

	it('is none of a scan that turns out to be one page', async () => {
		expect(await called('3 right')).toBeUndefined();
		expect(asked).toEqual(['R1/3']);
	});

	it('is the whole of it where it takes too long, or a person wants it whole', async () => {
		const small = Promise.withResolvers<Blob>();
		vi.spyOn(library, 'smallPicture').mockReturnValueOnce(small.promise);
		expect(await called('2 right', AbortSignal.abort())).toBe('2');
		small.resolve(new Blob(['R1/2']));
		await scans.see(page(2));
		edits.arrange(page(2), []);
		expect(await called('2 right')).toBe('2');
	});

	it('is not looked for where a number is all there is, or a person has cut the scan', async () => {
		expect(await called(' 2 ')).toBe('2');
		edits.arrange(page(2), partsOf({ as: 'pages', turn: 0, at: 0.4 }, size));
		expect(await called('2 right')).toBe('2-right');
		expect(asked).toEqual([]);
	});
});

it('nothing is looked at when nothing is to be done unasked', async () => {
	scans.automatic = { cut: false, turn: false, skip: false };
	await scans.see(page(2));
	await scans.settle(page(2), inTime);
	expect(asked).toEqual([]);
});

it('a scan whose size the archive has wrong is measured before it is cut', async () => {
	small.size = { width: 200, height: 400 };
	const picture = vi.spyOn(library, 'picture').mockImplementation(async (of) => {
		of.imageSize = { width: 1000, height: 2000 };
		return new Blob();
	});
	await scans.see(page(2));
	expect(picture).toHaveBeenCalledOnce();
	expect(page(2).part).toMatchObject({ rect: { w: 500, h: 2000 }, scan: { width: 1000 } });
});

it('a scan whose picture cannot be had stays as it is, and is looked at once that comes', async () => {
	vi.spyOn(library, 'smallPicture').mockResolvedValueOnce(null);
	expect(await scans.settle(page(2), inTime)).toBe(false);
	expect(ids()).toEqual(['1', '2', '3', '4']);
	expect(page(2).finding).toBeUndefined();
	expect(await scans.settle(page(2), inTime)).toBe(true);
	expect(ids()).toEqual(['1', '2', '2-right', '3', '4']);
});

it('a scan is done with where nothing is found out about it, or that takes too long', async () => {
	found.delete('R1/2');
	expect(await scans.settle(page(2), inTime)).toBe(true);
	expect(await scans.settle(page(2), inTime)).toBe(true);
	expect(asked).toEqual(['R1/2']);
	const late = new AbortController();
	const { promise, resolve } = Promise.withResolvers<null>();
	vi.spyOn(pageFinder, 'find').mockReturnValueOnce(promise);
	const settled = scans.settle(page(3), late.signal);
	await vi.waitUntil(() => vi.mocked(pageFinder.find).mock.calls.length > 0);
	late.abort();
	expect(await settled).toBe(true);
	resolve(null);
});

it('a scan that was looked at in another visit is cut without being looked at again', async () => {
	page(2).finding = opening;
	expect(await scans.settle(page(2), inTime)).toBe(true);
	expect(ids()).toEqual(['1', '2', '2-right', '3', '4']);
	expect(asked).toEqual([]);
	// And one whose volume was closed meanwhile is done with.
	const gone = page(3);
	library.remove('R1');
	expect(await scans.settle(gone, inTime)).toBe(true);
	expect(asked).toEqual([]);
});

it('a scan that cannot be measured is cut once it can', async () => {
	const { promise, resolve } = Promise.withResolvers<null>();
	const missing = vi.spyOn(library, 'picture').mockResolvedValueOnce(null);
	small.size = { width: 200, height: 200 };
	expect(await scans.settle(page(2), inTime)).toBe(false);
	expect([missing.mock.calls.length, page(2).finding]).toEqual([1, opening]);
	// The same where it takes too long.
	missing.mockReturnValueOnce(promise);
	const late = new AbortController();
	const settled = scans.settle(page(2), late.signal);
	await vi.waitUntil(() => missing.mock.calls.length === 2);
	late.abort();
	expect(await settled).toBe(false);
	resolve(null);
	expect(ids()).toEqual(['1', '2', '3', '4']);
	small.size = { width: 400, height: 200 };
	expect(await scans.settle(page(2), inTime)).toBe(true);
	expect(ids()).toEqual(['1', '2', '2-right', '3', '4']);
	expect(asked).toEqual(['R1/2']);
});

it('a scan is to be looked at once more where its picture has not come in time', async () => {
	const { promise, resolve } = Promise.withResolvers<Blob>();
	vi.spyOn(library, 'smallPicture').mockReturnValueOnce(promise);
	const late = new AbortController();
	const settled = [page(2), page(3)].map((each) => scans.settle(each, late.signal));
	late.abort();
	expect(await Promise.all(settled)).toEqual([false, false]);
	expect(ids()).toEqual(['1', '2', '3', '4']);
	resolve(new Blob(['R1/2']));
	expect(await scans.settle(page(2), inTime)).toBe(true);
	expect(ids()).toEqual(['1', '2', '2-right', '3', '4']);
});
