/**
 * Transcription worker for MiniCPM-OCR: a small vision-language model that reads one line a call, on WebGPU.
 *
 * It takes and sends the same messages as worker-transcribe.ts (the TrOCR worker), so the rest of the page
 * does not know which of the two it talks to. What differs is inside:
 *   - a line is cut out white outside its outline and prepared as the model's processor does (lib/minicpm);
 *   - the vision graph turns it into rows that stand for the image in a chat prompt;
 *   - the language model is called once for the prompt and once a token, its state kept on the GPU.
 */
import * as ort from 'onnxruntime-web/webgpu';
import { Certainty, hasRunAway, keptOf, sureOfLine } from '@ra-atr/reading';
import { downloadAndCacheModel } from './lib/model-cache';
import { threadsFor } from './lib/threads';
import { watchPromises } from './lib/log/faults';
import { ortFiles } from './lib/ort-build';
import { Pictures } from './lib/pictures';
import { breakdownOf } from './lib/engine/failure';
import { checkGpu, reasonOf, tell, watchGpu } from './lib/trouble';
import { ByteLevelDecoder } from './lib/tokenizer';
import { cropLine } from './lib/minicpm/crop';
import {
	pick,
	promptEmbeddings,
	promptIds,
	tokenEmbedding,
	type PackConfig,
} from './lib/minicpm/pack';
import { indexVectors, prepareLine } from './lib/minicpm/preprocess';

const DEV = import.meta.env.DEV;
watchPromises();
watchGpu();
ort.env.wasm.wasmPaths = ortFiles(new URL(__ORT_BASE__, self.location.origin).href);
// On a machine with two graphics cards, the stronger one.
ort.env.webgpu.powerPreference = 'high-performance';
// The CPU does little here: the linear-attention loops of the prompt's call.
ort.env.wasm.numThreads = threadsFor(1 / 2, 4);

let workerId = '0';
let config: PackConfig | null = null;
let vision: ort.InferenceSession | null = null;
let decoder: ort.InferenceSession | null = null;
/** The token table, [vocab, hidden] in float16. */
let table: Uint16Array | null = null;
let tokenizer: ByteLevelDecoder | null = null;
/** The decoder's state inputs and their shapes with an empty past. */
let stateShapes: { name: string; dims: number[] }[] = [];
let stateOutputs: string[] = [];
let ends = new Set<number>();
/** The address of the pack that is loaded, and the load under way or last made. */
let loadedFrom: string | null = null;
let loading: Promise<void> = Promise.resolve();

const pictures = new Pictures();

type LineRequest = {
	imageId: string;
	regionId: string;
	lineIndex: number;
	bbox: { x: number; y: number; w: number; h: number };
	polygon?: { x: number; y: number }[];
};
const lineQueue: LineRequest[] = [];
let processing = false;
const cancelledRegions = new Set<string>();

self.onmessage = async (e: MessageEvent) => {
	try {
		switch (e.data.type) {
			case 'config': {
				workerId = e.data.payload?.id ?? '0';
				break;
			}

			case 'load_models': {
				const { baseUrl, headers } = e.data.payload;
				// One load at a time, and none for what is loaded: a retry while a load is under way would
				// otherwise download and build everything a second time.
				const next = loading
					.catch(() => {})
					.then(() => (loadedFrom === baseUrl ? undefined : load(baseUrl, headers ?? {})));
				loading = next;
				await next;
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
				pictures.remove(e.data.payload.imageId);
				break;
			}

			case 'cancel_region': {
				const { regionId } = e.data.payload;
				cancelledRegions.add(regionId);
				for (let i = lineQueue.length - 1; i >= 0; i--) {
					if (lineQueue[i].regionId === regionId) lineQueue.splice(i, 1);
				}
				break;
			}
		}
	} catch (err: unknown) {
		self.postMessage({
			type: 'error',
			payload: tell(reasonOf(err)),
		});
	}
};

