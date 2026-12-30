/** Looks at scans, one at a time, and says which pages each shows (`pagesOn`). */
import * as ort from 'onnxruntime-web/wasm';
import {
	FINDER_NETWORKS,
	finderWeights,
	pagesOn,
	type FinderNetwork,
	type Finding,
} from '@ra-atr/reading';
import gutter from '@ra-atr/reading/graphs/gutter.onnx?url';
import empty from '@ra-atr/reading/graphs/empty.onnx?url';
import orientation from '@ra-atr/reading/graphs/orientation.onnx?url';
import { watchPromises } from './lib/log/faults.ts';
import { note } from './lib/log/note.ts';
import { downloadAndCacheModel } from './lib/model-cache.ts';
import { FOR_THE_PROCESSOR, ortFiles } from './lib/ort-build.ts';
import { threadsFor } from './lib/threads.ts';

export interface FinderAsk {
	id: number;
	picture: Blob;
}
export interface FinderAnswer {
	id: number;
	/** None where it went wrong. */
	finding?: Finding;
}

watchPromises();

/** A scan takes a quarter of a second with four threads; the models that read want the other cores. */
ort.env.wasm.numThreads = threadsFor(1 / 4, 4);
ort.env.wasm.wasmPaths = ortFiles(
	new URL(__ORT_BASE__, self.location.origin).href,
	FOR_THE_PROCESSOR,
);

const GRAPHS: Readonly<Record<FinderNetwork, string>> = { gutter, orientation, empty };

type Networks = Readonly<Record<FinderNetwork, ort.InferenceSession>>;

async function load(network: FinderNetwork): Promise<ort.InferenceSession> {
	const weights = finderWeights(network);
	const [graph, data] = await Promise.all([
		fetch(new URL(GRAPHS[network], self.location.href)).then((response) => {
			if (!response.ok) throw new Error(`${network}.onnx: ${response.status}`);
			return response.arrayBuffer();
		}),
		weights && downloadAndCacheModel(weights.url, network, () => {}),
	]);
	return ort.InferenceSession.create(graph, {
		executionProviders: ['wasm'],
		...(weights && data && { externalData: [{ path: weights.file, data }] }),
	});
}

/** Loaded at the first scan; after a failure, again at the next. */
let networks: Promise<Networks> | null = null;
const ready = (): Promise<Networks> =>
	(networks ??= Promise.all(FINDER_NETWORKS.map(load))
		.then(([gutter, orientation, empty]) => ({ gutter, orientation, empty }))
		.catch((error) => {
			networks = null;
			throw error;
		}));

async function look(picture: Blob): Promise<Finding> {
	const loaded = await ready();
	const bitmap = await createImageBitmap(picture);
	const { width, height } = bitmap;
	const context = new OffscreenCanvas(width, height).getContext('2d', {
		willReadFrequently: true,
	})!;
	// What is transparent is paper.
	context.fillStyle = 'white';
	context.fillRect(0, 0, width, height);
	context.drawImage(bitmap, 0, 0);
	bitmap.close();
	return pagesOn(context.getImageData(0, 0, width, height), async (network, feeds) => {
		const said = await loaded[network].run(
			Object.fromEntries(
				Object.entries(feeds).map(([name, { type, data, dims }]) => [
					name,
					new ort.Tensor(type, data, dims),
				]),
			),
		);
		return Object.fromEntries(
			Object.entries(said).map(([name, { data }]) => [name, data as Float32Array]),
		);
	});
}

/** One scan at a time. */
let last: Promise<void> = Promise.resolve();

self.onmessage = ({ data: { id, picture } }: MessageEvent<FinderAsk>) => {
	last = last.then(async () => {
		const answer = (with_: FinderAnswer) => self.postMessage(with_);
		try {
			answer({ id, finding: await look(picture) });
		} catch (error) {
			note('warning', 'scan.look', 'The pages of a scan were not looked for', { error });
			answer({ id });
		}
	});
};
