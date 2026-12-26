import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Flow, Pace } from './flow.ts';

describe('the pace of a text', () => {
	/** How many letters each picture of 16 ms brings while pieces of so many come so far apart. */
	function shownOf(pieces: number, { letters, gap }: { letters: number; gap: number }) {
		const pace = new Pace();
		const steps: number[] = [];
		let before = 0;
		for (let now = 0; now < pieces * gap; now += 16) {
			const come = Math.floor(now / gap);
			if (now - come * gap < 16) pace.come((come + 1) * letters, now);
			const shown = pace.at(now);
			steps.push(shown - before);
			before = shown;
		}
		return { steps, before };
	}

	it.each([
		{ letters: 30, gap: 48 },
		{ letters: 30, gap: 256 },
		{ letters: 90, gap: 800 },
	])('is even while $letters letters come every $gap ms', ({ letters, gap }) => {
		const { steps } = shownOf(20, { letters, gap });
		const evenly = (16 * letters) / gap;
		const settled = steps.slice(Math.ceil((8 * gap) / 16));
		expect(Math.max(...settled)).toBeLessThanOrEqual(Math.ceil(evenly * 1.2));
		expect(Math.min(...settled)).toBeGreaterThanOrEqual(Math.floor(evenly * 0.8));
	});

	it('is behind what has come, by two gaps and a second at the most', () => {
		for (const gap of [48, 256, 800, 2400]) {
			const { before } = shownOf(20, { letters: 100, gap });
			// The last piece came a gap ago.
			const behind = ((2000 - before) * gap) / 100 + gap;
			expect(behind).toBeGreaterThanOrEqual(Math.min(gap, 1000));
			expect(behind).toBeLessThanOrEqual(Math.max(2.1 * gap, 1000));
		}
	});

	it('goes on through a piece that comes late', () => {
		const pace = new Pace();
		for (let i = 0; i < 10; i++) pace.come(30 * (i + 1), 100 * i);
		const shown = [900, 950, 1000, 1050].map((now) => pace.at(now));
		expect(new Set(shown).size).toBe(4);
		expect(shown.at(-1)).toBeLessThan(300);
	});

	it('shows the first piece within two gaps, and is steadier than pieces of unequal length', () => {
		const pace = new Pace();
		pace.come(40, 0);
		expect(pace.at(200)).toBe(40);
		const shown: number[] = [];
		for (let i = 1; i <= 20; i++) {
			// Ten letters, and seventy, in turns.
			pace.come(40 * i + (i % 2 ? 10 : 40), 200 + 100 * i);
			shown.push(pace.at(299 + 100 * i));
		}
		const steps = shown.slice(1).map((letters, i) => letters - shown[i]);
		const settled = steps.slice(-10);
		expect(Math.max(...settled) - Math.min(...settled)).toBeLessThan(12);
	});

	it('stops at what has come', () => {
		const pace = new Pace();
		pace.come(12, 0);
		expect(pace.at(5000)).toBe(12);
		pace.come(24, 6000);
		expect(pace.at(6000)).toBe(12);
	});

	it('takes the pieces of one round for one', () => {
		const [one, three] = [new Pace(), new Pace()];
		for (let i = 0; i < 6; i++) {
			one.come(30 * (i + 1), 200 * i);
			for (const n of [10, 20, 30]) three.come(30 * i + n, 200 * i + n / 100);
		}
		expect(Math.abs(three.at(1100) - one.at(1100))).toBeLessThan(6);
	});

	it('does not go back for a picture whose time is from before the last piece', () => {
		const pace = new Pace();
		pace.come(100, 1000);
		const before = pace.at(1080);
		expect(before).toBeGreaterThan(0);
		expect(pace.at(1070)).toBe(before);
	});

	it('goes back to what is left of a text that grew shorter', () => {
		const pace = new Pace();
		pace.come(100, 0);
		expect(pace.at(5000)).toBe(100);
		pace.come(60, 5000);
		expect(pace.at(5000)).toBe(60);
	});

	it('does not go on back from there', () => {
		const pace = new Pace();
		for (let i = 1; i <= 10; i++) pace.come(30 * i, 48 * i);
		pace.come(100, 528);
		expect([528, 544, 576].map((now) => pace.at(now))).toEqual([100, 100, 100]);
	});
});

describe('a text that flows', () => {
	let now = 0;
	let frames: Map<number, (now: number) => void>;
	let last = 0;
	const show = vi.fn();
	const shown = () => show.mock.calls.map(([letters]) => letters);
	/** The browser draws a picture so much later. */
	const draw = (after = 16) => {
		now += after;
		const due = [...frames.values()];
		frames.clear();
		for (const call of due) call(now);
	};

	beforeEach(() => {
		now = 1000;
		frames = new Map();
		show.mockReset();
		vi.spyOn(performance, 'now').mockImplementation(() => now);
		vi.stubGlobal('matchMedia', () => ({ matches: false }));
		vi.stubGlobal('requestAnimationFrame', (call: (now: number) => void) => {
			frames.set(++last, call);
			return last;
		});
		vi.stubGlobal('cancelAnimationFrame', (frame: number) => frames.delete(frame));
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('grows from picture to picture until all of it is there', () => {
		const flow = new Flow(show);
		flow.come(40);
		expect(show).not.toHaveBeenCalled();
		for (let i = 0; i < 40; i++) draw();
		expect(shown().length).toBeGreaterThan(8);
		expect(shown()).toEqual([...new Set(shown())].toSorted((a, b) => a - b));
		expect(shown().at(-1)).toBe(40);
	});

	it('asks for no picture when there is nothing to show', () => {
		const flow = new Flow(show);
		expect(frames.size).toBe(0);
		flow.come(10);
		flow.come(12);
		expect(show).not.toHaveBeenCalled();
		expect(frames.size).toBe(1);
		for (let i = 0; i < 40; i++) draw();
		expect(frames.size).toBe(0);
	});

	it('says so when something came that has no letters, as the end of a block', () => {
		const flow = new Flow(show);
		flow.come(5);
		for (let i = 0; i < 40; i++) draw();
		show.mockClear();
		flow.come(5);
		draw();
		draw();
		expect(shown()).toEqual([5]);
	});

	it('is all there at its end', () => {
		const flow = new Flow(show);
		flow.come(500);
		draw();
		flow.end();
		expect(shown().at(-1)).toBe(500);
		expect(frames.size).toBe(0);
		flow.end();
		expect(shown().filter((letters) => letters === 500)).toHaveLength(1);
	});

	it('shows nothing where nothing came', () => {
		new Flow(show).end();
		expect(show).not.toHaveBeenCalled();
	});

	it('does not wait for pictures that nobody sees', () => {
		const flow = new Flow(show);
		flow.come(100);
		now += 300;
		flow.come(200);
		expect(shown()).toEqual([200]);
		now += 100;
		flow.come(300);
		expect(shown()).toEqual([200, 300]);
		// The window is back.
		draw();
		flow.come(400);
		draw();
		expect(shown().at(-1)).toBeGreaterThan(300);
		expect(shown().at(-1)).toBeLessThan(400);
	});

	it('comes as it comes for who wants no movement', () => {
		vi.stubGlobal('matchMedia', () => ({ matches: true }));
		const flow = new Flow(show);
		flow.come(100);
		flow.come(230);
		expect(shown()).toEqual([100, 230]);
		expect(frames.size).toBe(0);
	});
});
