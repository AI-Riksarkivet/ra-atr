import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InView } from './in-view.svelte.ts';

/** Stands in for the browser's own, which says what of what it watches has come into view or gone. */
let tell: (seen: { target: unknown; isIntersecting: boolean }[]) => void;
const watched = new Set<unknown>();

beforeEach(() => {
	watched.clear();
	vi.stubGlobal(
		'IntersectionObserver',
		class {
			observe = (row: unknown) => void watched.add(row);
			unobserve = (row: unknown) => void watched.delete(row);
			constructor(seen: typeof tell) {
				tell = seen;
			}
		},
	);
});
afterEach(() => vi.unstubAllGlobals());

it('knows which rows a person can see, until they are gone from the list', () => {
	const inView = new InView();
	const [first, second] = [{}, {}] as Element[];
	const leave = inView.row('first')(first);
	inView.row('second')(second);
	expect([inView.has('first'), inView.has('second')]).toEqual([false, false]);
	tell([
		{ target: first, isIntersecting: true },
		{ target: second, isIntersecting: false },
	]);
	expect([inView.has('first'), inView.has('second')]).toEqual([true, false]);
	tell([
		{ target: first, isIntersecting: false },
		{ target: second, isIntersecting: true },
	]);
	expect([inView.has('first'), inView.has('second')]).toEqual([false, true]);
	tell([{ target: first, isIntersecting: true }]);
	leave?.();
	expect([inView.has('first'), [...watched]]).toEqual([false, [second]]);
});
