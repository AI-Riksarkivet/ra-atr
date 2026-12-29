import { describe, expect, it } from 'vitest';
import { placeBetween, roomFor } from './between.ts';
import type { Line, LineGroup, Rect } from './page.ts';

const NOWHERE = { x: 0, y: 0, w: 0, h: 0 };
/** A block with lines at these heights; one of null has no place. */
function block(tops: readonly (number | null)[], { reader = true, rect }: Partial<LineGroup> = {}) {
	const lines = tops.map((y, id): Line => {
		const place: Rect = y === null ? NOWHERE : { x: 100, y, w: 500, h: 20 };
		return {
			id,
			bbox: { ...(reader ? NOWHERE : place), confidence: y === null ? 0 : 1 },
			text: 'word',
			confidence: 0,
			complete: true,
			words: reader ? [{ text: 'word', bbox: place }] : undefined,
		};
	});
	const group: LineGroup = {
		id: 'a',
		name: '',
		lineIds: tops.map((_, id) => id),
		collapsed: false,
		reader,
		...(rect && { rect }),
	};
	return { lines, group, imageSize: { width: 1000, height: 1000 } };
}
/** From where to where on the page a line is thought to stand. */
function heights(tops: readonly (number | null)[], id: number, rect?: Rect) {
	const page = block(tops, { rect });
	const place = placeBetween(page, page.group, id);
	return place && [place.y, place.y + place.h];
}

describe('a line without a place stands', () => {
	it('in what is free between the one above it and the one below', () => {
		expect(heights([100, null, 160], 1)).toEqual([120, 160]);
		// Two of them share it.
		expect(heights([100, null, null, 200], 1)).toEqual([120, 160]);
		expect(heights([100, null, null, 200], 2)).toEqual([160, 200]);
	});

	it('about in the middle, where next to nothing is free', () => {
		expect(heights([100, null, 126, 156, 186], 1)).toEqual([108, 138]);
	});

	it('after the last one, as far down as lines are from each other or the block goes', () => {
		expect(heights([100, 130, 165, 195, null], 4)).toEqual([215, 245]);
		const rect = { x: 50, y: 90, w: 800, h: 300 };
		expect(heights([100, 130, 160, null], 3, rect)).toEqual([180, 390]);
		// What was missed may lie outside of it.
		expect(heights([310, 340, 370, null], 3, rect)).toEqual([390, 420]);
		// One alone says only how high it is.
		expect(heights([100, null], 1)).toEqual([120, 148]);
	});

	it('and so before the first', () => {
		expect(heights([null, 100, 130], 0)).toEqual([70, 100]);
		expect(heights([null, 100, 130], 0, { x: 50, y: 10, w: 800, h: 300 })).toEqual([10, 100]);
	});

	it('below the one above it, where the next is in another column', () => {
		expect(heights([400, 430, null, 100, 130], 2)).toEqual([450, 480]);
		const { lines, group, ...page } = block([400, null, 100], { reader: false });
		lines[2]!.bbox.x = 700;
		expect(placeBetween({ lines, ...page }, group, 1)).toMatchObject({ x: 100, w: 500 });
	});

	it('on the page', () => {
		expect(heights([950, 975, null], 2)).toEqual([975, 1000]);
		expect(heights([null, 5, 35], 0)).toEqual([0, 30]);
	});

	it('as wide as its block, or as the lines beside it', () => {
		const rect = { x: 50, y: 90, w: 800, h: 200 };
		const inBlock = block([100, null, 160], { rect });
		expect(placeBetween(inBlock, inBlock.group, 1)).toEqual({ x: 50, y: 120, w: 800, h: 40 });
		const own = block([100, null, 160], { rect, reader: false });
		expect(placeBetween(own, own.group, 1)).toEqual({ x: 100, y: 120, w: 500, h: 40 });
	});

	it('in a table between where most of the words stand of the rows beside it', () => {
		const { lines, group, ...page } = block([100, null, 160, 190], {
			rect: { x: 50, y: 90, w: 800, h: 700 },
		});
		// Some of their words were taken for those of another row.
		const at = (y: number) => ({ text: '7', bbox: { x: 300, y, w: 30, h: 20 } });
		lines[0]!.words = [at(100), at(98), at(600), at(102)];
		lines[2]!.words = [at(20), at(160), at(162)];
		const row = placeBetween({ lines, ...page }, { ...group, blockClass: 'Table' }, 1);
		expect(row).toEqual({ x: 50, y: 122, w: 800, h: 38 });
	});

	it('in a table from a file between the places that its rows have themselves', () => {
		const { lines, group, ...page } = block([100, null, 160], { reader: false });
		const row = placeBetween({ lines, ...page }, { ...group, blockClass: 'Table' }, 1);
		expect(row).toEqual({ x: 100, y: 120, w: 500, h: 40 });
	});

	it('nowhere, where no other line of its block has a place', () => {
		expect(heights([null, null], 1)).toBeNull();
		expect(heights([null], 0)).toBeNull();
	});
});

it('says which of the lines that share a room it is, and how high those beside them are', () => {
	const page = block([100, null, null, 200]);
	const room = { x: 100, y: 120, w: 500, h: 80 };
	expect(roomFor(page, page.group, 1)).toEqual({ room, nth: 0, of: 2, high: 20 });
	expect(roomFor(page, page.group, 2)).toEqual({ room, nth: 1, of: 2, high: 20 });
});
