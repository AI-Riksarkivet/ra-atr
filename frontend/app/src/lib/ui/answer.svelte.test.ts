import { flushSync } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lightsUp } from './answer.svelte.ts';

const animate = vi.fn();
const element = { animate } as unknown as Element;
let isLess = false;

beforeEach(() => {
	isLess = false;
	animate.mockClear();
	vi.stubGlobal('matchMedia', () => ({ matches: isLess }));
});
afterEach(() => vi.unstubAllGlobals());

/** A line that is checked, and then no longer. */
function row() {
	let state = $state<string | false>(false);
	const end = $effect.root(() => {
		lightsUp(() => state)(element);
	});
	flushSync();
	return {
		set(next: string | false) {
			state = next;
			flushSync();
		},
		end,
	};
}

it('lights up when a line is checked, and not as it is made or when that is undone', () => {
	const line = row();
	expect(animate).not.toHaveBeenCalled();
	line.set('checked');
	expect(animate).toHaveBeenCalledTimes(1);
	line.set(false);
	expect(animate).toHaveBeenCalledTimes(1);
	line.end();
});

it('stands still for whoever has asked for less motion', () => {
	isLess = true;
	const line = row();
	line.set('checked');
	expect(animate).not.toHaveBeenCalled();
	line.end();
});
