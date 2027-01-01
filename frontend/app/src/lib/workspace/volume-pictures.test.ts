import { expect, it, vi } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';
import { captionOf, Cuts, hasPictures, picturesOf } from './volume-pictures.ts';

vi.mock('./pdf-pages.ts', () => ({ linePictures: vi.fn() }));

const rect = { x: 10, y: 20, w: 30, h: 40 };
const group = (id: string, blockClass: string, lineIds: number[] = [], own: unknown = rect) =>
	({
		id,
		name: id,
		blockClass,
		lineIds,
		collapsed: false,
		rect: own,
	}) as ImageDocument['groups'][0];

const pageWith = (id: string, groups: ImageDocument['groups'], texts: string[] = []) =>
	({ id, groups, lines: texts.map((text, i) => ({ id: i, text })) }) as unknown as ImageDocument;

it('has the pictures of all pages in their order, each with the caption beside it', () => {
	const pages = [
		pageWith('v/1', [group('a', 'Text', [0]), group('b', 'Seal')], ['Måndag']),
		pageWith(
			'v/2',
			[
				group('c', 'Picture'),
				group('d', 'Caption', [0, 1]),
				group('e', 'Chart'),
				group('f', 'Table'),
			],
			['Kyrkan i', 'Uppvidinge'],
		),
		// Where a picture stands is not known of every one.
		pageWith('v/3', [group('g', 'Map', [], null)]),
	];
	expect(pages.map(hasPictures)).toEqual([true, true, false]);
	expect(picturesOf(pages).map((each) => [each.id, each.kind, captionOf(each)])).toEqual([
		['v/1/b', 'seal', ''],
		['v/2/c', 'picture', 'Kyrkan i Uppvidinge'],
		// The caption between them is the one's that it stands below.
		['v/2/e', 'chart', ''],
	]);
});

it('cuts one out at a time, what was asked for last before the others, and each only once', async () => {
	const pages = ['1', '2', '3'].map((n) => pageWith(`v/${n}`, [group('a', 'Seal')]));
	const order: string[] = [];
	const cuts = new Cuts(async ({ id }) => {
		order.push(id);
		await Promise.resolve();
		return [new Blob([id])];
	});
	const [first, second, third] = picturesOf(pages);
	const asked = [first!, second!, third!, first!].map((picture) => cuts.of(picture));
	const [one, , , again] = await Promise.all(asked);
	expect(order).toEqual(['v/1', 'v/3', 'v/2']);
	expect(again).toBe(one);
});

it('asks again for one whose scan could not be had', async () => {
	const [picture] = picturesOf([pageWith('v/1', [group('a', 'Seal')])]);
	const cut = vi
		.fn()
		.mockRejectedValueOnce(new Error('away'))
		.mockResolvedValue([new Blob(['x'])]);
	const cuts = new Cuts(cut);
	expect(await cuts.of(picture!)).toBeNull();
	expect(await cuts.of(picture!)).toBeInstanceOf(Blob);
});
