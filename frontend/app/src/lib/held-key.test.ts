// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { holdBack } from './held-key.ts';

/** What the window draws, when it gets to it. */
let frames: (() => void)[] = [];
const draw = (): void => {
	for (const frame of frames.splice(0)) frame();
	vi.runAllTimers();
};

class Element {
	constructor(readonly isField: boolean) {}
	closest = () => (this.isField ? this : null);
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('Element', Element);
	vi.stubGlobal('requestAnimationFrame', (frame: () => void) => frames.push(frame));
});
afterEach(() => {
	draw();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

/** Says whether the app gets the key. */
function press(repeat: boolean, isField = false): boolean {
	const target = new Element(isField);
	const e = { repeat, target, preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() };
	holdBack(e as unknown as KeyboardEvent);
	const calls = [e.preventDefault, e.stopImmediatePropagation].map(({ mock }) => mock.calls.length);
	// The browser does nothing with it either, or both do.
	expect(new Set(calls).size).toBe(1);
	return calls[0] === 0;
}

it('a key that is held down comes again only once the last one is drawn', () => {
	expect(press(false)).toBe(true);
	expect([press(true), press(true), press(true)]).toEqual([false, false, false]);
	draw();
	expect(press(true)).toBe(true);
	expect(press(true)).toBe(false);
});

it('one that is pressed anew always counts, however busy the app is', () => {
	expect([press(false), press(false), press(false)]).toEqual([true, true, true]);
});

it('in a field every letter counts', () => {
	press(false);
	expect([press(true, true), press(true, true)]).toEqual([true, true]);
	expect(press(true)).toBe(false);
});
