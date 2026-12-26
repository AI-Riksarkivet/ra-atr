import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FlatPicture } from '#lib/viewer/flat-picture.ts';
import { framesOf } from '#lib/viewer/frames.fixtures.ts';
import { ImageView } from './ImageView.ts';

/** A stage of 1000 × 800 with a picture of 2000 × 3000 on it. */
function stage({ still = true } = {}) {
	const frames = framesOf({ still });
	const picture = {
		viewSize: { width: 1000, height: 800 },
		attachFrames: () => () => {},
		setView() {},
		draw() {},
	};
	const target = Object.assign(new EventTarget(), {
		style: {},
		getBoundingClientRect: () => ({ left: 100, top: 50 }),
		setPointerCapture() {},
		releasePointerCapture() {},
	});
	const view = new ImageView(target as unknown as HTMLElement, picture as unknown as FlatPicture);
	view.fitPadding = 10;
	view.attachFrames(2000, 3000, {} as never);
	/** What a person does at a point of the stage, at a time. */
	const does = (type: string, x: number, y: number, timeStamp = 0, more = {}): void => {
		const event = new Event(type, { cancelable: true });
		Object.defineProperty(event, 'timeStamp', { value: timeStamp });
		const at = { clientX: 100 + x, clientY: 50 + y, pointerId: 1, pointerType: 'mouse' };
		target.dispatchEvent(Object.assign(event, { ...at, ...more }));
	};
	return {
		view,
		frames,
		does,
		size(width: number, height: number): void {
			picture.viewSize = { width, height };
			view.resized();
		},
		lies: () => [view.zoom, view.panX, view.panY],
		/** The point of the picture that is under this one of the stage. */
		under: (x: number, y: number): [number, number] => [
			(x - view.panX) / view.zoom,
			(y - view.panY) / view.zoom,
		],
	};
}

afterEach(() => {
	vi.unstubAllGlobals();
});

it('fits a picture anew when the stage has another size, until the person has moved it', () => {
	const { view, size, lies } = stage();
	expect(lies()).toEqual([0.26, 240, 10]);
	size(1000, 1520);
	expect(lies()).toEqual([0.49, 10, 25]);
	view.panBy(-5, 0);
	view.zoomIn();
	const [zoom] = lies();
	size(900, 1400);
	expect(view.zoom).toBe(zoom);
});

it('leaves no stage empty beside a picture that is cut off, and fits one that has room', () => {
	const { view, size, lies } = stage();
	view.actualSize();
	view.panBy(5000, -5000);
	expect(lies()).toEqual([1, 5000 - 500, -5000 - 1100]);
	size(1200, 800);
	expect(lies()).toEqual([1, 10, 800 - 10 - 3000]);
	size(2100, 3100);
	expect(lies()).toEqual([1.0266666666666666, 23.333333333333485, 10]);
	expect(view.viewMoved).toBe(false);
});

describe('the wheel', () => {
	it('is eased notch by notch, and what is under the pointer stays there', () => {
		const { view, frames, does, under } = stage({ still: false });
		const at = under(600, 300);
		does('wheel', 600, 300, 0, { deltaX: 0, deltaY: -100 });
		expect(view.zoom).toBe(0.26);
		frames.next();
		expect(view.zoom).toBeGreaterThan(0.26);
		does('wheel', 600, 300, 20, { deltaX: 0, deltaY: -100 });
		frames.next();
		for (const [i, value] of under(600, 300).entries()) expect(value).toBeCloseTo(at[i]!, 6);
		frames.toTheEnd();
		// Both notches, and back again.
		expect(view.zoom).toBeCloseTo(0.26 * Math.exp(0.3));
		does('wheel', 600, 300, 40, { deltaX: 0, deltaY: 100 });
		does('wheel', 600, 300, 60, { deltaX: 0, deltaY: 100 });
		frames.toTheEnd();
		expect(view.zoom).toBeCloseTo(0.26);
	});

	it('of a trackpad is followed as it is', () => {
		const { view, frames, does, lies } = stage({ still: false });
		does('wheel', 500, 400, 0, { deltaX: 0, deltaY: -10, ctrlKey: true });
		expect(view.zoom).toBeCloseTo(0.26 * Math.exp(0.1));
		does('wheel', 500, 400, 0, { deltaX: 0, deltaY: 10, ctrlKey: true });
		does('wheel', 500, 400, 0, { deltaX: 12, deltaY: -4 });
		const [zoom, panX, panY] = lies();
		expect([zoom, panX, panY].map((value) => Number(value!.toFixed(6)))).toEqual([0.26, 228, 14]);
		does('wheel', 500, 400, 0, { deltaX: 1, deltaY: 8 });
		expect(view.zoom).toBeCloseTo(0.26 * Math.exp(-0.012));
		expect(frames.isMoving).toBe(false);
	});

	it('zooms out to half of what fits, however small that is, and no further', () => {
		const { view, does, size } = stage();
		for (let i = 0; i < 40; i++) does('wheel', 0, 0, i, { deltaX: 0, deltaY: 150 });
		expect(view.zoom).toBe(0.05);
		size(100, 100);
		view.resetView();
		expect(view.zoom).toBeCloseTo(80 / 3000);
		view.zoomOut();
		expect(view.zoom).toBeCloseTo((80 / 3000) * 0.8);
	});
});

