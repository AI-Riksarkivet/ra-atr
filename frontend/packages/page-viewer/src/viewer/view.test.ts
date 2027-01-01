import { describe, expect, it } from 'vitest';
import {
	between,
	flight,
	followTo,
	isAlike,
	isWithin,
	placeChips,
	settled,
	thrown,
	viewOf,
	zoomedAt,
	type Stage,
	type View,
} from './view.ts';

const STAGE: Stage = {
	width: 1000,
	height: 760,
	page: { width: 2000, height: 3000 },
	pad: 16,
};

/** Where a page rectangle is on screen. */
const onScreen = (rect: { x: number; y: number; w: number; h: number }, view: View) => ({
	left: rect.x * view.zoom + view.panX,
	top: rect.y * view.zoom + view.panY,
	right: (rect.x + rect.w) * view.zoom + view.panX,
	bottom: (rect.y + rect.h) * view.zoom + view.panY,
});

describe('viewOf', () => {
	it('shows a wide line across the stage, in its middle', () => {
		const line = { x: 200, y: 3000, w: 2000, h: 60 };
		const at = onScreen(line, viewOf(line, STAGE));
		expect(at.left).toBeCloseTo(60);
		expect(at.right).toBeCloseTo(940);
		expect((at.top + at.bottom) / 2).toBeCloseTo(380);
	});

	it('does not blow a word up to the size of the stage', () => {
		expect(viewOf({ x: 0, y: 0, w: 20, h: 10 }, STAGE).zoom).toBe(3);
	});
});

describe('settled', () => {
	/** Where the page's edges are. */
	const edges = (view: View) => onScreen({ x: 0, y: 0, w: 2000, h: 3000 }, view);

	it('leaves no part of the stage empty while a part of the page is cut off', () => {
		expect(edges(settled({ zoom: 1, panX: 300, panY: 200 }, STAGE))).toMatchObject({
			left: 16,
			top: 16,
		});
		// Its end stays above the controls.
		expect(edges(settled({ zoom: 1, panX: -1500, panY: -2900 }, STAGE))).toMatchObject({
			right: 984,
			bottom: 744,
		});
		const within: View = { zoom: 1, panX: -400, panY: -900 };
		expect(settled(within, STAGE)).toEqual(within);
	});

	it('ends a page above what lies over the lower edge', () => {
		const view = settled({ zoom: 1, panX: -1500, panY: -2900 }, { ...STAGE, foot: 40 });
		expect(edges(view)).toMatchObject({ right: 984, bottom: 704 });
	});

	it('puts a side that has room in the middle', () => {
		const { left, right, top } = edges(settled({ zoom: 0.4, panX: -300, panY: -100 }, STAGE));
		expect([left, right, top]).toEqual([100, 900, -100]);
	});

	it('knows a page that has room on it both ways', () => {
		expect(isWithin({ zoom: 0.24, panX: 0, panY: 0 }, STAGE)).toBe(true);
		expect(isWithin({ zoom: 0.245, panX: 0, panY: 0 }, STAGE)).toBe(false);
		const low = { ...STAGE, page: { width: 4000, height: 1000 } };
		expect(isWithin({ zoom: 0.24, panX: 0, panY: 0 }, low)).toBe(true);
		expect(isWithin({ zoom: 0.245, panX: 0, panY: 0 }, low)).toBe(false);
	});
});

