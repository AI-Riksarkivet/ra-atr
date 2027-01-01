import { beforeEach, expect, it, vi } from 'vitest';
import { EndpointError } from '@ra-atr/reading';
import type { ImageDocument } from '#lib/types.ts';
import type { PictureAnswer, PictureAsk } from './picture-look.svelte.ts';
import type { VolumePicture } from './volume-pictures.ts';

type Row = Int8Array<ArrayBuffer>;
const shelf = vi.hoisted(() => new Map<string, { text: string; row: Int8Array<ArrayBuffer> }[]>());
vi.mock('#lib/library/library.svelte.ts', () => ({
	library: {
		meaningOf: async ({ id }: ImageDocument, of: string) => shelf.get(`${id} ${of}`) ?? [],
		keepMeaning: ({ id }: ImageDocument, all: { text: string; row: Row }[], of: string) =>
			void shelf.set(`${id} ${of}`, all),
	},
}));
const served = vi.hoisted(() => ({
	rowFrom: vi.fn<(server: unknown, picture: Blob) => Promise<Int8Array<ArrayBuffer>>>(),
	rowOfWords: vi.fn<(server: unknown, words: string) => Promise<Int8Array<ArrayBuffer>>>(),
	pictureServer: { server: null as object | null, trouble: null as string | null },
}));
vi.mock('@ra-atr/reading', async (original) => ({
	...(await original<object>()),
	rowFrom: served.rowFrom,
	rowOfWords: served.rowOfWords,
}));
vi.mock('#lib/engine/picture-server.svelte.ts', () => ({ pictureServer: served.pictureServer }));
const { PictureLikeness } = await import('./picture-likeness.svelte.ts');

const pages = new Map<string, ImageDocument>();
const picture = (id: string, pageId = id): VolumePicture => {
	const page = pages.get(pageId) ?? ({ id: pageId } as ImageDocument);
	pages.set(pageId, page);
	const rect = { x: 0, y: 0, w: 10, h: 10 };
	return { id, page, group: { id } as VolumePicture['group'], rect, kind: 'picture' };
};
const cut = ({ id }: VolumePicture) => Promise.resolve<Blob | null>(new Blob([id]));
const idsOf = (pictures: readonly VolumePicture[]) => pictures.map(({ id }) => id);

/** A model that has these rows for the pictures, in the order in which it is asked; none for more than that. */
function withRows(...rows: number[][]) {
	const asked: string[] = [];
	const start = vi.fn(() => {
		const worker = {
			onmessage: null as ((e: { data: PictureAnswer<Row> }) => void) | null,
			terminate: () => {},
			postMessage(ask: PictureAsk) {
				const { id } = ask;
				const row = rows.shift();
				const what = 'words' in ask ? Promise.resolve(`“${ask.words}”`) : ask.picture.text();
				void what.then((text) => {
					asked.push(text);
					if (row) worker.onmessage?.({ data: { id, said: Int8Array.from(row) } });
				});
			},
		};
		return worker as unknown as Worker;
	});
	return { all: new PictureLikeness(start), asked, start };
}

beforeEach(() => {
	shelf.clear();
	Object.assign(served.pictureServer, { server: null, trouble: null });
});

it('puts the one that was asked for first, and the others by how like it they are', async () => {
	const pictures = ['a', 'b', 'c', 'd'].map((id) => picture(id));
	const { all, asked } = withRows([0, 100], [100, 0], [10, 100], [50, 60]);
	expect(all.sorted(pictures)).toBe(pictures);
	await all.find(pictures[2]!, pictures, cut);
	expect(asked).toEqual(['c', 'a', 'b', 'd']);
	expect(idsOf(all.sorted(pictures))).toEqual(['c', 'b', 'd', 'a']);
	expect(all.askedAmong(pictures)).toBe(pictures[2]);

	all.clear();
	expect(all.sorted(pictures)).toBe(pictures);
});

it('asks the model once about each picture, also on a later visit', async () => {
	const pictures = [picture('a', 'p'), picture('b', 'p'), picture('c')];
	const first = withRows([1, 0], [0, 1], [1, 1]);
	await first.all.find(pictures[0]!, pictures, cut);
	await first.all.find(pictures[1]!, pictures, cut);
	expect(first.start).toHaveBeenCalledOnce();

	const later = withRows();
	await later.all.find(pictures[0]!, pictures, cut);
	expect(later.start).not.toHaveBeenCalled();
	expect(idsOf(later.all.sorted(pictures))).toEqual(['a', 'c', 'b']);
});

