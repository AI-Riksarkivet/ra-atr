import { overhear } from '#lib/log/note.ts';
import { failureOf } from './engine/failure';
import { isGpuServerEnabled, gpuDetectLayout, gpuDetectLines, gpuTranscribe } from './gpu-client';
import { getModelUrls, getModelFetchHeaders, type ModelProfile } from './model-config';
import type { LayoutRegion } from './rtmdet';
import { MODEL_BROKEN, named, tell, untold, type Told } from './trouble';
import type { BBox, Rect } from './types';

interface WorkerReadyMessage {
	type: 'ready';
}
interface WorkerModelStatusMessage {
	type: 'model_status';
	payload: { model: string; status: string; progress?: number };
}
interface WorkerErrorMessage {
	type: 'error';
	/** `regionId`: the region that failed, where the failure is one region's. */
	payload: Told & { regionId?: string };
}
interface WorkerRegionLinesMessage {
	type: 'region_lines';
	payload: { imageId: string; regionId: string; startIndex: number; lines: BBox[] };
}
interface WorkerTokenMessage {
	type: 'token';
	payload: { imageId: string; regionId: string; lineIndex: number; token: string };
}
/** What was read of a line. */
export interface ReadLine {
	text: string;
	/** How sure the model was of it, 0 to 1 (confidence.ts). */
	confidence: number;
	/** The same of each of its words, where the model says. */
	words?: number[];
	/** Why the line could not be read to its end; `text` is what was read before. */
	failed?: string;
}
interface WorkerLineDoneMessage {
	type: 'line_done';
	payload: {
		imageId: string;
		regionId: string;
		lineIndex: number;
	} & ReadLine;
}
interface WorkerLayoutResultMessage {
	type: 'layout_result';
	payload: { imageId: string; regions: LayoutRegion[] };
}
interface WorkerRegionsFilledMessage {
	type: 'regions_filled';
	payload: { imageId: string; regions: LayoutRegion[] };
}

type DetectWorkerMessage =
	| WorkerReadyMessage
	| WorkerModelStatusMessage
	| WorkerErrorMessage
	| WorkerRegionLinesMessage
	| WorkerRegionsFilledMessage;

type TranscribeWorkerMessage =
	| WorkerReadyMessage
	| WorkerModelStatusMessage
	| WorkerErrorMessage
	| WorkerTokenMessage
	| WorkerLineDoneMessage;

type LayoutWorkerMessage =
	| WorkerReadyMessage
	| WorkerModelStatusMessage
	| WorkerErrorMessage
	| WorkerLayoutResultMessage;

/** Each worker holds a copy of the text model of its own: gigabytes. */
const TRANSCRIBE_WORKERS = 1;

export class HTRWorkerState {
	modelsReady = $state<boolean>(false);
	/** What went wrong with the page that is read, or with the load. */
	error = $state.raw<Error | null>(null);
	modelProgress = $state<Record<string, number>>({});

	/** All regions currently being transcribed */
	pendingRegions = $state<Set<string>>(new Set());
	/** Image IDs with active transcription */
	pendingImageIds = $state<Set<string>>(new Set());
	/** Lines that are found and not read yet. */
	private pendingLines = $state(0);
	/** Regions whose lines are still looked for. */
	private unsearched = $state(0);

	/** The workers are made by `loadModels`: a visit that reads nothing, or reads on a server, starts none. */
	private detectWorker: Worker | null = null;
	private layoutWorker: Worker | null = null;
	private transcribeWorkers: Worker[] = [];
	private nextWorker = 0;
	private regionCounter = 0;

	private detectReady = false;
	private transcribeReadyCount = 0;
	private layoutReady = $state(false);
	running = $state(false);
	/** The page whose regions are looked for, while `running`. */
	private lookingAt: string | null = null;
	private abort = new AbortController();
	private waiting: (() => void)[] = [];
	/** The load under way. */
	private loading: { done: () => void; failed: (error: Error) => void } | null = null;

	// Callbacks for multi-image routing
	/** Returns array of assigned line IDs (one per bbox) */
	onRegionDetected:
		| ((imageId: string, regionId: string, startIndex: number, lines: BBox[]) => number[])
		| null = null;
	onRegionComplete: ((imageId: string, regionId: string) => void) | null = null;
	onLineComplete: ((imageId: string, lineIndex: number, read: ReadLine) => void) | null = null;
	/** While a line is read: its text so far, whole. */
	onToken: ((imageId: string, lineIndex: number, text: string) => void) | null = null;
	onLayoutDetected: ((imageId: string, regions: LayoutRegion[]) => void) | null = null;

