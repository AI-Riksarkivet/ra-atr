import * as ort from 'onnxruntime-web/wasm';
import { weightsApart } from './weights-apart';

/**
 * A model that computes on the processor, made from its file. The file is used up: its memory is let go of as soon as
 * the runtime has the weights, not when the browser gets round to it.
 *
 * One at a time: the runtime knows the file that it takes weights from by its name, and that is the same for all.
 */
export async function onProcessor(file: ArrayBuffer): Promise<ort.InferenceSession> {
	const { graph, externalData } = weightsApart(new Uint8Array(file));
	const session = await ort.InferenceSession.create(graph, {
		executionProviders: ['wasm'],
		graphOptimizationLevel: 'all',
		externalData,
	});
	file.transfer?.(0);
	return session;
}