describe('a drag', () => {
	/** Moves the pointer by so much in each of five steps, 10 ms apart; it rests after that for so long. */
	function drag(on: ReturnType<typeof stage>, by: { x: number; y: number }, rest = 0): void {
		on.does('pointerdown', 500, 400, 0);
		for (let i = 1; i <= 5; i++)
			on.does('pointermove', 500 + i * by.x, 400 + i * by.y, 10 * i, { buttons: 1 });
		on.does('pointerup', 500 + 5 * by.x, 400 + 5 * by.y, 50 + rest);
	}

	it('that is let go of while it moves lets the page roll out', () => {
		const on = stage({ still: false });
		on.view.actualSize();
		on.frames.toTheEnd();
		const [, , panY] = on.lies();
		drag(on, { x: 0, y: -8 });
		expect(on.view.panY).toBe(panY! - 40);
		on.frames.next();
		on.frames.toTheEnd();
		// At 0.8 pixels a millisecond.
		expect(on.view.panY).toBeCloseTo(panY! - 40 - 0.8 * 260);
	});

	it.each([
		['has come to rest before', { x: 0, y: -8 }, 60],
		['hardly moves', { x: 0.5, y: 1 }, 0],
	])('that %s leaves the page where it is', (_, by, rest) => {
		const on = stage({ still: false });
		drag(on, by, rest);
		expect(on.frames.isMoving).toBe(false);
	});

	it('catches a page that rolls, and says so: the press is no click', () => {
		const on = stage({ still: false });
		on.view.actualSize();
		on.frames.toTheEnd();
		drag(on, { x: 0, y: -8 });
		on.frames.next();
		expect(on.view.hasCaught).toBe(false);
		on.does('pointerdown', 500, 300, 100);
		expect([on.view.hasCaught, on.frames.isMoving]).toEqual([true, false]);
		on.does('pointerup', 500, 300, 150);
		on.does('pointerdown', 500, 300, 900);
		expect(on.view.hasCaught).toBe(false);
	});
});

it('two fingers zoom the page and take it along', () => {
	const { view, does, under } = stage();
	const finger = (pointerId: number) => ({ pointerId, pointerType: 'touch' });
	does('pointerdown', 400, 400, 0, finger(1));
	does('pointerdown', 600, 400, 0, finger(2));
	const [x, y] = under(500, 400);
	does('pointermove', 700, 500, 10, finger(2));
	does('pointermove', 300, 300, 20, finger(1));
	// Twice as far from each other, near enough, about the same middle, and what was between them still is.
	expect(view.zoom).toBeCloseTo(0.26 * (Math.hypot(400, 200) / 200));
	const [nowX, nowY] = under(500, 400);
	expect([nowX, nowY].map(Math.round)).toEqual([x, y].map(Math.round));
	does('pointermove', 340, 320, 30, finger(1));
	does('pointermove', 740, 520, 40, finger(2));
	expect(under(540, 420).map(Math.round)).toEqual([x, y].map(Math.round));
});

it('goes where it was going when the stage gets another size meanwhile', () => {
	const { view, frames, size } = stage({ still: false });
	view.flyTo({ zoom: 1, panX: -200, panY: -700 });
	frames.next();
	size(1000, 700);
	expect([view.zoom, view.panX, view.panY]).toEqual([1, -200, -700]);
	expect(frames.isMoving).toBe(false);
});