	/** Every region from its request to its last line: its page, and its lines once they are found. */
	private regions = new Map<string, { imageId: string; total: number; done: number }>();
	/** The pages' pictures, for workers that are started later, and for the GPU server. */
	private pictures = new Map<string, Blob>();

	/** A worker that dies tells only this, and answers nothing any more. */
	private watched(worker: Worker, name: string): Worker {
		overhear(worker, name);
		worker.onerror = ({ message }) => this.fail(named(MODEL_BROKEN, message || 'A worker died.'));
		return worker;
	}

	private createDetectWorker(): Worker {
		const worker = this.watched(
			new Worker(new URL('../worker-detect.ts', import.meta.url), { type: 'module' }),
			'lines',
		);
		worker.onmessage = (e: MessageEvent) => this.handleDetectMessage(e.data);
		return worker;
	}

	private createTranscribeWorkers(reader: ModelProfile['reader'], count: number) {
		// One worker file a kind of reader; both take and send the same messages. The URLs are written out
		// so that Vite finds both workers.
		for (let i = 0; i < count; i++) {
			const worker = this.watched(
				reader === 'minicpm'
					? new Worker(new URL('../worker-transcribe-minicpm.ts', import.meta.url), {
							type: 'module',
						})
					: new Worker(new URL('../worker-transcribe.ts', import.meta.url), {
							type: 'module',
						}),
				'text of lines',
			);
			worker.onmessage = (e: MessageEvent) => this.handleTranscribeMessage(e.data);
			// Send worker config (id/pool) — used to be URL params but that broke Vite's worker detection
			worker.postMessage({
				type: 'config',
				payload: { id: String(i), pool: String(count) },
			});
			this.transcribeWorkers.push(worker);
		}
	}

	/** What a transcription worker is told to load. */
	private transcribeModels(profile: ModelProfile, headers: Record<string, string>) {
		if (profile.reader === 'minicpm') return { baseUrl: profile.baseUrl, headers };
		const urls = getModelUrls(profile);
		return {
			modelUrls: { encoder: urls.encoder, decoder: urls.decoder, tokenizer: urls.tokenizer },
			lineImage: profile.lineImage,
			headers,
		};
	}

	private handleDetectMessage(msg: DetectWorkerMessage) {
		switch (msg.type) {
			case 'ready':
				this.detectReady = true;
				// Pages opened before the models were there.
				for (const [imageId, picture] of this.pictures)
					this.detectWorker?.postMessage({ type: 'add_image', payload: { imageId, picture } });
				this.checkAllReady();
				break;
			case 'model_status':
				if (msg.payload.progress !== undefined) {
					this.modelProgress[msg.payload.model] = msg.payload.progress;
				}
				break;
			case 'error':
				this.fail(untold(msg.payload));
				if (msg.payload.regionId) this.endRegion(msg.payload.regionId);
				else {
					this.running = false;
					this.settle();
				}
				break;
			case 'regions_filled': {
				const { imageId, regions } = msg.payload;
				if (!this.running || this.lookingAt !== imageId) break;
				// `onLayoutDetected` asks for each region (`transcribeRegion`) before the page's own part is over, so
				// that `busy` holds from the page to its last line.
				this.onLayoutDetected?.(imageId, regions);
				this.running = false;
				this.settle();
				break;
			}
			case 'region_lines': {
				const { imageId, regionId, startIndex, lines } = msg.payload;
				// Cancelled while its lines were looked for.
				if (!this.regions.has(regionId)) break;
				const assignedIds = this.onRegionDetected?.(imageId, regionId, startIndex, lines) ?? [];
				if (!this.startLines(regionId, lines.length)) break;

				// Distribute lines round-robin using assigned line IDs
				const poolSz = this.transcribeWorkers.length;
				for (let i = 0; i < lines.length; i++) {
					const det = lines[i];
					const lineIndex = assignedIds[i] ?? startIndex + i;
					const worker = this.transcribeWorkers[this.nextWorker % poolSz];
					this.nextWorker++;
					worker.postMessage({
						type: 'transcribe_line',
						payload: {
							imageId,
							regionId,
							lineIndex,
							bbox: { x: det.x, y: det.y, w: det.w, h: det.h },
							// The line's outline: MiniCPM-OCR reads the line white outside it.
							polygon: det.polygon,
						},
					});
				}
				break;
			}
		}
	}

