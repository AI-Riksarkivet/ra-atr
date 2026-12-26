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

/** The two networks: what the first says of the scan, and how each page that the second is asked about stands. */
function networks(kinds: number[], fold: number, turns: number[][]) {
	const columns = Float32Array.from({ length: 128 }, (_, c) => (c === fold ? 1 : 0));
	const waiting = [...turns];
	return vi.fn<RunFinder>(async (network): Promise<Record<string, Float32Array>> =>
		network === 'gutter'
			? { kinds: Float32Array.from(kinds), columns }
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
		});
		expect(run.mock.calls.map(([network, feeds]) => [network, feeds.thumbnail!.dims])).toEqual([
			['gutter', [1, 1, 384, 512]],
			['orientation', [1, 1, 512, 512]],
			['orientation', [1, 1, 512, 512]],
		]);
		expect(run.mock.calls[0]![1].shape).toEqual({
			type: 'float32',
			data: Float32Array.of(2.5),
			dims: [1],
		});
		// The left page is all red and the right one all white: the cut went where the network said.
		expect(new Set(seen(run, 1))).toEqual(new Set([76]));
		expect(new Set(seen(run, 2))).toEqual(new Set([255]));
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
		expect(run).toHaveBeenCalledTimes(3);
	});
});

it('gives the weights the names by which the graphs look for them', () => {
	for (const network of FINDER_NETWORKS) {
		const graph = readFileSync(new URL(`../graphs/${network}.onnx`, import.meta.url), 'latin1');
		expect(graph).toContain(finderWeights(network).file);
	}
});
