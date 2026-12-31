import * as ort from 'onnxruntime-web/wasm';
import { downloadAndCacheModel } from './lib/model-cache';
import { onProcessor } from './lib/on-processor';
import { FOR_THE_PROCESSOR, ortFiles } from './lib/ort-build';
import { threadsFor } from './lib/threads';
import { Pictures } from './lib/pictures';
import { preprocessYolo, cropImageData } from './lib/preprocessing';
import { watchPromises } from './lib/log/faults';
import { tell } from './lib/trouble';
import { parseYoloOutput, type Detection } from './lib/yolo';
import { inOrder, linesInRegions, type FilledRegion } from './lib/lines-in-regions';
import type { Rect } from './lib/types';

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

let modelUrl = '/models/lines.onnx';
/** What the model was trained at, on whole pages. */
const INPUT_SIZE = 1024;
const LABEL = 'text_region';

let yoloSession: ort.InferenceSession | null = null;
let ready = false;
/** The model's last run: a session does one at a time, and a page and a region can be asked for together. */
let running: Promise<unknown> = Promise.resolve();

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

/** The regions of a page that was looked at as a whole, with the lines that are in each. */
const found = new Map<string, FilledRegion[]>();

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
				found.delete(imageId);
				break;
			}

			case 'fill_regions': {
				const { imageId, regions } = e.data.payload;
				const filled = linesInRegions(await linesIn(await pictures.of(imageId)), regions, LABEL);
				found.set(imageId, filled);
				self.postMessage({
					type: 'regions_filled',
					payload: { imageId, regions: filled.map(({ lines: _, ...region }) => region) },
				});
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

const isSame = (a: Rect, b: Rect): boolean =>
	a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/** The lines in a part of a picture, or in the whole of it, where they lie in the picture. */
async function linesIn(picture: ImageData, part?: Rect): Promise<Detection[]> {
	if (!yoloSession) throw new Error('YOLO model not loaded');
	const x = Math.max(0, Math.round(part?.x ?? 0));
	const y = Math.max(0, Math.round(part?.y ?? 0));
	const w = Math.max(1, Math.min(Math.round(part?.w ?? picture.width), picture.width - x));
	const h = Math.max(1, Math.min(Math.round(part?.h ?? picture.height), picture.height - y));
	const cropped = part ? cropImageData(picture, x, y, w, h) : picture;
	const { tensor, scale, padX, padY } = preprocessYolo(cropped, INPUT_SIZE);
	const [boxes, masks] = yoloSession.outputNames;
	const input = new ort.Tensor('float32', tensor, [1, 3, INPUT_SIZE, INPUT_SIZE]);
	const session = yoloSession;
	const run = running.then(() => session.run({ [session.inputNames[0]]: input }));
	running = run.catch(() => {});
	const result = await run;
	return parseYoloOutput(
		result[boxes].data as Float32Array,
		result[boxes].dims,
		masks ? (result[masks].data as Float32Array) : null,
		masks ? result[masks].dims : null,
		w,
		h,
		scale,
		padX,
		padY,
		0.25,
		0.45,
	).map((line) => ({
		...line,
		x: line.x + x,
		y: line.y + y,
		polygon: line.polygon?.map((point) => ({ x: point.x + x, y: point.y + y })),
	}));
}

async function processNextRegion() {
	if (processingRegion || regionQueue.length === 0) return;
	processingRegion = true;

	const region = regionQueue.shift()!;
	const { imageId, regionId } = region;

	if (cancelledRegions.has(regionId)) {
		cancelledRegions.delete(regionId);
		processingRegion = false;
		processNextRegion();
		return;
	}

	try {
		if (!ready || !yoloSession) throw new Error('YOLO model not loaded');

		const kept = found.get(imageId)?.find((other) => isSame(other, region));
		const lines = kept?.lines ?? inOrder(await linesIn(await pictures.of(imageId), region));

		const prevSent = totalLinesSentPerImage.get(imageId) ?? 0;
		const startIndex = prevSent;
		totalLinesSentPerImage.set(imageId, prevSent + lines.length);

		self.postMessage({
			type: 'region_lines',
			payload: { imageId, regionId, startIndex, lines },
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