	private handleTranscribeMessage(msg: TranscribeWorkerMessage) {
		switch (msg.type) {
			case 'ready':
				this.transcribeReadyCount++;
				this.checkAllReady();
				break;
			case 'model_status':
				if (msg.payload.progress !== undefined) {
					this.modelProgress[msg.payload.model] = msg.payload.progress;
				}
				break;
			case 'error':
				this.fail(untold(msg.payload));
				break;
			case 'token': {
				const { imageId, lineIndex, token } = msg.payload;
				this.onToken?.(imageId, lineIndex, token);
				break;
			}
			case 'line_done': {
				const { regionId, lineIndex, imageId: _, ...read } = msg.payload;
				this.endLine(regionId, lineIndex, read);
				break;
			}
		}
	}

	/** Whether a page or a region is being read, from the request to its last line. */
	get busy(): boolean {
		return this.running || this.pendingRegions.size > 0;
	}

	/** How many lines are still to be read; null while lines are looked for, since more may be found. */
	get linesLeft(): number | null {
		return this.running || this.unsearched > 0 ? null : this.pendingLines;
	}

	private beginRegion(imageId: string, regionId: string) {
		this.regions.set(regionId, { imageId, total: 0, done: 0 });
		this.pendingRegions = new Set([...this.pendingRegions, regionId]);
		this.pendingImageIds = new Set([...this.pendingImageIds, imageId]);
		this.unsearched++;
	}

	/** The region's lines are found and about to be read; false, and the region over, when it has none. */
	private startLines(regionId: string, count: number): boolean {
		const region = this.regions.get(regionId);
		if (!region) return false;
		if (count === 0) {
			this.endRegion(regionId);
			return false;
		}
		region.total = count;
		this.unsearched--;
		this.pendingLines += count;
		return true;
	}

	private endLine(regionId: string, lineIndex: number, read: ReadLine) {
		const region = this.regions.get(regionId);
		// Cancelled: the page holds no such line any more.
		if (!region) return;
		this.pendingLines = Math.max(0, this.pendingLines - 1);
		region.done++;
		this.onLineComplete?.(region.imageId, lineIndex, read);
		if (region.done >= region.total) this.endRegion(regionId);
	}

	/** A region is over: read, failed or cancelled. Lines of it that were not read are waited for no longer. */
	private endRegion(regionId: string) {
		const region = this.regions.get(regionId);
		if (!region) return;
		this.regions.delete(regionId);
		if (region.total === 0) this.unsearched--;
		this.pendingLines = Math.max(0, this.pendingLines - (region.total - region.done));
		const regions = new Set(this.pendingRegions);
		regions.delete(regionId);
		this.pendingRegions = regions;
		if (![...this.regions.values()].some(({ imageId }) => imageId === region.imageId)) {
			const images = new Set(this.pendingImageIds);
			images.delete(region.imageId);
			this.pendingImageIds = images;
		}
		this.onRegionComplete?.(region.imageId, regionId);
		this.settle();
	}

	private settle() {
		if (this.busy) return;
		for (const done of this.waiting.splice(0)) done();
	}

	/** Resolves when nothing is being read: at once, or when the last line of the last region is over. */
	whenIdle(): Promise<void> {
		return this.busy ? new Promise((resolve) => this.waiting.push(resolve)) : Promise.resolve();
	}

	private checkAllReady() {
		if (this.detectReady && this.layoutReady && this.transcribeReadyCount >= TRANSCRIBE_WORKERS) {
			this.modelsReady = true;
			this.loading?.done();
			this.loading = null;
		}
	}

	/** Something went wrong: with the loading while there is one, else with the reading. */
	private fail(error: Error) {
		this.error = error;
		this.loading?.failed(error);
		this.loading = null;
		// It is not about the page: nothing that waits can be read either.
		if (failureOf(error).trouble) this.stopAll();
	}

