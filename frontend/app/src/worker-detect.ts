import * as ort from 'onnxruntime-web/wasm';
import { downloadAndCacheModel } from './lib/model-cache';
import { onProcessor } from './lib/on-processor';
import { FOR_THE_PROCESSOR, ortFiles } from './lib/ort-build';
import { threadsFor } from './lib/threads';
import { Pictures } from './lib/pictures';
import { preprocessYolo, cropImageData } from './lib/preprocessing';
import { watchPromises } from './lib/log/faults';
import { tell } from './lib/trouble';
import { parseYoloOutput } from './lib/yolo';

// Detection worker: YOLO only, lightweight thread usage
const DEV = import.meta.env.DEV;
watchPromises();
// Lightweight, and not often at work.
ort.env.wasm.numThreads = threadsFor(1 / 4, 2);
// The runtime's WebAssembly build is served by this site (static/ort, scripts/copy-runtimes.mjs): the installed
// version's files, not a CDN's.
ort.env.wasm.wasmPaths = ortFiles(
	new URL(__ORT_BASE__, self.location.origin).href,
	FOR_THE_PROCESSOR,
);
if (DEV) console.log(`[detect] threads: ${ort.env.wasm.numThreads}`);

let modelUrl = '/models/yolo-lines.onnx';

let yoloSession: ort.InferenceSession | null = null;
let ready = false;

const pictures = new Pictures();

type RegionRequest = {
	imageId: string;
	regionId: string;
	x: number;
	y: number;
	w: number;
	h: number;
};
const regionQueue: RegionRequest[] = [];
let processingRegion = false;
const cancelledRegions = new Set<string>();

// Per-image line count for startIndex computation
const totalLinesSentPerImage = new Map<string, number>();

self.onmessage = async (e: MessageEvent) => {
	try {
		switch (e.data.type) {
			case 'load_models': {
				if (e.data.payload?.modelUrl) modelUrl = e.data.payload.modelUrl;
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

				const yoloBytes = await downloadAndCacheModel(modelUrl, 'yolo', progress, headers);
				yoloSession = await onProcessor(yoloBytes);
				if (DEV)
					console.log(
						'[detect] YOLO loaded, inputs:',
						yoloSession.inputNames,
						'outputs:',
						yoloSession.outputNames,
					);
				self.postMessage({
					type: 'model_status',
					payload: { model: 'yolo', status: 'loaded' },
				});

				ready = true;
				self.postMessage({ type: 'ready' });
				break;
			}

			case 'add_image': {
				const { imageId, picture } = e.data.payload;
				pictures.add(imageId, picture);
				break;
			}

			case 'remove_image': {
				const { imageId } = e.data.payload;
				pictures.remove(imageId);
				totalLinesSentPerImage.delete(imageId);
				break;
			}

			case 'redetect_region': {
				const { imageId, regionId, x, y, w, h } = e.data.payload;
				regionQueue.push({ imageId, regionId, x, y, w, h });
				processNextRegion();
				break;
			}

			case 'cancel_region': {
				const { regionId } = e.data.payload;
				cancelledRegions.add(regionId);
				const idx = regionQueue.findIndex((r) => r.regionId === regionId);
				if (idx >= 0) regionQueue.splice(idx, 1);
				if (DEV) console.log(`[detect] cancelled region ${regionId}`);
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

async function processNextRegion() {
	if (processingRegion || regionQueue.length === 0) return;
	processingRegion = true;

	const region = regionQueue.shift()!;
	const { imageId, regionId, x: rx, y: ry, w: rw, h: rh } = region;

	if (cancelledRegions.has(regionId)) {
		cancelledRegions.delete(regionId);
		processingRegion = false;
		processNextRegion();
		return;
	}

	try {
		if (!ready || !yoloSession) throw new Error('YOLO model not loaded');

		const imgData = await pictures.of(imageId);

		const cx = Math.max(0, Math.round(rx));
		const cy = Math.max(0, Math.round(ry));
		const cw = Math.max(1, Math.min(Math.round(rw), imgData.width - cx));
		const ch = Math.max(1, Math.min(Math.round(rh), imgData.height - cy));

		if (DEV) console.time(`[detect ${regionId}] YOLO`);
		const cropped = cropImageData(imgData, cx, cy, cw, ch);
		const { tensor: yoloInput, scale, padX, padY } = preprocessYolo(cropped, 640);
		const yoloTensor = new ort.Tensor('float32', yoloInput, [1, 3, 640, 640]);

		const yoloResult = await yoloSession.run({
			[yoloSession.inputNames[0]]: yoloTensor,
		});
		const yoloOutput = yoloResult[yoloSession.outputNames[0]];
		const protoOutput =
			yoloSession.outputNames.length > 1 ? yoloResult[yoloSession.outputNames[1]] : null;

		const detections = parseYoloOutput(
			yoloOutput.data as Float32Array,
			yoloOutput.dims,
			protoOutput ? (protoOutput.data as Float32Array) : null,
			protoOutput ? protoOutput.dims : null,
			cw,
			ch,
			scale,
			padX,
			padY,
			0.25,
			0.45,
		);

		// Offset detections back to full image coordinates
		for (const det of detections) {
			det.x += cx;
			det.y += cy;
			if (det.polygon) {
				for (const pt of det.polygon) {
					pt.x += cx;
					pt.y += cy;
				}
			}
		}

		detections.sort((a, b) => a.y - b.y || a.x - b.x);
		if (DEV) console.timeEnd(`[detect ${regionId}] YOLO`);
		if (DEV) console.log(`[detect ${regionId}] ${detections.length} lines found`);

		const prevSent = totalLinesSentPerImage.get(imageId) ?? 0;
		const startIndex = prevSent;
		totalLinesSentPerImage.set(imageId, prevSent + detections.length);

		self.postMessage({
			type: 'region_lines',
			payload: { imageId, regionId, startIndex, lines: detections },
		});
	} catch (err: unknown) {
		self.postMessage({
			type: 'error',
			payload: { ...tell(err), regionId },
		});
	}

	cancelledRegions.delete(regionId);
	processingRegion = false;
	processNextRegion();
}
