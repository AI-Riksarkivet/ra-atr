import { afterEach, describe, expect, it, vi } from 'vitest';
import { framesOf } from './frames.fixtures.ts';
import { Motion } from './motion.ts';
import type { View } from './view.ts';

const HERE: View = { zoom: 0.5, panX: 0, panY: -300 };
const THERE: View = { zoom: 1, panX: -400, panY: -900 };

function moving(still = false) {
	const frames = framesOf({ still });
	const views: View[] = [];
	const moved = {
		now: HERE,
		stage: { width: 1000, height: 800, page: { width: 2000, height: 3000 }, pad: 16, below: 40 },
		place: (view: View) => void views.push((moved.now = view)),
	};
	return { frames, views, moved, motion: new Motion(moved) };
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('a step', () => {
	it('sets out at once, slows down, and ends where it leads', () => {
		const { frames, views, motion } = moving();
		motion.ease(THERE);
		expect(views).toEqual([]);
		expect(motion.goal).toBe(THERE);
		const took = frames.toTheEnd();
		expect(took).toBeGreaterThan(200);
		expect(took).toBeLessThan(700);
		expect(views.at(-1)).toBe(THERE);
		const steps = views.map(({ zoom }, i) => Math.log(zoom / (views[i - 1] ?? HERE).zoom));
		// Before the last, which is the rest that nobody sees.
		for (const [i, step] of steps.slice(1, -1).entries()) expect(step).toBeLessThan(steps[i]!);
		expect(steps[0]! / Math.log(2)).toBeCloseTo(0.21, 1);
	});

	it('goes on from where the last one leads', () => {
		const { frames, views, motion } = moving();
		motion.ease(THERE);
		frames.next();
		const further = { ...motion.goal, panY: motion.goal.panY - 100 };
		motion.ease(further);
		frames.toTheEnd();
		expect(views.at(-1)).toEqual({ ...THERE, panY: -1000 });
	});

	it('is as far after a slow frame as after several quick ones', () => {
		const zoomAfter = (...frames: number[]): number => {
			const { frames: browser, moved, motion } = moving();
			motion.ease(THERE);
			browser.next();
			for (const since of frames) browser.next(since);
			return moved.now.zoom;
		};
		expect(zoomAfter(64)).toBeCloseTo(zoomAfter(16, 16, 16, 16), 10);
	});
});

describe('a page that is steered from afar', () => {
	it('comes after the hand in small steps, and is there soon', () => {
		const { frames, views, motion } = moving();
		// A pixel of the small picture is thirty of the page.
		for (let pull = 1; pull <= 5; pull++) {
			motion.steer({ ...HERE, panY: HERE.panY - 30 * pull });
			frames.next();
		}
		const steps = views.map(({ panY }, i) => (views[i - 1] ?? HERE).panY - panY);
		for (const step of steps) expect(step).toBeLessThan(30);
		expect(frames.toTheEnd()).toBeLessThan(350);
		expect(views.at(-1)?.panY).toBe(HERE.panY - 150);
	});
});

describe('a page that rolls', () => {
	it('can be caught: where it goes is where it is', () => {
		const { frames, moved, motion } = moving();
		motion.roll({ x: 0, y: -1 });
		frames.next();
		expect(motion.isRolling).toBe(true);
		expect(motion.goal).toBe(moved.now);
		motion.stop();
		expect([frames.isMoving, motion.isRolling]).toEqual([false, false]);
	});

	it('sets out as fast as it was let go of, and slows down', () => {
		const { frames, moved, motion } = moving();
		motion.roll({ x: 0, y: -1 });
		frames.next();
		expect(HERE.panY - moved.now.panY).toBeCloseTo(16, 0);
		expect(frames.toTheEnd()).toBeGreaterThan(1000);
		expect(moved.now).toEqual({ ...HERE, panY: -560 });
		expect(motion.isRolling).toBe(false);
	});

	it('brakes harder where the edge of the page is near, and goes on along it', () => {
		const { frames, moved, motion } = moving();
		// To the page's lower end are 416 pixels, to its right one 16.
		moved.now = { ...HERE, panX: 0 };
		motion.roll({ x: -1, y: -1 });
		frames.next();
		expect(moved.now.panX).toBeLessThan(-9);
		expect(moved.now.panY).toBeCloseTo(-316, 0);
		for (let i = 0; i < 6; i++) frames.next();
		expect(moved.now.panX).toBeCloseTo(-16, 1);
		expect(moved.now.panY).toBeLessThan(-370);
		expect(moved.now.panY).toBeGreaterThan(-420);
	});

	it('that seems to stand is not caught by a press on it', () => {
		const { frames, moved, motion } = moving();
		motion.roll({ x: 0, y: -1 });
		while (moved.now.panY > -553) frames.next();
		expect([motion.isRolling, frames.isMoving]).toEqual([false, true]);
	});
});

describe('a flight', () => {
	const flown = (to: View): { took: number; views: View[] } => {
		const { frames, views, motion } = moving();
		motion.fly(to);
		return { took: frames.toTheEnd(), views };
	};

	it('takes longer the further it goes, but never long', () => {
		const near = flown({ ...HERE, panY: -600 });
		const far = flown({ ...HERE, panY: -4000 });
		const farthest = flown({ ...HERE, panY: -400_000 });
		expect(near.took).toBeLessThan(320);
		expect(far.took).toBeGreaterThan(near.took + 100);
		expect(farthest.took).toBeLessThan(680);
		expect(far.views.at(-1)).toEqual({ ...HERE, panY: -4000 });
	});

	it('sets out quickly and lands softly', () => {
		const { views } = flown({ ...HERE, panY: -700 });
		const steps = views.map(({ panY }, i) => (views[i - 1] ?? HERE).panY - panY);
		const fastest = steps.indexOf(Math.max(...steps));
		expect(fastest).toBeGreaterThan(0);
		expect(fastest).toBeLessThan(steps.length / 3);
		expect(steps.at(-2)).toBeLessThan(3);
	});
});

it('is there at once for who has asked for less motion', () => {
	const { frames, views, motion } = moving(true);
	motion.fly(THERE);
	expect(views).toEqual([THERE]);
	motion.roll({ x: 0, y: -0.1 });
	expect(views).toEqual([THERE, { ...THERE, panY: -926 }]);
	expect([frames.isMoving, motion.isRolling]).toEqual([false, false]);
});