	/** Load a profile's models. Rejects when one of them cannot be had. `unload` before another try or profile. */
	loadModels(profile: ModelProfile): Promise<void> {
		if (this.modelsReady) return Promise.resolve();
		this.startLoading(profile);
		return new Promise((done, failed) => {
			this.loading = { done, failed };
		});
	}

	private startLoading(profile: ModelProfile) {
		if (this.transcribeWorkers.length === 0) {
			this.createTranscribeWorkers(profile.reader, TRANSCRIBE_WORKERS);
			for (const [imageId, picture] of this.pictures) {
				for (const w of this.transcribeWorkers) {
					w.postMessage({ type: 'add_image', payload: { imageId, picture } });
				}
			}
		}

		// Create layout worker eagerly
		if (!this.layoutWorker) {
			this.layoutWorker = this.watched(
				new Worker(new URL('../worker-layout.ts', import.meta.url), { type: 'module' }),
				'regions',
			);
			this.layoutWorker.onmessage = (e: MessageEvent) => this.handleLayoutMessage(e.data);
		}

		this.detectWorker ??= this.createDetectWorker();

		const { yolo, layout } = getModelUrls(profile);
		this.detectWorker.postMessage({
			type: 'load_models',
			payload: { modelUrl: yolo, headers: getModelFetchHeaders(yolo) },
		});
		this.layoutWorker.postMessage({
			type: 'load_model',
			payload: { modelUrl: layout, headers: getModelFetchHeaders(layout) },
		});
		const models = this.transcribeModels(profile, getModelFetchHeaders(profile.baseUrl));
		for (const w of this.transcribeWorkers) w.postMessage({ type: 'load_models', payload: models });
	}

	removeImage(imageId: string) {
		this.pictures.delete(imageId);
		const msg = { type: 'remove_image', payload: { imageId } };
		this.detectWorker?.postMessage(msg);
		this.layoutWorker?.postMessage(msg);
		for (const w of this.transcribeWorkers) w.postMessage(msg);
	}

	addImage(imageId: string, picture: Blob) {
		this.pictures.set(imageId, picture);

		// Only send to workers if they're initialized (not in GPU-only mode)
		const msg = { type: 'add_image', payload: { imageId, picture } };
		if (this.detectReady) this.detectWorker?.postMessage(msg);
		for (const w of this.transcribeWorkers) w.postMessage(msg);
	}

	transcribeRegion(imageId: string, x: number, y: number, w: number, h: number): string {
		this.regionCounter++;
		const regionId = `region-${this.regionCounter}`;
		this.beginRegion(imageId, regionId);

		if (isGpuServerEnabled()) {
			void this.readOnServer(imageId, regionId, { x, y, w, h });
			return regionId;
		}

		this.detectWorker?.postMessage({
			type: 'redetect_region',
			payload: { imageId, regionId, x, y, w, h },
		});
		return regionId;
	}

	/** Read a line that is known already, as it stands, under its own id. */
	transcribeLine(imageId: string, lineId: number, { x, y, w, h, polygon }: BBox): void {
		const regionId = `region-${++this.regionCounter}`;
		this.beginRegion(imageId, regionId);
		this.startLines(regionId, 1);
		if (isGpuServerEnabled()) {
			void this.readLineOnServer({ imageId, regionId, lineId, bbox: { x, y, w, h } });
			return;
		}
		this.transcribeWorkers[0]?.postMessage({
			type: 'transcribe_line',
			payload: { imageId, regionId, lineIndex: lineId, bbox: { x, y, w, h }, polygon },
		});
	}

	private async readLineOnServer({
		imageId,
		regionId,
		lineId,
		bbox,
	}: {
		imageId: string;
		regionId: string;
		lineId: number;
		bbox: Rect;
	}) {
		const { signal } = this.abort;
		try {
			const read = await gpuTranscribe(this.pictures.get(imageId)!, bbox, signal);
			this.endLine(regionId, lineId, read);
		} catch (error) {
			// Stopped by the person: the region is gone already, and this says nothing.
			const { message: failed } = tell(error);
			if (failureOf(error as Error).trouble) this.fail(error as Error);
			else this.endLine(regionId, lineId, { text: '', confidence: 0, failed });
		}
	}

