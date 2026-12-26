import { describe, expect, it } from 'vitest';
import { MaskPages, maskScale, PAGE_TEXELS, pageToRelease } from './mask-pages.ts';

const square = (side: number, n: number) =>
	Array.from({ length: n }, () => ({ width: side, height: side }));

describe('packing masks into pages', () => {
	it('puts 748 masks of 48 × 48 on one page, shelf by shelf, uploaded as one rectangle', () => {
		const pages = new MaskPages();
		const { slots, rects } = pages.pack(square(48, 748), (taken) => pages.firstFree(taken));

		const perShelf = Math.floor(PAGE_TEXELS / 48);
		expect(slots[0]).toEqual({ page: 0, x: 0, y: 0, width: 48, height: 48 });
		expect(slots[perShelf - 1]).toMatchObject({ x: (perShelf - 1) * 48, y: 0 });
		expect(slots[perShelf]).toMatchObject({ x: 0, y: 48 });
		expect(new Set(slots.map((slot) => slot.page))).toEqual(new Set([0]));
		expect(rects).toEqual([
			{
				page: 0,
				x: 0,
				y: 0,
				width: PAGE_TEXELS,
				height: 48 * Math.ceil(748 / perShelf),
				masks: slots.map((_, k) => k),
			},
		]);
		expect(pages.layers).toBe(1);
	});

	it('uploads a later batch as the rest of the open shelf and the shelves it opened, over no mask before it', () => {
		const pages = new MaskPages();
		pages.pack(square(1000, 1), (taken) => pages.firstFree(taken));
		const { slots, rects } = pages.pack(
			[
				{ width: 500, height: 900 },
				{ width: 600, height: 400 },
				{ width: 300, height: 300 },
			],
			(taken) => pages.firstFree(taken),
		);

		expect(slots).toEqual([
			{ page: 0, x: 1000, y: 0, width: 500, height: 900 },
			{ page: 0, x: 0, y: 1000, width: 600, height: 400 },
			{ page: 0, x: 600, y: 1000, width: 300, height: 300 },
		]);
		expect(rects).toEqual([
			{ page: 0, x: 1000, y: 0, width: 500, height: 1000, masks: [0] },
			{ page: 0, x: 0, y: 1000, width: PAGE_TEXELS, height: 400, masks: [1, 2] },
		]);
	});

	it('opens a new page where a mask fits on no shelf of the one being filled, at the page newPage names', () => {
		const pages = new MaskPages();
		pages.pack(square(1500, 1), (taken) => pages.firstFree(taken));
		const asked: number[][] = [];
		const { slots, rects } = pages.pack(square(1500, 2), (taken) => {
			asked.push([...taken]);
			return pages.firstFree(taken);
		});

		expect(slots.map((slot) => [slot.page, slot.x, slot.y])).toEqual([
			[1, 0, 0],
			[2, 0, 0],
		]);
		// The second new page may not be the first: the batch has put a mask there.
		expect(asked).toEqual([[], [1]]);
		expect(rects.map((rect) => [rect.page, rect.height])).toEqual([
			[1, 1500],
			[2, 1500],
		]);
		expect(pages.layers).toBe(3);
	});

	it('reuses a page given back, and shrinks the layers when the last ones are', () => {
		const pages = new MaskPages();
		pages.pack(square(1500, 3), (taken) => pages.firstFree(taken));
		pages.release(0);
		expect(pages.inUse()).toEqual([1, 2]);
		expect(pages.pack(square(1500, 1), (taken) => pages.firstFree(taken)).slots[0]?.page).toBe(0);
		pages.release(2);
		pages.release(1);
		expect(pages.layers).toBe(1);
	});

	it('reuses the page left between the first and one made past the last after the last ones were given back', () => {
		const pages = new MaskPages();
		pages.pack(square(1500, 3), (taken) => pages.firstFree(taken));
		pages.release(1);
		// Released for the new one, as the memory budget releases a page: the layers shrink to one, and the new page is
		// made at 2.
		pages.pack(square(1500, 1), () => {
			pages.release(2);
			return 2;
		});
		expect(pages.inUse()).toEqual([0, 2]);
		expect(pages.firstFree()).toBe(1);
		expect(pages.pack(square(1500, 1), (taken) => pages.firstFree(taken)).slots[0]?.page).toBe(1);
		expect(pages.layers).toBe(3);
	});

	it('draws a mask larger than a page at the least whole-number scale that fits it', () => {
		expect(maskScale(2048, 100)).toBe(1);
		expect(maskScale(2049, 100)).toBe(2);
		expect(maskScale(100, 8192)).toBe(4);
	});
});

describe('the page to release for a new one', () => {
	it('is the one least recently in the keep band, never one in it or one still decoding', () => {
		expect(
			pageToRelease([
				{ page: 0, inBand: true, busy: false, seen: 0 },
				{ page: 1, inBand: false, busy: true, seen: 1 },
				{ page: 2, inBand: false, busy: false, seen: 5 },
				{ page: 3, inBand: false, busy: false, seen: 3 },
			]),
		).toBe(3);
		expect(pageToRelease([{ page: 0, inBand: true, busy: false, seen: 0 }])).toBeNull();
	});
});
