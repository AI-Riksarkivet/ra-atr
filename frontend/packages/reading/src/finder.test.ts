import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { FINDER_NETWORKS, finderWeights, pagesOn, type RunFinder } from './finder.ts';
import type { Pixels } from './thumbnail.ts';

/** A scan whose left `red` columns are red, which is 76 in gray, and whose others are white. */
function scan(width: number, height: number, red: number): Pixels {
	const data = new Uint8ClampedArray(width * height * 4).fill(255);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < red; x++) data.set([255, 0, 0], (y * width + x) * 4);
	return { data, width, height };
}

const AN_OPENING = [0.9, 0, 0, 0, 0.1, 0];
const ONE_PAGE = [0, 0, 0, 0, 1, 0];

/**
 * The networks: what the first says of the scan, how each page that the second is asked about stands, and how surely the
 * third finds something written on it.
 */
function networks(kinds: number[], fold: number, turns: number[][], written: number[] = []) {
	const columns = Float32Array.from({ length: 128 }, (_, c) => (c === fold ? 1 : 0));
	const waiting = [...turns];
	const ink = [...written];
	return vi.fn<RunFinder>(async (network): Promise<Record<string, Float32Array>> =>
		network === 'gutter'
			? { kinds: Float32Array.from(kinds), columns }
			: network === 'empty'
				? { written: Float32Array.of(ink.shift() ?? 5) }
				: { turns: Float32Array.from(waiting.shift()!) },
	);
}
const seen = (run: ReturnType<typeof networks>, ask: number) =>
	run.mock.calls[ask]![1].thumbnail!.data;

describe('pagesOn', () => {
	it('asks where the fold is, then how the page on each side of it stands', async () => {
		// The fold is said to be in the middle of column 31 of 128, which is at 24.6 of 100.
		const run = networks(AN_OPENING, 31, [
			[1, 0, 0, 0],
			[0, 0, 0, 1],
		]);
		expect(await pagesOn(scan(100, 40, 25), run)).toEqual({
			kind: 'two',
			opening: expect.closeTo(0.9),
			fold: expect.closeTo(31.5 / 128),
			turns: [0, 270],
			empty: [false, false],
		});
		expect(run.mock.calls.map(([network, feeds]) => [network, feeds.thumbnail!.dims])).toEqual([
			['gutter', [1, 1, 384, 512]],
			['orientation', [1, 1, 512, 512]],
			['empty', [1, 1, 256, 192]],
			// What lies on its side is not asked about: its writing has said so.
			['orientation', [1, 1, 512, 512]],
		]);
		expect(run.mock.calls[0]![1].shape).toEqual({
			type: 'float32',
			data: Float32Array.of(2.5),
			dims: [1],
		});
		// The left page is all red and the right one all white: the cut went where the network said.
		expect(new Set(seen(run, 1))).toEqual(new Set([76]));
		expect(new Set(seen(run, 3))).toEqual(new Set([255]));
	});

	it('says which of the pages is empty, only where that is sure', async () => {
		const upright = [1, 0, 0, 0];
		const run = networks(AN_OPENING, 64, [upright, upright], [-3.4, -3.6]);
		expect((await pagesOn(scan(64, 48, 32), run)).empty).toEqual([false, true]);
		const [left, right] = [2, 4].map((ask) => run.mock.calls[ask]!);
		expect([left![0], right![0]]).toEqual(['empty', 'empty']);
		expect(new Set(right![1].thumbnail!.data)).toEqual(new Set([255]));
	});

	it('looks at a scan of one page as a whole', async () => {
		const run = networks(ONE_PAGE, 64, [[0, 0, 1, 0]]);
		expect(await pagesOn(scan(30, 40, 15), run)).toMatchObject({ kind: 'one', turns: [180] });
		expect(run).toHaveBeenCalledTimes(2);
		expect(new Set(seen(run, 1))).toContain(76);
		expect(new Set(seen(run, 1))).toContain(255);
	});

	it('asks a network one thing at a time', async () => {
		let asked = 0;
		const run = networks(AN_OPENING, 64, [
			[1, 0, 0, 0],
			[1, 0, 0, 0],
		]);
		await pagesOn(scan(64, 48, 32), async (...ask) => {
			expect(++asked).toBe(1);
			await new Promise((done) => setTimeout(done));
			asked--;
			return run(...ask);
		});
		expect(run).toHaveBeenCalledTimes(5);
	});
});

it('gives the weights the names by which the graphs look for them', () => {
	for (const network of FINDER_NETWORKS) {
		const graph = readFileSync(new URL(`../graphs/${network}.onnx`, import.meta.url), 'latin1');
		const weights = finderWeights(network);
		if (weights) expect(graph).toContain(weights.file);
		else expect(graph).not.toContain('.safetensors');
	}
});
