import { flushSync } from 'svelte';
import { afterEach, expect, test, vi } from 'vitest';
import { Near } from './near.svelte.ts';

afterEach(() => vi.unstubAllGlobals());

/** A row as the list has it, and what the browser says of it. */
function rowOf(id: string) {
	const around = { called: 'what scrolls' };
	const row = { dataset: { scan: id }, closest: () => ({ parentElement: around }) };
	return { row: row as unknown as HTMLElement, around };
}

class Watcher {
	static made: Watcher[] = [];
	readonly watched = new Set<unknown>();
	constructor(
		readonly tell: (seen: { target: unknown; isIntersecting: boolean }[]) => void,
		readonly options: IntersectionObserverInit,
	) {
		Watcher.made.push(this);
	}
	observe = (row: unknown) => this.watched.add(row);
	unobserve = (row: unknown) => this.watched.delete(row);
}

test('a row is near once the browser has seen it, and stays so until it goes', () => {
	Watcher.made = [];
	vi.stubGlobal('IntersectionObserver', Watcher);
	const near = new Near();
	const [a, b] = [rowOf('V/1'), rowOf('V/2')];
	const gone = near.row(a.row);
	near.row(b.row);
	const [watcher, ...others] = Watcher.made;
	expect(others).toHaveLength(0);
	expect(watcher.options.root).toBe(a.around);

	watcher.tell([
		{ target: a.row, isIntersecting: true },
		{ target: b.row, isIntersecting: false },
	]);
	expect([near.has('V/1'), near.has('V/2')]).toEqual([true, false]);
	expect([near.isHere('V/1'), near.isHere('V/2')]).toEqual([true, false]);
	watcher.tell([{ target: a.row, isIntersecting: false }]);
	expect([near.has('V/1'), near.isHere('V/1')]).toEqual([true, false]);
	watcher.tell([{ target: a.row, isIntersecting: true }]);

	// It is made anew when it comes back: a search that is cleared brings all of them at once.
	gone?.();
	expect([near.has('V/1'), near.isHere('V/1')]).toEqual([false, false]);
	expect(watcher.watched).toEqual(new Set([b.row]));
});

test('of a row that comes near, only that row hears: a list may have thousands', () => {
	Watcher.made = [];
	vi.stubGlobal('IntersectionObserver', Watcher);
	const near = new Near();
	const rows = ['V/1', 'V/2', 'V/3'].map(rowOf);
	const heard: string[] = [];
	const stop = $effect.root(() => {
		for (const { row } of rows) {
			const id = row.dataset.scan!;
			const isNear = $derived(near.has(id));
			$effect(() => {
				heard.push(`${id} ${isNear} ${near.isHere(id)}`);
			});
			near.row(row);
		}
	});
	flushSync();
	heard.length = 0;
	Watcher.made[0].tell([{ target: rows[1].row, isIntersecting: true }]);
	flushSync();
	expect(heard).toEqual(['V/2 true true']);
	Watcher.made[0].tell([{ target: rows[1].row, isIntersecting: false }]);
	flushSync();
	expect(heard).toEqual(['V/2 true true', 'V/2 true false']);
	stop();
});

test('a list that takes the place of another one is watched in what scrolls it', () => {
	Watcher.made = [];
	vi.stubGlobal('IntersectionObserver', Watcher);
	const near = new Near();
	const [a, b] = [rowOf('V/1'), rowOf('V/1')];
	near.row(a.row)?.();
	near.row(b.row);
	expect(Watcher.made.map(({ options }) => options.root)).toEqual([a.around, b.around]);
	Watcher.made[1].tell([{ target: b.row, isIntersecting: true }]);
	expect(near.has('V/1')).toBe(true);
});