describe('followTo', () => {
	const line = { x: 100, y: 1000, w: 1500, h: 60 };
	const readable: View = { zoom: 0.5, panX: 0, panY: -300 };
	const overview: View = { zoom: 0.1, panX: 0, panY: 0 };

	it('leaves a line that is seen and can be read where it is', () => {
		expect(followTo(line, STAGE, readable)).toBeNull();
		// It reaches a little further than the others, that the zoom was for.
		expect(followTo({ ...line, w: 1840 }, STAGE, readable)).toBeNull();
		// The person has moved the page so that there is room beside it.
		expect(followTo(line, STAGE, { ...readable, panX: 100 })).toBeNull();
	});

	it('moves the page only the way that it has to, and keeps the zoom', () => {
		const below = { ...line, y: 2200, w: 500 };
		const next = followTo(below, STAGE, readable)!;
		expect([next.zoom, next.panX]).toEqual([0.5, 0]);
		expect(onScreen(below, next).top).toBeCloseTo(365);
		const beside = followTo({ ...line, w: 500 }, STAGE, { ...readable, panX: -100, zoom: 0.8 })!;
		expect([beside.zoom, beside.panY]).toEqual([0.8, -300]);
	});

	it('shows no empty stage beside a line at the edge of the page, and moves to it once', () => {
		const first = { ...line, y: 20 };
		const next = followTo(first, STAGE, readable)!;
		expect(next.panY).toBe(16);
		expect(followTo(first, STAGE, next)).toBeNull();
		const last = { ...line, y: 2900 };
		expect(onScreen(last, followTo(last, STAGE, readable)!).bottom).toBeCloseTo(724);
	});

	it('zooms in from the whole page, where the text is too small to read, but not to a few large letters', () => {
		const next = followTo(line, STAGE, overview)!;
		expect(line.h * next.zoom).toBeCloseTo(28);
		expect(onScreen(line, next).top).toBeCloseTo(380 - 14);
		const short = { ...line, w: 100 };
		expect(short.h * followTo(short, STAGE, overview)!.zoom).toBeCloseTo(28);
	});

	it('stays as near as the line has room for, where the person has come nearer', () => {
		const next = followTo({ ...line, w: 300 }, STAGE, { zoom: 4, panX: 0, panY: 0 })!;
		expect(300 * next.zoom).toBeCloseTo(880);
	});

	it('zooms to what suits all of the text', () => {
		const text = { high: 40, wide: 1800 };
		const [next, short] = [line, { ...line, w: 100 }].map((of) =>
			followTo(of, STAGE, overview, of, text)!,
		);
		expect(1800 * next!.zoom).toBeCloseTo(880);
		expect(short!.zoom).toBe(next!.zoom);
		// The letters of this word are low, and can be read as well as the others.
		const low = { x: 900, y: 1030, w: 60, h: 20 };
		expect(followTo(low, STAGE, readable, line, { high: 60, wide: 1500 })).toBeNull();
		expect(followTo(low, STAGE, readable, line)).not.toBeNull();
	});

	it('shows a word in its line, and nearer where the line would be too small to read', () => {
		const word = { x: 900, y: 1010, w: 90, h: 40 };
		const next = followTo(word, STAGE, overview, line)!;
		expect(next.zoom).toBe(viewOf(line, STAGE).zoom);
		expect(onScreen(line, next).left).toBeCloseTo(60);
		// Seen and readable already: nothing moves, though the line reaches past the stage.
		const near: View = { zoom: 1, panX: -500, panY: -700 };
		expect(followTo(word, STAGE, near, line)).toBeNull();
		// It has room here, and its end is cut off.
		const beside: View = { zoom: 0.6, panX: 300, panY: -300 };
		expect(onScreen(line, followTo(word, STAGE, beside, line)!).right).toBeLessThan(1000);
	});

	describe('a line that is too long to be read whole', () => {
		const wide = { ...STAGE, page: { width: 9800, height: 3000 } };
		const long = { x: 400, y: 1000, w: 9000, h: 60 };

		it('is shown from its beginning, as large as it has to be, and so is the next', () => {
			const next = followTo(long, wide, overview)!;
			expect(long.h * next.zoom).toBeCloseTo(16);
			expect(onScreen(long, next).left).toBeCloseTo(60);
			const below = followTo({ ...long, y: 1100, x: 440 }, wide, next)!;
			expect(below.zoom).toBe(next.zoom);
			expect(onScreen({ ...long, x: 440 }, below).left).toBeCloseTo(60);
		});

		it('is shown round its word, and no further than to its end', () => {
			const word = { x: 4000, y: 1000, w: 100, h: 60 };
			const at = (x: number) =>
				onScreen({ ...word, x }, followTo({ ...word, x }, wide, overview, long)!);
			expect(at(4000).left).toBeCloseTo(500 - (50 * 16) / 60);
			expect(at(9300).right).toBeCloseTo(940);
			expect(at(400).left).toBeCloseTo(60);
		});

		it('keeps a zoom that is near, but not one that shows a few letters', () => {
			expect(followTo(long, wide, { zoom: 0.4, panX: 0, panY: 0 })?.zoom).toBe(0.4);
			expect(followTo(long, wide, { zoom: 3, panX: 0, panY: 0 })!.zoom).toBeLessThan(0.3);
		});
	});

	it('zooms out for a block larger than the stage', () => {
		const block = { x: 0, y: 0, w: 1900, h: 2900 };
		const next = followTo(block, STAGE, readable);
		expect(2900 * next!.zoom).toBeLessThanOrEqual(800);
	});
});

/** Where a point of the page is on the stage. */
const seen = (x: number, y: number, { zoom, panX, panY }: View) => ({
	x: x * zoom + panX,
	y: y * zoom + panY,
});

