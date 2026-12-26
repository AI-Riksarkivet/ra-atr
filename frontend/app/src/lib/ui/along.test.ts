import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Along, glided, ROOM, wayAlong } from './along.ts';

describe('a list on its way', () => {
	it('comes nearer with every picture, and arrives', () => {
		const places = [0];
		while (places.at(-1) !== 60) places.push(glided(places.at(-1)!, 60, 16));
		expect(places.length).toBeGreaterThan(8);
		expect(places.length).toBeLessThan(40);
		expect(places).toEqual(places.toSorted((a, b) => a - b));
	});

	it('goes as far however many pictures are drawn', () => {
		const inFour = [1, 2, 3, 4].reduce((at) => glided(at, 60, 8), 0);
		expect(inFour).toBeCloseTo(glided(0, 60, 32), 6);
	});

	it('hurries where it is far behind, and does not jump', () => {
		const places = [2000];
		while (places.at(-1) !== 0) places.push(glided(places.at(-1)!, 0, 16));
		// But for the last, each step is shorter than the one before. After a sixth of a second it is as good as there.
		const steps = places.slice(1, -1).map((at, i) => places[i] - at);
		expect(steps).toEqual(steps.toSorted((a, b) => b - a));
		expect(steps[0]).toBeLessThan(900);
		expect(places[10]).toBeLessThan(ROOM);
		expect(glided(0, 2000, 16)).toBe(2000 - places[1]);
	});
});

describe('the way that a list has to go', () => {
	it('is none while there is room below what is written', () => {
		expect(wayAlong({ top: 100, bottom: 130, height: 400 })).toBe(0);
		expect(wayAlong({ top: 306, bottom: 400 - ROOM, height: 400 })).toBe(0);
	});

	it('leads to where there is', () => {
		expect(wayAlong({ top: 380, bottom: 410, height: 400 })).toBe(10 + ROOM);
		expect(wayAlong({ top: -50, bottom: -20, height: 400 })).toBe(-50);
	});

	it('leads to the end of what is higher than the list', () => {
		expect(wayAlong({ top: -300, bottom: 500, height: 400 })).toBe(100 + ROOM);
	});
});

