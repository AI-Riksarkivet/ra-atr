/** Runs the two small networks that see which pages a scan shows (`pagesOn`), on the processor. */
import {
	finderWeights,
	pagesOn,
	type FinderNetwork,
	type Finding,
	type Pixels,
	type RunFinder,
} from '@ra-atr/reading';
import gutter from '@ra-atr/reading/graphs/gutter.onnx' with { type: 'file' };
import orientation from '@ra-atr/reading/graphs/orientation.onnx' with { type: 'file' };
import runtime from 'onnxruntime-web/ort-wasm-simd-threaded.wasm' with { type: 'file' };
import * as ort from 'onnxruntime-web/wasm';

// They are small: a second thread would save nothing, and needs a worker that bun has to be told how to start.
ort.env.wasm.numThreads = 1;

const GRAPHS: Readonly<Record<FinderNetwork, string>> = { gutter, orientation };

async function start(network: FinderNetwork): Promise<ort.InferenceSession> {
	const { file, url } = finderWeights(network);
	const answer = await fetch(url);
	if (!answer.ok) throw new Error(`The page finder's weights are not to be had: ${answer.status}.`);
	// It would look for its own file beside its code, and there is none where the server is one file.
	ort.env.wasm.wasmBinary ??= await Bun.file(runtime).arrayBuffer();
	return ort.InferenceSession.create(await Bun.file(GRAPHS[network]).bytes(), {
		executionProviders: ['wasm'],
		externalData: [{ path: file, data: await answer.arrayBuffer() }],
	});
}

/** The networks that are started, or being started: once for all requests. */
const started = new Map<FinderNetwork, Promise<ort.InferenceSession>>();

function sessionOf(network: FinderNetwork): Promise<ort.InferenceSession> {
	const known = started.get(network);
	if (known) return known;
	const session = start(network);
	started.set(network, session);
	// One that did not start is tried again when it is next needed.
	session.catch(() => started.delete(network));
	return session;
}

const run: RunFinder = async (network, feeds) => {
	const session = await sessionOf(network);
	const given = Object.fromEntries(
		Object.entries(feeds).map(([name, { type, data, dims }]) => [
			name,
			new ort.Tensor(type, data as never, dims),
		]),
	);
	const said = await session.run(given);
	return Object.fromEntries(
		Object.entries(said).map(([name, { data }]) => [name, data as Float32Array]),
	);
};

let before: Promise<unknown> = Promise.resolve();

/** Which pages the scan shows. One scan after the other: a session answers one ask at a time. */
export function findPages(scan: Pixels): Promise<Finding> {
	const found = before.then(() => pagesOn(scan, run));
	before = found.catch(() => {});
	return found;
}