describe('a point that a person zooms at', () => {
	it('stays where it is', () => {
		const from: View = { zoom: 0.5, panX: 10, panY: 20 };
		const to = zoomedAt(from, 2, { x: 300, y: 400 });
		expect(to.zoom).toBe(2);
		expect(seen(580, 760, from)).toEqual({ x: 300, y: 400 });
		expect(seen(580, 760, to)).toEqual({ x: 300, y: 400 });
	});
});

describe('between', () => {
	const from: View = { zoom: 0.5, panX: 10, panY: 20 };
	const to: View = { zoom: 2, panX: -900, panY: -400 };

	it('starts at one view and ends at the other, and zooms by equal factors', () => {
		for (const [share, view] of [
			[0, from],
			[1, to],
		] as const)
			for (const key of ['zoom', 'panX', 'panY'] as const)
				expect(between(from, to, share)[key]).toBeCloseTo(view[key]);
		expect(between(from, to, 0.5).zoom).toBeCloseTo(1);
	});

	it('brings every point straight to where it will be', () => {
		const [start, end, on] = [from, to, between(from, to, 0.3)].map((view) => seen(500, 90, view));
		const way = (on!.x - start!.x) / (end!.x - start!.x);
		expect(way).toBeGreaterThan(0.1);
		expect((on!.y - start!.y) / (end!.y - start!.y)).toBeCloseTo(way);
	});

	it('only moves the page where the zoom stays, or is as good as the same', () => {
		expect(between(from, { ...from, panX: 110 }, 0.25)).toEqual({ ...from, panX: 35 });
		const alike = between(from, { zoom: 0.5 + 1e-13, panX: 110, panY: 20 }, 0.25);
		expect(alike.panX).toBeCloseTo(35);
	});
});

it('two views are alike where nothing on the stage has moved that anybody could see', () => {
	const view: View = { zoom: 0.5, panX: 10, panY: 20 };
	expect(isAlike(view, { ...view, panX: 10.2 }, STAGE)).toBe(true);
	expect(isAlike(view, { ...view, panX: 10.3 }, STAGE)).toBe(false);
	expect(isAlike(view, { ...view, panY: 19.7 }, STAGE)).toBe(false);
	// At one corner nothing moves, and at the other it does.
	expect(isAlike(view, zoomedAt(view, 0.5002, { x: 0, y: 0 }), STAGE)).toBe(false);
	expect(isAlike(view, zoomedAt(view, 0.5001, { x: 0, y: 0 }), STAGE)).toBe(true);
});

describe('flight', () => {
	const from: View = { zoom: 0.5, panX: 0, panY: 0 };
	/** So many stages further down. */
	const down = (stages: number): View => ({ ...from, panY: -800 * stages });
	const leastZoom = (to: View): number => {
		const { at } = flight(from, to, STAGE);
		return Math.min(...Array.from({ length: 101 }, (_, i) => at(i / 100).zoom));
	};

	it('starts at one view and ends at the other', () => {
		for (const to of [down(4), { zoom: 2, panX: -900, panY: -4000 }, { ...from, zoom: 0.1 }]) {
			const { at } = flight(from, to, STAGE);
			expect(isAlike(at(0), from, STAGE)).toBe(true);
			expect(isAlike(at(1), to, STAGE)).toBe(true);
		}
	});

	it('keeps its height to what is near, and shows where it goes to what is far off', () => {
		expect(leastZoom(down(0.4))).toBeGreaterThan(0.49);
		expect(leastZoom(down(4))).toBeLessThan(0.35);
		expect(leastZoom(down(4))).toBeGreaterThan(0.2);
	});

	it('is longer the further it goes, and as long as the zoom changes where it goes nowhere', () => {
		const lengths = [0.5, 1, 4].map((stages) => flight(from, down(stages), STAGE).length);
		expect(lengths).toEqual(lengths.toSorted((a, b) => a - b));
		const nearer = zoomedAt(from, 1, { x: 500, y: 400 });
		const only = flight(from, nearer, STAGE);
		expect(only.length).toBeCloseTo(Math.log(2) / 0.9);
		expect(only.at(0.5).zoom).toBeCloseTo(Math.SQRT1_2);
		expect(flight(from, from, STAGE).length).toBe(0);
	});

	it('goes at an even pace', () => {
		const { at } = flight(from, down(1), STAGE);
		// How far what lies in the middle of the stage moves on it, in each tenth of the way.
		const steps = Array.from({ length: 10 }, (_, i) => {
			const [one, next] = [at(i / 10), at((i + 1) / 10)];
			const y = (400 - one.panY) / one.zoom;
			return 400 - seen(0, y, next).y;
		});
		expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.3);
	});
});