async function load(baseUrl: string, headers: Record<string, string>) {
	if (!('gpu' in navigator)) {
		throw new Error('This reader needs WebGPU, which this browser does not offer.');
	}
	// What an earlier load made, whole or in part, off the GPU first.
	loadedFrom = null;
	await vision?.release();
	await decoder?.release();
	vision = null;
	decoder = null;

	// The config comes from the cache like the files it describes: a browser that has the pack has all of
	// one pack. A new pack goes to a new address.
	const pack = JSON.parse(
		new TextDecoder().decode(
			await downloadAndCacheModel(`${baseUrl}/config.json`, 'config', () => {}, headers),
		),
	) as PackConfig;
	if (pack.format !== 1) throw new Error(`This page cannot read a pack of format ${pack.format}.`);

	// The loading screen has three rows for the text model: the vision graph is its "encoder", the language
	// model with its token table its "decoder".
	const parts: Record<string, Map<string, { loaded: number; total: number }>> = {};
	const fetchPart = (file: string, row: string) => {
		const files = (parts[row] ??= new Map());
		return downloadAndCacheModel(
			`${baseUrl}/${file}`,
			row,
			(p) => {
				files.set(file, { loaded: p.loaded, total: p.total });
				let loaded = 0;
				let total = 0;
				for (const f of files.values()) {
					loaded += f.loaded;
					total += f.total;
				}
				self.postMessage({
					type: 'model_status',
					payload: {
						model: row,
						status: 'downloading',
						// Not 100 before every file of the row is in.
						progress: total > 0 ? Math.min(99, Math.floor((loaded / total) * 100)) : 0,
					},
				});
			},
			headers,
		);
	};
	const loaded = (row: string) =>
		self.postMessage({
			type: 'model_status',
			payload: { model: row, status: 'loaded', progress: 100 },
		});

	const { files } = pack;
	const [visionGraph, visionData, decoderGraph, decoderData, embed, tokenizerBytes] =
		await Promise.all([
			fetchPart(files.vision.graph, 'trocr-encoder'),
			fetchPart(files.vision.data, 'trocr-encoder'),
			fetchPart(files.decoder.graph, 'trocr-decoder'),
			fetchPart(files.decoder.data, 'trocr-decoder'),
			fetchPart(files.embed, 'trocr-decoder'),
			fetchPart(files.tokenizer, 'tokenizer'),
		]);

	if (embed.byteLength !== pack.vocab * pack.hidden * 2) {
		throw new Error('The token table is not the size the config gives.');
	}
	table = new Uint16Array(embed);
	tokenizer = new ByteLevelDecoder(JSON.parse(new TextDecoder().decode(tokenizerBytes)));
	loaded('tokenizer');

	vision = await ort.InferenceSession.create(new Uint8Array(visionGraph), {
		executionProviders: ['webgpu'],
		externalData: [{ path: files.vision.data, data: new Uint8Array(visionData) }],
		graphOptimizationLevel: 'all',
	});
	loaded('trocr-encoder');

	decoder = await ort.InferenceSession.create(new Uint8Array(decoderGraph), {
		executionProviders: [{ name: 'webgpu', forceCpuNodeNames: pack.cpu_nodes }],
		externalData: [{ path: files.decoder.data, data: new Uint8Array(decoderData) }],
		graphOptimizationLevel: 'all',
		// The state goes from one call to the next without leaving the GPU; the scores are read back.
		preferredOutputLocation: 'gpu-buffer',
	});
	stateShapes = decoder.inputMetadata
		.filter((m) => m.name.startsWith('past') && m.isTensor)
		.map((m) => ({
			name: m.name,
			// An empty past: no cached tokens, one line.
			dims: (m as ort.InferenceSession.TensorValueMetadata).shape.map((d) =>
				d === 'batch_size' ? 1 : typeof d === 'string' ? 0 : d,
			),
		}));
	stateOutputs = decoder.outputNames.filter((n) => n.startsWith('present'));
	checkGpu();
	ends = new Set(pack.eos_token_ids);
	config = pack;
	loadedFrom = baseUrl;
	loaded('trocr-decoder');
	if (DEV)
		console.log(
			`[transcribe-${workerId}] MiniCPM-OCR on WebGPU: ${stateShapes.length} state tensors, ${pack.cpu_nodes.length} nodes kept on the CPU`,
		);
}

/** present_conv.0 -> past_conv.0, present.3.key -> past_key_values.3.key */
const toPast = (name: string) =>
	name.startsWith('present_')
		? name.replace('present_', 'past_')
		: name.replace('present.', 'past_key_values.');

function dispose(state: Record<string, ort.Tensor>) {
	for (const tensor of Object.values(state)) {
		if (tensor.location === 'gpu-buffer') tensor.dispose();
	}
}

/** How sure the model was of a line, as the app is told. */
const asRead = ({ words }: Certainty) => ({ confidence: sureOfLine(words), words });

