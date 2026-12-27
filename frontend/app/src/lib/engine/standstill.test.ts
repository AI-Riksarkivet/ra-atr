// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Place } from './fit.ts';
import { watchScreen } from './standstill.ts';

let now: number;
/** What the browser calls when it draws next. */
let drawn: (() => void) | undefined;
let page: EventTarget & { hidden: boolean };

beforeEach(() => {
	now = 1000;
	drawn = undefined;
	page = Object.assign(new EventTarget(), { hidden: false });
	vi.stubGlobal('document', page);
	vi.stubGlobal('requestAnimationFrame', (draw: () => void) => {
		drawn = draw;
		return 7;
	});
	vi.stubGlobal('cancelAnimationFrame', (frame: number) => {
		if (frame === 7) drawn = undefined;
	});
	vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

/** The screen is drawn again after so many milliseconds. */
function drawAfter(...waits: number[]): void {
	for (const ms of waits) {
		now += ms;
		drawn!();
	}
}

/** The window is hidden or shown, after so many milliseconds. */
function turn(hidden: boolean, ms: number): void {
	now += ms;
	page.hidden = hidden;
	page.dispatchEvent(new Event('visibilitychange'));
}

it('the longest standstill of the screen is told, in seconds', () => {
	const ended = watchScreen('builtIn');
	drawAfter(16, 740, 16, 2260, 16);
	expect(ended()).toEqual({ stillSeconds: 2.3 });
	expect(drawn).toBeUndefined();
});

it('one that lasts to the end counts', () => {
	const ended = watchScreen('card');
	drawAfter(16);
	now += 1500;
	expect(ended()).toEqual({ stillSeconds: 1.5 });
});

it('nothing is told of one that nobody minds', () => {
	const ended = watchScreen('card');
	drawAfter(16, 499, 16);
	expect(ended()).toEqual({});
});

it('that a window is not drawn while nobody sees it is no standstill', () => {
	const ended = watchScreen('card');
	drawAfter(16);
	turn(true, 10);
	turn(false, 60_000);
	drawAfter(16);
	turn(true, 10);
	now += 60_000;
	expect(ended()).toEqual({});
	// It has stopped to listen, too.
	const asked = vi.mocked(performance.now).mockClear();
	turn(false, 10);
	expect(asked).not.toHaveBeenCalled();
});

it.each<Place | null | undefined>(['processor', null, undefined])(
	'the screen is left alone where the card does not compute: %s',
	(on) => {
		expect(watchScreen(on)()).toEqual({});
		expect(drawn).toBeUndefined();
	},
);