it('sorts by what it has seen when it is stopped, and leaves the others behind', async () => {
	const pictures = ['a', 'b', 'c', 'd'].map((id) => picture(id));
	const { all, asked } = withRows([100, 0], [0, 100], [90, 10]);
	const finding = all.find(pictures[0]!, pictures, cut);
	await vi.waitFor(() => expect(asked).toHaveLength(4));
	all.stop();
	await finding;
	expect(idsOf(all.sorted(pictures))).toEqual(['a', 'c', 'b', 'd']);
});

it('is as if nobody had asked when it is stopped before it has seen the one that was asked for', async () => {
	const pictures = ['a', 'b'].map((id) => picture(id));
	const { all, asked } = withRows();
	const finding = all.find(pictures[0]!, pictures, cut);
	await vi.waitFor(() => expect(asked).toHaveLength(1));
	all.stop();
	await finding;
	expect(all.askedAmong(pictures)).toBeUndefined();
	expect(all.isUnseen).toBe(false);
});

it('takes the one that was asked for last while it looks', async () => {
	const pictures = ['a', 'b', 'c'].map((id) => picture(id));
	const { all, start } = withRows([100, 0], [0, 100], [10, 90]);
	const finding = all.find(pictures[0]!, pictures, cut);
	void all.find(pictures[1]!, pictures, cut);
	await finding;
	expect(start).toHaveBeenCalledOnce();
	expect(idsOf(all.sorted(pictures))).toEqual(['b', 'c', 'a']);
});

it('leaves the order as it was where the picture itself cannot be had', async () => {
	const pictures = ['a', 'b'].map((id) => picture(id));
	const { all } = withRows([1, 0]);
	await all.find(pictures[0]!, pictures, (one) =>
		one.id === 'a' ? Promise.resolve(null) : cut(one),
	);
	expect(all.sorted(pictures)).toBe(pictures);
	expect(all.isUnseen).toBe(true);
});

it('has nothing to say before it looks, and then says how far it has come', async () => {
	const pictures = ['a', 'b'].map((id) => picture(id));
	const { all, asked } = withRows([1, 0]);
	const finding = all.find(pictures[0]!, pictures, cut);
	expect(all.hasNews).toBe(false);
	await vi.waitFor(() => expect(asked).toHaveLength(2));
	expect(all.hasNews).toBe(true);
	expect(all.isSorted).toBe(false);
	all.stop();
	await finding;
	expect([all.hasNews, all.isSorted]).toEqual([true, true]);
	all.clear();
	expect(all.hasNews).toBe(false);
});

it('leaves the pictures of another volume alone', async () => {
	const pictures = ['a', 'b'].map((id) => picture(id));
	const { all } = withRows([1, 0], [0, 1]);
	await all.find(pictures[1]!, pictures, cut);
	const others = [picture('x'), picture('y')];
	expect(all.sorted(others)).toBe(others);
	expect(all.askedAmong(others)).toBeUndefined();
});

it('has a server look where one is connected, and mixes its rows with no others', async () => {
	const pictures = ['a', 'b', 'c'].map((id) => picture(id));
	const { all, start } = withRows([100, 0], [90, 10], [0, 100]);
	await all.find(pictures[0]!, pictures, cut);
	expect(idsOf(all.sorted(pictures))).toEqual(['a', 'b', 'c']);

	served.pictureServer.server = { address: 'localhost:8001', model: 'it' };
	const rows: Record<string, number[]> = { a: [1, 0], b: [0, 1], c: [1, 1] };
	served.rowFrom.mockImplementation(async (_, blob) => Int8Array.from(rows[await blob.text()]!));
	await all.find(pictures[0]!, pictures, cut);
	expect(start).toHaveBeenCalledOnce();
	expect(idsOf(all.sorted(pictures))).toEqual(['a', 'c', 'b']);
	expect([...shelf.keys()].toSorted()).toEqual(
		['a', 'b', 'c'].flatMap((id) => [`${id} pictures`, `${id} served pictures`]),
	);
});

it('says so when the server fails, and downloads no model in its place', async () => {
	const pictures = ['a', 'b'].map((id) => picture(id));
	const { all, start } = withRows([1, 0], [0, 1]);
	served.pictureServer.server = { address: 'localhost:8001', model: 'it' };
	served.rowFrom.mockRejectedValue(new EndpointError('unreachable'));
	await all.find(pictures[0]!, pictures, cut);
	expect([all.failed, served.pictureServer.trouble]).toEqual([true, 'unreachable']);
	expect(start).not.toHaveBeenCalled();
	expect(all.sorted(pictures)).toBe(pictures);
});