describe('a list that goes along', () => {
	const HEIGHT = 400;
	/** Where the list begins in the window. */
	const TOP = 50;
	let frames: ((now: number) => void)[];
	let now: number;
	let list: HTMLElement;
	/** Its rows, and how much of it is empty below them. */
	let content: { rows: number; below: number };
	const draw = () => {
		now += 16;
		for (const call of frames.splice(0)) call(now);
	};
	/** A row of the list, the last one if none is said, each of them 30 high. */
	const row = (n?: number) =>
		({
			parentElement: list,
			getBoundingClientRect: () => {
				const bottom = TOP + (n ?? content.rows) * 30 - list.scrollTop;
				return { top: bottom - 30, bottom };
			},
		}) as unknown as Element;
	/** How much room there is below the last row. */
	const room = () => TOP + HEIGHT - row().getBoundingClientRect().bottom;

	beforeEach(() => {
		frames = [];
		now = 0;
		content = { rows: 10, below: ROOM };
		let top = 0;
		const high = () => Math.max(HEIGHT, content.rows * 30 + content.below);
		list = {
			style: { overflowAnchor: '' },
			clientHeight: HEIGHT,
			get scrollHeight() {
				return high();
			},
			get scrollTop() {
				return top;
			},
			set scrollTop(to) {
				top = Math.max(0, Math.min(to, high() - HEIGHT));
			},
			getBoundingClientRect: () => ({ top: TOP, bottom: TOP + HEIGHT }),
		} as unknown as HTMLElement;
		vi.spyOn(performance, 'now').mockImplementation(() => now);
		vi.stubGlobal('matchMedia', () => ({ matches: false }));
		vi.stubGlobal('getComputedStyle', () => ({ overflowY: 'auto', scrollMarginTop: '0px' }));
		vi.stubGlobal('requestAnimationFrame', (call: (now: number) => void) => frames.push(call));
		vi.stubGlobal('cancelAnimationFrame', () => (frames.length = 0));
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	/** So many rows are written, a picture after each. */
	function write(along: Along, rows: number): number[] {
		return Array.from({ length: rows }, () => {
			content.rows++;
			along.to(row());
			draw();
			along.moved(list, row());
			return list.scrollTop;
		});
	}

	it('stays while there is room, and then keeps what is written in view', () => {
		const along = new Along();
		expect(write(along, 1)).toEqual([0]);
		const rooms: number[] = [];
		// A row with every second picture, which is thirty in a second: more than any model writes.
		for (let i = 0; i < 40; i++) {
			write(along, 1);
			rooms.push(room());
			draw();
			rooms.push(room());
		}
		expect(Math.min(...rooms)).toBeGreaterThanOrEqual(0);
		expect(along.isOn).toBe(true);
	});

	it('glides to where there is room again', () => {
		const along = new Along();
		write(along, 4);
		const [first, ...others] = Array.from({ length: 40 }, () => {
			draw();
			return list.scrollTop;
		});
		expect(first).toBeLessThan(others.at(-1)!);
		expect(room()).toBe(ROOM);
		expect(frames).toHaveLength(0);
	});

	it('arrives also while letters come in the same row', () => {
		const along = new Along();
		write(along, 4);
		for (let i = 0; i < 40; i++) {
			along.to(row());
			draw();
			along.moved(list, row());
		}
		expect(room()).toBe(ROOM);
	});

	it('comes to rest at its end where there is no more room below', () => {
		const along = new Along();
		content.below = 10;
		write(along, 10);
		for (let i = 0; i < 60; i++) draw();
		expect(room()).toBe(10);
		along.to(row());
		draw();
		expect(frames).toHaveLength(0);
	});

	it('goes up to a row above it, as far as that is below what sticks to the top', () => {
		vi.stubGlobal('getComputedStyle', () => ({ overflowY: 'auto', scrollMarginTop: '36px' }));
		const along = new Along();
		content.rows = 60;
		along.to(row());
		for (let i = 0; i < 60; i++) draw();
		along.to(row(20));
		for (let i = 0; i < 60; i++) draw();
		expect(row(20).getBoundingClientRect().top).toBe(TOP + 36);
	});

	it('stays where a person moves it, by however little, until they are back', () => {
		const along = new Along();
		write(along, 20);
		list.scrollTop -= 5;
		along.moved(list, row());
		expect(along.isOn).toBe(false);
		const left = list.scrollTop;
		expect(write(along, 3)).toEqual([left, left, left]);
		expect(frames).toHaveLength(0);

		// On the way back it is still out of view.
		list.scrollTop += 1;
		along.moved(list, row());
		list.scrollTop = 0;
		along.moved(list, row());
		list.scrollTop = 20;
		along.moved(list, row());
		expect(along.isOn).toBe(false);
		list.scrollTop = list.scrollHeight;
		along.moved(list, row());
		expect(along.isOn).toBe(true);
		write(along, 1);
		for (let i = 0; i < 40; i++) draw();
		expect(room()).toBe(ROOM);
	});

	it('goes along again as soon as they come back to where the row is seen', () => {
		const along = new Along();
		write(along, 20);
		for (let i = 0; i < 40; i++) draw();
		const seen = list.scrollTop;
		for (const [up, isOn] of [
			[300, false],
			[500, false],
			// Down again, and the row is still below the list; then its upper edge is in it.
			[420, false],
			[80, true],
		] as const) {
			list.scrollTop = seen - up;
			along.moved(list, row());
			expect(along.isOn).toBe(isOn);
		}
	});

	it('is not moved by the browser too, but where the person is elsewhere in it', () => {
		const along = new Along();
		write(along, 20);
		expect(list.style.overflowAnchor).toBe('none');
		list.scrollTop = list.scrollHeight;
		along.moved(list, row());
		expect(list.style.overflowAnchor).toBe('none');
		list.scrollTop -= 100;
		along.moved(list, row());
		write(along, 1);
		expect(list.style.overflowAnchor).toBe('');
		list.scrollTop = list.scrollHeight;
		along.moved(list, row());
		write(along, 1);
		expect(list.style.overflowAnchor).toBe('none');
		along.end();
		expect(list.style.overflowAnchor).toBe('');
	});

	it('is not moved by the browser before anything is written either, when it grew shorter', () => {
		list.scrollTop = 10;
		const along = new Along([list]);
		list.scrollTop = 5;
		along.moved(list, undefined);
		expect(list.style.overflowAnchor).toBe('none');
		expect(along.isOn).toBe(true);
	});

	it('does so for a row in the middle of the list too, from both sides', () => {
		const along = new Along();
		content.rows = 80;
		along.to(row(40));
		for (let i = 0; i < 60; i++) draw();
		const seen = list.scrollTop;
		for (const [at, isOn] of [
			// A little down, where the row is still seen; past it; to the end of the list.
			[seen + 50, true],
			[seen + 500, false],
			[seen + 600, false],
			[list.scrollHeight - HEIGHT, false],
			// Up again until it comes into view, and further up, which is away from it.
			[seen + 500, false],
			[seen + 200, true],
			[seen + 190, false],
		] as const) {
			list.scrollTop = at;
			along.moved(list, row(40));
			expect(along.isOn).toBe(isOn);
		}
	});

	it('goes on where the list grew shorter', () => {
		const along = new Along();
		write(along, 20);
		content.rows -= 5;
		list.scrollTop += 0;
		along.moved(list, row());
		expect(along.isOn).toBe(true);
	});

	it('begins its way with the first picture, however long that takes to come', () => {
		const along = new Along();
		for (const rows of [60, 120]) {
			const from = list.scrollTop;
			content.rows = rows;
			along.to(row());
			now += 500;
			draw();
			expect(list.scrollTop).toBe(from);
			draw();
			expect(list.scrollTop - from).toBeGreaterThan(0);
			expect(list.scrollTop - from).toBeLessThan(900);
			for (let i = 0; i < 60; i++) draw();
		}
	});

	it('goes there at once for who wants no movement', () => {
		vi.stubGlobal('matchMedia', () => ({ matches: true }));
		const along = new Along();
		content.rows = 30;
		along.to(row());
		expect(room()).toBe(ROOM);
		expect(frames).toHaveLength(0);
	});

	it('moves nothing where all of it is in view, or no more is written', () => {
		const along = new Along();
		content.rows = 3;
		along.to(row());
		expect(frames).toHaveLength(0);
		write(along, 30);
		along.end();
		const at = list.scrollTop;
		draw();
		expect(list.scrollTop).toBe(at);
		list.scrollTop = 0;
		along.moved(list, undefined);
		expect(along.isOn).toBe(true);
	});
});
