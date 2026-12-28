import { flushSync } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { beginAtTop } from './from-top.svelte.ts';

/** A list that a person or the app scrolls. The browser tells of it afterwards. */
class List extends EventTarget {
	scrollTop = 0;
	readonly scrollTo = vi.fn(({ top = 0 }: ScrollToOptions) => this.scroll(top));
	scroll(to: number): void {
		this.scrollTop = to;
		this.dispatchEvent(new Event('scroll'));
	}
}

const page = $state({ id: 1, text: 'one' });
let shown = $state.raw<readonly (List | null | undefined)[]>([]);
let stop = () => {};

beforeEach(() => {
	Object.assign(page, { id: 1, text: 'one' });
	shown = [undefined];
	stop = $effect.root(() =>
		beginAtTop(
			() => page.id,
			() => shown,
		),
	);
	flushSync();
});
afterEach(() => stop());

/** This list is on the page from now on. */
function show(list: List): List {
	shown = [undefined, list];
	flushSync();
	return list;
}

function turnTo(id: number): void {
	page.id = id;
	flushSync();
}

it('a list begins at its top for each page, and stays where it is while that changes', () => {
	const list = show(new List());
	list.scroll(300);
	page.text = 'one and more';
	flushSync();
	expect(list.scrollTop).toBe(300);
	turnTo(2);
	expect(list.scrollTop).toBe(0);
	expect(list.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'instant' });
});

it('one that is at its top is left alone: to scroll it makes the browser lay out the page once more', () => {
	const list = show(new List());
	turnTo(2);
	list.scroll(300);
	list.scroll(0);
	turnTo(3);
	expect(list.scrollTo).not.toHaveBeenCalled();
	list.scroll(300);
	turnTo(4);
	turnTo(5);
	expect(list.scrollTo).toHaveBeenCalledTimes(1);
});

it('a list that has gone is followed no longer: `bind:this` leaves null where it was', () => {
	const list = show(new List());
	list.scroll(300);
	shown = [undefined, null];
	flushSync();
	turnTo(2);
	expect(list.scrollTo).not.toHaveBeenCalled();
	const next = show(new List());
	next.scroll(300);
	turnTo(3);
	expect(next.scrollTop).toBe(0);
});

it('a list that comes in the place of another is followed too, and the other one no longer', () => {
	const former = show(new List());
	former.scroll(300);
	const list = show(new List());
	list.scroll(200);
	former.scroll(100);
	turnTo(2);
	expect(list.scrollTop).toBe(0);
	expect(former.scrollTo).not.toHaveBeenCalled();
});
