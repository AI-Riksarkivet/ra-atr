import { flushSync } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { comesSoftly, lightsUp } from './answer.svelte.ts';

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

it('lets the text of a line come in softly once, however often its row is made', () => {
	const make = (isNew: boolean) =>
		$effect.root(() => {
			comesSoftly(
				() => true,
				() => isNew,
			)(element);
		});
	const written = make(true);
	flushSync();
	expect(animate).toHaveBeenCalledTimes(1);
	written();
	const again = make(false);
	flushSync();
	expect(animate).toHaveBeenCalledTimes(1);
	again();
});