describe('a page that is thrown', () => {
	const view: View = { zoom: 1, panX: -300, panY: -1000 };

	it('goes as far as it was thrown', () => {
		expect(thrown(view, STAGE, { x: -200, y: 500 })).toEqual({ zoom: 1, panX: -500, panY: -500 });
	});

	it('comes to rest at its edges', () => {
		expect(thrown(view, STAGE, { x: 9000, y: 9000 })).toEqual({ zoom: 1, panX: 16, panY: 16 });
		expect(thrown(view, STAGE, { x: -9000, y: -9000 })).toEqual({
			zoom: 1,
			panX: 1000 - 16 - 2000,
			panY: 760 - 16 - 3000,
		});
	});

	it('stays where it was carried further by hand', () => {
		const beyond: View = { zoom: 1, panX: 400, panY: -2900 };
		expect(thrown(beyond, STAGE, { x: 200, y: -200 })).toEqual(beyond);
		expect(thrown(beyond, STAGE, { x: -200, y: 200 })).toEqual({ zoom: 1, panX: 200, panY: -2700 });
	});

	it('stays on the stage, where it has room on it', () => {
		const small: View = { zoom: 0.1, panX: 300, panY: 100 };
		expect(thrown(small, STAGE, { x: 9000, y: -9000 })).toEqual({ zoom: 0.1, panX: 784, panY: 16 });
	});
});

describe('placeChips', () => {
	/** Ten pixels a letter. */
	const width = (text: string): number => 10 * text.length;
	const block = (key: string, x: number, y: number, w = 400, h = 100) => ({
		key,
		name: `${key} · Text`,
		short: key,
		box: { x, y, w, h },
	});
	const WIDE = 1000;
	const said = (names: Parameters<typeof placeChips>[0], zoom = 1) =>
		placeChips(names, zoom, width, WIDE).map(({ text }) => text);
	const placed = (names: Parameters<typeof placeChips>[0], zoom = 1) =>
		placeChips(names, zoom, width, WIDE).map(({ text, at, x, y }) => [text, at, x, y]);

	it('gives a block its name where there is room above it, and only its number elsewhere', () => {
		const names = [
			block('1', 0, 100),
			block('2', 0, 205),
			block('3', 500, 100),
			block('4', 0, 400),
		];
		expect(said(names)).toEqual(['1 · Text', '2', '3 · Text', '4 · Text']);
	});

	it('puts the number beside the block, in the margin, where it would lie on the text above', () => {
		expect(placed([block('1', 50, 100), block('2', 50, 205)])).toEqual([
			['1 · Text', 'above', 50, 100],
			['2', 'left', 50, 205],
		]);
	});

	it('puts it at the right where a column or the edge of the page is at the left', () => {
		const columns = [
			block('1', 50, 100),
			block('2', 50, 205),
			block('3', 455, 100),
			block('4', 455, 205),
		];
		expect(placed(columns).slice(2)).toEqual([
			['3 · Text', 'above', 455, 100],
			['4', 'right', 855, 205],
		]);
		expect(placed([block('1', 5, 100), block('2', 5, 205)])[1]).toEqual(['2', 'right', 405, 205]);
	});

	it('covers the text above where there is room on neither side, and more room as the page is zoomed in', () => {
		const names = [block('1', 8, 100, 984), block('2', 8, 205, 984)];
		expect(placed(names)[1]).toEqual(['2', 'above', 8, 205]);
		expect(placed(names, 2)[1]).toEqual(['2', 'left', 8, 205]);
	});

	it('does not count what a block lies on: a picture and the caption in it both cover each other', () => {
		const names = [block('1', 0, 100, 400, 400), block('2', 50, 300, 200, 40)];
		expect(said(names)).toEqual(['1 · Text', '2']);
	});

	it('shortens a name that would lie on another, and leaves it out where its number would too', () => {
		// Side by side, with hardly anything between them.
		const names = [0, 34, 68].map((x, i) => block(`${i + 1}`, x, 100, 30, 10));
		expect(said(names)).toEqual(['1 · Text', '3']);
		expect(said(names, 3)).toEqual(['1 · Text', '2 · Text', '3 · Text']);
	});

	it('leaves out the name of a box that is hardly seen, until the page is zoomed in', () => {
		const names = [block('1', 0, 100, 10)];
		expect(said(names)).toEqual([]);
		expect(said(names, 2)).toHaveLength(1);
	});
});