async function processNext() {
	if (processing || lineQueue.length === 0) return;
	processing = true;

	const req = lineQueue.shift()!;
	const { imageId, regionId, lineIndex, bbox, polygon } = req;

	if (cancelledRegions.has(regionId)) {
		processing = false;
		processNext();
		return;
	}

	let state: Record<string, ort.Tensor> = {};
	const written: number[] = [];
	const sure = new Certainty();
	/** Whether the line ended by itself. */
	let ended = false;
	try {
		if (!config || !vision || !decoder || !table || !tokenizer)
			throw new Error('Models not loaded');
		const page = await pictures.of(imageId);

		// The line -> the rows that stand for it in the prompt.
		const t0 = performance.now();
		const line = prepareLine(cropLine(page, bbox, polygon));
		const patches = line.rows * line.cols;
		const { positionIds, mergeIndex } = indexVectors(line.rows, line.cols);
		const seen = await vision.run({
			pixel_values: new ort.Tensor('float32', line.pixelValues, [1, 3, 14, patches * 14]),
			position_ids: new ort.Tensor('int64', positionIds, [patches]),
			merge_index: new ort.Tensor('int64', mergeIndex, [patches]),
		});
		const features = seen.image_features.data as Float32Array;
		const visionTime = performance.now() - t0;

		const ids = promptIds(config, features.length / config.hidden);
		let embeds = promptEmbeddings(config, table, ids, features);
		for (const { name, dims } of stateShapes) {
			state[name] = new ort.Tensor(
				'float32',
				new Float32Array(dims.reduce((a, b) => a * b, 1)),
				dims,
			);
		}

		const decodeStart = performance.now();
		let length = ids.length; // tokens in this call
		let total = ids.length; // tokens so far
		let promptTime = 0;
		for (;;) {
			if (cancelledRegions.has(regionId)) break;
			const position = new BigInt64Array(3 * length);
			for (let r = 0; r < 3; r++) {
				for (let i = 0; i < length; i++) position[r * length + i] = BigInt(total - length + i);
			}
			const outs = await decoder.run({
				inputs_embeds: new ort.Tensor('float32', embeds, [1, length, config.hidden]),
				attention_mask: new ort.Tensor('int64', new BigInt64Array(total).fill(1n), [1, total]),
				position_ids: new ort.Tensor('int64', position, [3, 1, length]),
				...state,
			});
			// The new state is ours to dispose from here on, whatever happens to the scores.
			dispose(state);
			state = Object.fromEntries(stateOutputs.map((name) => [toPast(name), outs[name]]));
			let scores: Float32Array;
			try {
				scores = (await outs.logits.getData(true)) as Float32Array;
			} catch (err) {
				outs.logits.dispose();
				throw err;
			}
			if (!promptTime) promptTime = performance.now() - decodeStart;

			const token = pick(scores, config.vocab);
			ended = ends.has(token);
			if (ended || written.length >= config.max_new_tokens) break;
			written.push(token);
			// The whole text so far: a character can span tokens.
			const text = tokenizer.decode(written);
			sure.add(text, token, scores, config.vocab);
			self.postMessage({
				type: 'token',
				payload: { imageId, regionId, lineIndex, token: text },
			});
			if (hasRunAway(text)) break;
			embeds = tokenEmbedding(config, table, token);
			length = 1;
			total += 1;
		}

		if (!cancelledRegions.has(regionId)) {
			const all = tokenizer.decode(written);
			const text = ended ? all : all.slice(0, keptOf(all));
			sure.cut(text.length);
			if (DEV) {
				const now = performance.now();
				console.log(
					`[transcribe-${workerId} line ${lineIndex}] ${written.length} tokens, vision=${visionTime.toFixed(0)}ms, prompt(${ids.length})=${promptTime.toFixed(0)}ms, dec=${(now - decodeStart - promptTime).toFixed(0)}ms, total=${(now - t0).toFixed(0)}ms | "${text}"`,
				);
			}
			self.postMessage({
				type: 'line_done',
				payload: { imageId, regionId, lineIndex, text, ...asRead(sure) },
			});
		}
	} catch (err: unknown) {
		const reason = reasonOf(err);
		const { message } = reason;
		const breakdown = breakdownOf(reason);
		if (breakdown) self.postMessage(breakdown);
		// The line is over all the same, with what was read of it: the page waits for every line.
		if (!cancelledRegions.has(regionId)) {
			self.postMessage({
				type: 'line_done',
				payload: {
					imageId,
					regionId,
					lineIndex,
					text: tokenizer ? tokenizer.decode(written) : '',
					...asRead(sure),
					failed: message,
				},
			});
		}
	} finally {
		dispose(state);
	}

	cancelledRegions.delete(regionId);
	processing = false;
	processNext();
}
