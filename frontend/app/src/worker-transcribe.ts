import * as ort from 'onnxruntime-web/wasm';
import { Certainty, sureOfLine } from '@ra-atr/reading';
import { downloadAndCacheModel } from './lib/model-cache';
import { onProcessor } from './lib/on-processor';
import { FOR_THE_PROCESSOR, ortFiles } from './lib/ort-build';
import { threadsFor } from './lib/threads';
import { Pictures } from './lib/pictures';
import { cropImageData } from './lib/preprocessing';
import { breakdownOf } from './lib/engine/failure';
import { reasonOf, tell } from './lib/trouble';
import { watchPromises } from './lib/log/faults';
import { createTokenizer } from './lib/tokenizer';
import { readLine, shownOf, type LineModel } from './lib/trocr';

// Transcription worker: encoder + decoder, share CPU with siblings
const DEV = import.meta.env.DEV;
watchPromises();

// As ORT recommends: this is the heavy worker.
// Must be set before any InferenceSession.create() — cannot be changed after.
ort.env.wasm.numThreads = threadsFor(1 / 2, 4);
// The runtime's WebAssembly build is served by this site (static/ort, scripts/copy-runtimes.mjs): the installed
// version's files, not a CDN's.
ort.env.wasm.wasmPaths = ortFiles(
	new URL(__ORT_BASE__, self.location.origin).href,
	FOR_THE_PROCESSOR,
);
if (DEV) console.log(`[transcribe] threads: ${ort.env.wasm.numThreads}`);

let workerId = '0';
let poolSize = 1;

let modelUrls = {
	encoder: '/models/encoder.onnx',
	decoder: '/models/decoder.onnx',
	tokenizer: '/models/tokenizer.json',
};

let model: LineModel | null = null;

const pictures = new Pictures();

type LineRequest = {
	imageId: string;
	regionId: string;
	lineIndex: number;
	bbox: { x: number; y: number; w: number; h: number };
};
const lineQueue: LineRequest[] = [];
let processing = false;
const cancelledRegions = new Set<string>();

self.onmessage = async (e: MessageEvent) => {
	try {
		switch (e.data.type) {
			case 'config': {
				workerId = e.data.payload?.id ?? '0';
				poolSize = parseInt(e.data.payload?.pool ?? '1', 10);
				// Note: numThreads cannot be changed after session creation, so we don't update it here
				if (DEV) console.log(`[transcribe-${workerId}] pool: ${poolSize}`);
				break;
			}

			case 'load_models': {
				if (e.data.payload?.modelUrls) modelUrls = { ...modelUrls, ...e.data.payload.modelUrls };
				const lineImage = e.data.payload?.lineImage ?? { width: 384, height: 384 };
				const headers: Record<string, string> = e.data.payload?.headers ?? {};
				const progress = (p: { model: string; percent: number }) => {
					self.postMessage({
						type: 'model_status',
						payload: {
							model: p.model,
							status: 'downloading',
							progress: p.percent,
						},
					});
				};

				const [encoderBytes, decoderBytes, tokenizerBytes] = await Promise.all([
					downloadAndCacheModel(modelUrls.encoder, 'trocr-encoder', progress, headers),
					downloadAndCacheModel(modelUrls.decoder, 'trocr-decoder', progress, headers),
					downloadAndCacheModel(modelUrls.tokenizer, 'tokenizer', progress, headers),
				]);

				const encoder = await onProcessor(encoderBytes);
				self.postMessage({
					type: 'model_status',
					payload: { model: 'trocr-encoder', status: 'loaded' },
				});

				const decoder = await onProcessor(decoderBytes);
				self.postMessage({
					type: 'model_status',
					payload: { model: 'trocr-decoder', status: 'loaded' },
				});

				const tokenizer = createTokenizer(new TextDecoder().decode(tokenizerBytes));
				self.postMessage({
					type: 'model_status',
					payload: { model: 'tokenizer', status: 'loaded' },
				});

				model = { encoder, decoder, tokenizer, lineImage };
				self.postMessage({ type: 'ready' });
				break;
			}

			case 'add_image': {
				const { imageId, picture } = e.data.payload;
				pictures.add(imageId, picture);
				break;
			}

			case 'transcribe_line': {
				lineQueue.push(e.data.payload);
				processNext();
				break;
			}

			case 'remove_image': {
				const { imageId } = e.data.payload;
				pictures.remove(imageId);
				break;
			}

			case 'cancel_region': {
				const { regionId } = e.data.payload;
				cancelledRegions.add(regionId);
				// Remove queued lines for this region
				for (let i = lineQueue.length - 1; i >= 0; i--) {
					if (lineQueue[i].regionId === regionId) lineQueue.splice(i, 1);
				}
				break;
			}
		}
	} catch (err: unknown) {
		self.postMessage({
			type: 'error',
			payload: tell(err),
		});
	}
};

/** How sure the model was of a line, as the app is told. */
const asRead = ({ words }: Certainty) => ({ confidence: sureOfLine(words), words });

async function processNext() {
	if (processing || lineQueue.length === 0) return;
	processing = true;

	const req = lineQueue.shift()!;
	const { imageId, regionId, lineIndex, bbox } = req;

	if (cancelledRegions.has(regionId)) {
		processing = false;
		processNext();
		return;
	}

	/** What was read of the line so far, and how sure the model was of it. */
	let written = '';
	const sure = new Certainty();
	try {
		if (!model) throw new Error('Models not loaded');

		const imgData = await pictures.of(imageId);

		const origW = imgData.width;
		const origH = imgData.height;
		const shown = shownOf(bbox, model.lineImage);
		const lx = Math.max(0, Math.round(shown.x));
		const ly = Math.max(0, Math.round(shown.y));
		const lw = Math.max(1, Math.min(Math.round(shown.w), origW - lx));
		const lh = Math.max(1, Math.min(Math.round(shown.h), origH - ly));

		const lineCrop = cropImageData(imgData, lx, ly, lw, lh);
		const began = performance.now();
		for await (const text of readLine(model, lineCrop, sure)) {
			if (cancelledRegions.has(regionId)) break;
			written = text;
			self.postMessage({
				type: 'token',
				payload: { imageId, regionId, lineIndex, token: text },
			});
		}
		if (!cancelledRegions.has(regionId)) {
			if (DEV) {
				const took = (performance.now() - began).toFixed(0);
				console.log(`[transcribe-${workerId} line ${lineIndex}] ${took} ms | "${written}"`);
			}
			self.postMessage({
				type: 'line_done',
				payload: { imageId, regionId, lineIndex, text: written, ...asRead(sure) },
			});
		}
	} catch (err: unknown) {
		const reason = reasonOf(err);
		const breakdown = breakdownOf(reason);
		if (breakdown) self.postMessage(breakdown);
		// The line is over all the same, with what was read of it: the page waits for every line.
		if (!cancelledRegions.has(regionId)) {
			const { message: failed } = reason;
			self.postMessage({
				type: 'line_done',
				payload: { imageId, regionId, lineIndex, text: written, ...asRead(sure), failed },
			});
		}
	}

	cancelledRegions.delete(regionId);
	processing = false;
	processNext();
}
