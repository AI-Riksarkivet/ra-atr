import { afterEach, expect, it, vi } from 'vitest';
import { threadsFor, threadsForPages } from './threads.ts';

const onComputer = (hardwareConcurrency: number | undefined, shares = true) => {
	vi.stubGlobal('navigator', { hardwareConcurrency });
	if (!shares) vi.stubGlobal('SharedArrayBuffer', undefined);
};
afterEach(() => vi.unstubAllGlobals());

it.each([
	['half of eight cores', 8, 1 / 2, 4],
	['no more than it can use', 64, 1 / 2, 4],
	['a quarter of ten, in whole cores', 10, 1 / 4, 2],
	['one at least', 2, 1 / 4, 1],
	['as on four cores where nothing is said of them', undefined, 1 / 2, 2],
])('a worker takes %s', (_, cores, ofCores, threads) => {
	onComputer(cores);
	expect(threadsFor(ofCores, 4)).toBe(threads);
});

it.each([
	[1, 1],
	[2, 1],
	[4, 3],
	[8, 6],
	[10, 8],
	[64, 8],
	[undefined, 3],
])('a page reader leaves some of %s cores to the person', (cores, threads) => {
	onComputer(cores);
	expect(threadsForPages()).toBe(threads);
});

it('takes one where threads cannot share a memory', () => {
	onComputer(8, false);
	expect(threadsFor(1 / 2, 4)).toBe(1);
	expect(threadsForPages()).toBe(1);
});