it('puts the pictures first that show what was written, and looks at each once', async () => {
	const pictures = ['a', 'b', 'c'].map((id) => picture(id));
	const { all, asked, start } = withRows([0, 100], [100, 0], [10, 100], [50, 60], [100, 1]);
	await all.find('a ship', pictures, cut);
	expect(asked).toEqual(['“a ship”', 'a', 'b', 'c']);
	expect(idsOf(all.sorted(pictures))).toEqual(['b', 'c', 'a']);
	expect(all.broughtTo(pictures)).toBe('a ship');
	expect(all.askedAmong(pictures)).toBeUndefined();
	const others = [picture('x')];
	expect([all.broughtTo(others), all.sorted(others)]).toEqual([null, others]);

	await all.find('a seal', pictures, cut);
	expect(asked.slice(4)).toEqual(['“a seal”']);
	expect(idsOf(all.sorted(pictures))).toEqual(['a', 'c', 'b']);
	await all.find('a ship', pictures, cut);
	expect(start).toHaveBeenCalledTimes(2);
	expect(idsOf(all.sorted(pictures))).toEqual(['b', 'c', 'a']);
});

it('looks for words that are written while it looks at the pictures', async () => {
	const pictures = ['a', 'b'].map((id) => picture(id));
	const { all, asked } = withRows([100, 0], [0, 100], [1, 100]);
	const finding = all.find(pictures[0]!, pictures, cut);
	void all.find('a map', pictures, cut);
	await finding;
	expect(asked).toEqual(['a', 'b', '“a map”']);
	expect(idsOf(all.sorted(pictures))).toEqual(['b', 'a']);
});

it('has a connected server say what the words are like', async () => {
	const pictures = ['a', 'b'].map((id) => picture(id));
	const { all, start } = withRows();
	served.pictureServer.server = { address: 'localhost:8001', model: 'it' };
	served.rowFrom.mockImplementation(async (_, blob) =>
		Int8Array.from((await blob.text()) === 'b' ? [0, 100] : [100, 0]),
	);
	served.rowOfWords.mockResolvedValue(Int8Array.from([0, 100]));
	await all.find('a map', pictures, cut);
	expect(idsOf(all.sorted(pictures))).toEqual(['b', 'a']);
	expect(start).not.toHaveBeenCalled();
});

it('puts those first that are like a picture of one’s own', async () => {
	const pictures = ['a', 'b', 'c'].map((id) => picture(id));
	const { all, asked, start } = withRows([0, 100], [100, 0], [10, 100], [50, 60]);
	const own = new File(['mine'], 'mine.jpg');
	await all.find(own, pictures, cut);
	expect(asked).toEqual(['mine', 'a', 'b', 'c']);
	expect(idsOf(all.sorted(pictures))).toEqual(['b', 'c', 'a']);
	expect(all.broughtTo(pictures)).toBe(own);

	all.clear();
	await all.find(own, pictures, cut);
	expect(start).toHaveBeenCalledOnce();
	expect(idsOf(all.sorted(pictures))).toEqual(['b', 'c', 'a']);
});

it('answers what was asked for last, however often that changes while it looks', async () => {
	const pictures = ['a', 'b'].map((id) => picture(id));
	const { start, asked } = withRows([100, 0], [100, 0], [0, 100], [0, 100], [0, 100]);
	// Each time that the model begins, the person has written on.
	const more = ['a map', 'a seal'];
	const all = new PictureLikeness(() => {
		const next = more.shift();
		if (next) void all.find(next, pictures, cut);
		return start();
	});
	await all.find('a ma', pictures, cut);
	expect(asked).toEqual(['“a ma”', 'a', 'b', '“a map”', '“a seal”']);
	expect(all.broughtTo(pictures)).toBe('a seal');
	expect(all.isUnseen).toBe(false);
	expect(all.isSorted).toBe(true);
});

it('looks again for what is asked for right after a stop', async () => {
	const pictures = ['a', 'b'].map((id) => picture(id));
	const { all } = withRows([100, 0], [100, 0], [0, 100], [0, 100], [0, 100]);
	const first = all.find('a map', pictures, cut);
	all.clear();
	void all.find('a seal', pictures, cut);
	await first;
	expect(all.broughtTo(pictures)).toBe('a seal');
	expect(all.isSorted).toBe(true);
});