	private async readOnServer(
		imageId: string,
		regionId: string,
		rect: { x: number; y: number; w: number; h: number },
	) {
		const picture = this.pictures.get(imageId);
		if (!picture) return this.endRegion(regionId);
		const { signal } = this.abort;
		try {
			const { lines } = await gpuDetectLines(picture, rect, signal);
			if (!this.regions.has(regionId)) return;
			const startIndex = this._getNextLineIndex(imageId, lines.length);
			const assignedIds = this.onRegionDetected?.(imageId, regionId, startIndex, lines) ?? [];
			if (!this.startLines(regionId, lines.length)) return;

			// Every line at once: the server batches them, which keeps its GPU busy.
			await Promise.all(
				lines.map(({ x, y, w, h }, i) => {
					const lineId = assignedIds[i] ?? startIndex + i;
					return this.readLineOnServer({ imageId, regionId, lineId, bbox: { x, y, w, h } });
				}),
			);
		} catch (error) {
			if (signal.aborted) return;
			this.fail(error as Error);
			this.endRegion(regionId);
		}
	}

	private _gpuLineCounters = new Map<string, number>();
	private _getNextLineIndex(imageId: string, count: number): number {
		const prev = this._gpuLineCounters.get(imageId) ?? 0;
		this._gpuLineCounters.set(imageId, prev + count);
		return prev;
	}

	/** Run full pipeline on an image (layout → lines → transcription) */
	async run(imageId: string) {
		const picture = this.pictures.get(imageId);
		if (this.running || !picture) return;

		if (isGpuServerEnabled()) {
			const { signal } = this.abort;
			this.running = true;
			try {
				const { regions } = await gpuDetectLayout(picture, signal);
				// Lines and text follow: `onLayoutDetected` asks for each region (`transcribeRegion`).
				if (!signal.aborted) this.onLayoutDetected?.(imageId, regions);
			} catch (error) {
				if (!signal.aborted) this.fail(error as Error);
			} finally {
				if (!signal.aborted) {
					this.running = false;
					this.settle();
				}
			}
			return;
		}

		// WASM path
		if (!this.layoutWorker || !this.layoutReady) return;
		this.running = true;
		this.lookingAt = imageId;
		this.layoutWorker.postMessage({ type: 'add_image', payload: { imageId, picture } });
		this.layoutWorker.postMessage({
			type: 'detect_layout',
			payload: { imageId },
		});
	}

	private handleLayoutMessage(msg: LayoutWorkerMessage) {
		switch (msg.type) {
			case 'ready':
				this.layoutReady = true;
				this.checkAllReady();
				break;
			case 'model_status':
				if (msg.payload.progress !== undefined) {
					this.modelProgress['layout'] = msg.payload.progress;
				}
				break;
			case 'layout_result': {
				const { imageId, regions } = msg.payload;
				// Stopped while the page was looked at; another page may be under way by now.
				if (!this.running || this.lookingAt !== imageId) break;
				// The regions alone are not all of the page: the other model looks for lines beside them as well.
				this.detectWorker?.postMessage({ type: 'fill_regions', payload: { imageId, regions } });
				break;
			}
			case 'error':
				this.running = false;
				this.fail(untold(msg.payload));
				this.settle();
				break;
		}
	}

	cancelRegion(regionId: string) {
		this.detectWorker?.postMessage({
			type: 'cancel_region',
			payload: { regionId },
		});
		for (const w of this.transcribeWorkers) {
			w.postMessage({ type: 'cancel_region', payload: { regionId } });
		}
		this.endRegion(regionId);
	}

	/** Stop: requests to a server are given up, and regions that are not read yet are dropped. */
	stopAll() {
		this.abort.abort();
		this.abort = new AbortController();
		this.running = false;
		for (const regionId of this.pendingRegions) this.cancelRegion(regionId);
		this.settle();
	}

	/** Close the workers, which frees the models' memory, and be as before any model was loaded. */
	unload() {
		this.loading?.failed(new DOMException('Closed', 'AbortError'));
		this.loading = null;
		this.stopAll();
		this.detectWorker?.terminate();
		this.layoutWorker?.terminate();
		for (const w of this.transcribeWorkers) w.terminate();
		this.detectWorker = null;
		this.layoutWorker = null;
		this.transcribeWorkers = [];
		this.detectReady = false;
		this.layoutReady = false;
		this.transcribeReadyCount = 0;
		this.modelsReady = false;
		this.modelProgress = {};
		this.error = null;
	}
}
