/**
 * The one wrapper every canvas's frames are timed by (#62), so the atlas, the knowledge graph, the time strip, the image
 * stage and the labeling canvas report like for like. Made only while the performance readout is on (`perf.ts`).
 *
 * **The six phases of a frame.** A canvas draws on demand, so a frame is one draw it was asked for:
 * - `wait`: from the request (`request`: a pointer event, a video frame presented, data arriving, a draw scheduled) to
 *   the frame's work beginning. A frame nobody announced has no wait sample.
 * - `prepare`: the app's CPU work for the frame, from `begin` to `encode`, less the uploads made inside it, plus the
 *   work done for it before it began (`carry`: a time strip's packing of its rows, the labeling canvas's read of a table).
 * - `upload`: every write of a buffer or a texture the canvas made to its GPU device since the frame before
 *   (`tapUploads`), as milliseconds, calls and bytes. On the device the hand-written canvases share, a write is the
 *   canvas's whose frame is open, or whose upload outside a frame runs through `uploading`.
 * - `encode`: building the GPU commands up to their submission, from `encode` to `end`, less the uploads inside it.
 * - `gpu`: the render passes' own begin and end timestamps, where the adapter offers `timestamp-query`.
 * - `done`: from the submission to the GPU reporting the work finished (`GPUQueue.onSubmittedWorkDone`). It includes
 *   the delivery of that callback and waiting behind the frames submitted before it, so it is a latency bound.
 *
 * `prepare + upload + encode` is the frame's CPU time on the main thread; one over 16.7 ms is a stall, kept with its
 * phases so the scripts the browser names for it (`perf.ts`, long animation frames) can be set beside it.
 */
import {
	distribution,
	frameRate,
	Ring,
	smallestStep,
	STALL_MS,
	tally,
	WINDOW,
	type Distribution,
	type Tally,
} from './perf-stats.ts';

/** The GPU adapter a canvas's device is on, as the browser describes it. */
export interface AdapterReading {
	vendor: string;
	architecture: string;
	device: string;
	description: string;
	/** The browser's own word, where it gives one (`GPUAdapterInfo.isFallbackAdapter`). */
	isFallbackAdapter: boolean | null;
	/** Whether the adapter renders on the CPU, and what says so. */
	software: boolean;
	softwareBy: string | null;
}

/** One phase of a canvas's frames: what it covers, and its distribution over the window, in milliseconds. */
export interface PhaseReading {
	about: string;
	ms: Distribution | null;
}

/** One frame's CPU cost, by phase. */
export interface FrameCost {
	prepareMs: number;
	uploadMs: number;
	uploadCalls: number;
	uploadBytes: number;
	encodeMs: number;
}

/** A frame whose CPU time was over 16.7 ms. `at` and `until` are on `performance.now()`'s clock. */
export interface Stall extends FrameCost {
	at: number;
	until: number;
	cpuMs: number;
}

/** One canvas's readings. */
export interface CanvasReading {
	name: string;
	renderer: 'typegpu' | 'stage' | null;
	canvas: { cssWidth: number; cssHeight: number; width: number; height: number } | null;
	adapter: AdapterReading | null;
	/** What its last frame drew, by name. */
	drawn: Record<string, number>;
	drawCalls: number | null;
	/** Frames since the canvas started. */
	frames: number;
	/** Of those, the frames the canvas built its geometry again for; the rest drew what it held. Null for a canvas that
	 *  reports none (one that holds no geometry between frames, or does not count). */
	rebuilds: number | null;
	/** Frames a second while it produces them; null while it is idle. */
	rate: number | null;
	/** The same six phases on every canvas, each over the last `window` frames. */
	phases: {
		wait: PhaseReading;
		prepare: PhaseReading & {
			/** The part of prepare done before the frame began and counted in it, over the frames that had any. */
			carriedMs: Distribution | null;
		};
		upload: PhaseReading & {
			/** Calls and bytes a frame, over the window, and since the canvas started. */
			calls: Tally | null;
			bytes: Tally | null;
			totalCalls: number;
			totalBytes: number;
		};
		encode: PhaseReading;
		gpu: PhaseReading & {
			/** The smallest step between two of its samples: what the timestamps are rounded to, at most. */
			resolutionMs: number | null;
		};
		done: PhaseReading & {
			/** The most frames submitted and not yet done at once, over the window: 1 means none waited behind another. */
			backlogMax: number | null;
		};
	};
	/** `prepare + upload + encode` of each frame: its time on the main thread. */
	cpuMs: Distribution | null;
	/** The frames whose CPU time was over 16.7 ms since the canvas started, and the latest of them. */
	stalls: { count: number; recent: Stall[] };
}

/** Named in an adapter's description when it renders on the CPU. */
const SOFTWARE = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render/i;

function adapterOf(device: GPUDevice): AdapterReading | null {
	const info: GPUAdapterInfo | undefined = device.adapterInfo;
	if (!info) return null;
	const fallback = typeof info.isFallbackAdapter === 'boolean' ? info.isFallbackAdapter : null;
	const named = SOFTWARE.exec(
		[info.vendor, info.architecture, info.device, info.description].join(' '),
	);
	return {
		vendor: info.vendor,
		architecture: info.architecture,
		device: info.device,
		description: info.description,
		isFallbackAdapter: fallback,
		software: fallback === true || named !== null,
		softwareBy:
			fallback === true ? 'isFallbackAdapter' : named !== null ? `named "${named[0]}"` : null,
	};
}

const WAIT =
	'from the request for the frame (a pointer event, a video frame presented, data arriving, a draw scheduled) to its work beginning; a frame nobody announced has no sample';
const UPLOAD =
	'every write of a buffer or a texture this canvas made to its GPU device since the frame before (queue.writeBuffer, queue.writeTexture, queue.copyExternalImageToTexture, and a buffer created mapped, from its creation to its unmap), in milliseconds, calls and bytes; an external image is counted at 4 bytes a texel. On the device the atlas, the graph and the time strip share, a write is the canvas’s whose frame or whose own upload was running when it was made';
const DONE =
	'a latency bound, not a cost: from the submission to the GPU reporting the work finished (queue.onSubmittedWorkDone), which includes that callback’s delivery (a floor of a few milliseconds) and waiting behind the frames submitted before (backlogMax); the time to the screen is not in it';
const TYPEGPU_PREPARE =
	'the app’s CPU work from the start of the draw to the command encoder, less the uploads inside it, plus the work done for the frame before it began (carriedMs: a time strip’s packing of its rows and of what its view shows too narrow to draw)';
const TYPEGPU_ENCODE =
	'from the command encoder to the submit: the render pass and its draw calls, less the uploads inside it';
const STAGE_PREPARE =
	'the app’s own work before the frame is encoded, less the uploads inside it: the stage’s view, a video frame’s copy into the picture’s texture, the annotation layer’s culling, its shapes packed and the masks’ pass a moved view runs when a mask waits; with the work done for the frame before it began (carriedMs); zero for a render no rebuild led to';
const STAGE_ENCODE =
	'the stage’s one render pass to its submit: the picture and every layer over it recording their draws, less the uploads inside it';

/** How many stalls a canvas keeps for its reading. */
const STALLS_KEPT = 16;

/**
 * Count every upload to `device`: its queue's three writes, and a buffer created mapped, timed from its creation to
 * its unmap. The device's own methods are covered on that one instance and show
 * through again when the returned function is called.
 */
function tapUploads(device: GPUDevice, record: (ms: number, bytes: number) => void): () => void {
	const queue = device.queue;
	const writeBuffer = queue.writeBuffer;
	const writeTexture = queue.writeTexture;
	const copyExternal = queue.copyExternalImageToTexture;
	const createBuffer = device.createBuffer;
	queue.writeBuffer = (...args: Parameters<GPUQueue['writeBuffer']>) => {
		const began = performance.now();
		writeBuffer.apply(queue, args);
		const [, , data, dataOffset = 0, size] = args;
		const element =
			ArrayBuffer.isView(data) && 'BYTES_PER_ELEMENT' in data
				? (data.BYTES_PER_ELEMENT as number)
				: 1;
		record(
			performance.now() - began,
			size !== undefined ? size * element : data.byteLength - dataOffset * element,
		);
	};
	queue.writeTexture = (...args: Parameters<GPUQueue['writeTexture']>) => {
		const began = performance.now();
		writeTexture.apply(queue, args);
		record(performance.now() - began, args[1].byteLength);
	};
	queue.copyExternalImageToTexture = (
		...args: Parameters<GPUQueue['copyExternalImageToTexture']>
	) => {
		const began = performance.now();
		copyExternal.apply(queue, args);
		const size = args[2];
		const [width = 0, height = 1, depth = 1] =
			Symbol.iterator in size ? [...size] : [size.width, size.height, size.depthOrArrayLayers];
		record(performance.now() - began, width * height * depth * 4);
	};
	device.createBuffer = (descriptor: GPUBufferDescriptor) => {
		if (!descriptor.mappedAtCreation) return createBuffer.call(device, descriptor);
		const began = performance.now();
		const buffer = createBuffer.call(device, descriptor);
		const unmap = buffer.unmap;
		buffer.unmap = () => {
			unmap.call(buffer);
			Reflect.deleteProperty(buffer, 'unmap');
			record(performance.now() - began, descriptor.size);
		};
		return buffer;
	};
	return () => {
		Reflect.deleteProperty(queue, 'writeBuffer');
		Reflect.deleteProperty(queue, 'writeTexture');
		Reflect.deleteProperty(queue, 'copyExternalImageToTexture');
		Reflect.deleteProperty(device, 'createBuffer');
	};
}

/** What a meter tells the page it is on (`perf.ts`). */
export interface MeterHost {
	/** A pointer-up on the canvas led to a frame that built its geometry again: an edit, to its submission. */
	edited(canvas: string, from: number, submitted: number, frame: FrameCost): void;
	/** The canvas is gone. */
	disposed(meter: FrameMeter): void;
}

/** One canvas's meter: its frames by phase, its uploads, its GPU times and what it drew. */
export class FrameMeter {
	readonly #waits = new Ring();
	readonly #prepares = new Ring();
	readonly #carried = new Ring();
	readonly #uploads = new Ring();
	readonly #uploadCalls = new Ring();
	readonly #uploadBytes = new Ring();
	readonly #encodes = new Ring();
	readonly #dones = new Ring();
	readonly #cpus = new Ring();
	readonly #depths = new Ring();
	readonly #starts = new Ring();
	readonly #gpu = new Ring();
	#total = 0;
	#rebuilds: number | null = null;
	/** The frame in progress: when it was asked for, when its work began and when its encoding did (negative: not). */
	#requestAt = -1;
	#waitFrom = -1;
	#beginAt = -1;
	#encodeAt = -1;
	/** Work done for the next frame before it began, and work inside this frame's encoding that is the app's own. */
	#carry = 0;
	/** Whether work was carried to the frame in hand: a pass too short for the clock to time still counts as one. */
	#carries = false;
	/** When the first work counted in the frame in hand began, where that was before the frame: an upload or a carried
	 *  pass. A stall runs from there, so the long animation frame that work ran in overlaps it. */
	#workFrom = -1;
	#shift = 0;
	/** Uploads since the frame before, and the part of their time inside this frame's prepare and its encoding. */
	#up = { ms: 0, calls: 0, bytes: 0 };
	#upInPrepare = 0;
	#upInEncode = 0;
	#totalCalls = 0;
	#totalBytes = 0;
	/** Frames submitted and not yet done. */
	#inFlight = 0;
	#stallCount = 0;
	readonly #stalls: Stall[] = [];
	/** A pointer-up whose gesture changed what the canvas draws and no frame has answered yet; whether its handling is
	 *  still running; whether it changed anything; and whether the frame in progress rebuilds for it. */
	#editFrom = -1;
	#gesture = false;
	#changed = false;
	#edited = false;
	/** Where each stall ran, the latest `WINDOW` of them, for setting beside the intervals between animation frames. */
	readonly #stallWindows: [number, number][] = [];
	/** When the work carried to the frame in hand ended. */
	#workUntil = -1;
	#atSubmit: ((at: number) => void)[] = [];
	#atDone: ((at: number) => void)[] = [];
	#renderer: CanvasReading['renderer'] = null;
	#device: GPUDevice | null = null;
	#canvas: HTMLCanvasElement | null = null;
	/** Whether the device is the one the hand-written canvases share, whose uploads are told apart by `#uploader`. */
	#shared = false;
	#gpuNote = 'not available: the canvas has no GPU device yet';
	#drawn: Record<string, number> = {};
	#drawCalls: number | null = null;
	/** Whether the canvas is the image stage's: its phases cover the picture and the layers over it. */
	#stage = false;
	#untap: (() => void) | null = null;

	/** `rebuilds`: whether the canvas counts the frames it builds its geometry again for (`rebuilt`), so its readings say
	 *  how many from its first frame, 0 until the first; one that counts none reads null. */
	constructor(
		readonly name: string,
		private readonly host: MeterHost,
		rebuilds = false,
	) {
		this.#rebuilds = rebuilds ? 0 : null;
	}

	/** A surface on the device the hand-written canvases share (`core/surface.ts`), and whether its passes are stamped
	 *  with the GPU's own times (`gpuTime` takes them). Called again on the device made after a loss. */
	attachSurface(device: GPUDevice, canvas: HTMLCanvasElement, stamped: boolean): void {
		this.#untap?.();
		this.#renderer = this.#stage ? 'stage' : 'typegpu';
		this.#canvas = canvas;
		this.#device = device;
		this.#shared = true;
		this.#untap = FrameMeter.#tapShared(device);
		this.#gpuNote = stamped
			? 'timestamp queries: the render pass’s own begin and end on the GPU'
			: 'not available: the adapter does not offer timestamp-query';
	}

	/** The GPU's own time for one of the canvas's frames, in milliseconds. */
	gpuTime(ms: number): void {
		this.#gpu.push(ms);
	}

	/** The meter whose canvas makes the uploads to a shared device now: the one whose frame is open, else the one
	 *  `uploading` runs for. An upload to a shared device with neither is no canvas's and is counted by none. */
	static #uploader: FrameMeter | null = null;
	static readonly #sharedTaps = new Map<GPUDevice, { users: number; untap: () => void }>();

	/** One tap on a device several canvases draw on, kept while any of their meters is attached to it. */
	static #tapShared(device: GPUDevice): () => void {
		let tap = FrameMeter.#sharedTaps.get(device);
		if (!tap) {
			const untap = tapUploads(device, (ms, bytes) => {
				const uploader = FrameMeter.#uploader;
				if (uploader !== null && uploader.#device === device) uploader.#uploaded(ms, bytes);
			});
			tap = { users: 0, untap };
			FrameMeter.#sharedTaps.set(device, tap);
		}
		const held = tap;
		held.users += 1;
		let released = false;
		return () => {
			if (released) return;
			released = true;
			held.users -= 1;
			if (held.users > 0) return;
			held.untap();
			FrameMeter.#sharedTaps.delete(device);
		};
	}

	/** Run `work`, a canvas's uploads made outside its frames (data arriving, a picture placed), counted as its own. */
	uploading<T>(work: () => T): T {
		const before = FrameMeter.#uploader;
		FrameMeter.#uploader = this;
		try {
			return work();
		} finally {
			FrameMeter.#uploader = before;
		}
	}

	#uploaded(ms: number, bytes: number): void {
		this.#up.ms += ms;
		this.#up.calls += 1;
		this.#up.bytes += bytes;
		if (this.#beginAt < 0) {
			const now = performance.now();
			if (this.#workFrom < 0) this.#workFrom = now - ms;
			this.#workUntil = now;
		}
		if (this.#encodeAt >= 0) this.#upInEncode += ms;
		else if (this.#beginAt >= 0) this.#upInPrepare += ms;
	}

	/** This meter's frame is open, or it is not: a shared device's uploads in between are this canvas's. */
	#owns(open: boolean): void {
		if (!this.#shared) return;
		if (open) FrameMeter.#uploader = this;
		else if (FrameMeter.#uploader === this) FrameMeter.#uploader = null;
	}

	/** The canvas is the image stage's (`#lib/media/image/picture.ts`), said before its surface is attached. */
	markStage(): void {
		this.#stage = true;
	}

	/** A frame was asked for at `at` (an event's own time, or now). The earliest ask no frame has answered holds. */
	request(at: number = performance.now()): void {
		if (this.#requestAt < 0) this.#requestAt = at;
	}

	/** The frame's work begins (at `began`, for work whose render was held until now). The earliest of nested calls
	 *  holds. */
	begin(began: number = performance.now()): void {
		if (this.#beginAt >= 0) return;
		this.#owns(true);
		this.#beginAt = began;
		this.#waitFrom = this.#requestAt;
		this.#requestAt = -1;
		this.#upInPrepare = 0;
	}

	/** The app's render call returned: work no frame consumed (its render was held or skipped) is not carried to the
	 *  next. */
	abandon(): void {
		// The ask that work answered is still unanswered.
		if (this.#beginAt >= 0 && this.#waitFrom >= 0) this.#requestAt = this.#waitFrom;
		this.#owns(false);
		this.#waitFrom = -1;
		this.#beginAt = -1;
		this.#upInPrepare = 0;
	}

	/** The frame asked for is not drawn at all (the canvas cannot draw yet, or there was nothing to render): the ask
	 *  and any work begun for it are forgotten, so the next frame's wait starts at its own ask. */
	withdraw(): void {
		this.#owns(false);
		this.#requestAt = -1;
		this.#waitFrom = -1;
		this.#beginAt = -1;
		this.#upInPrepare = 0;
	}

	/** Work for a frame done outside its prepare, since `began`: before the frame began, it is counted in the next
	 *  frame's prepare; inside a frame's encoding, in that frame's prepare. */
	carry(began: number): void {
		const took = performance.now() - began;
		if (this.#encodeAt >= 0) this.#shift += took;
		else if (this.#beginAt < 0) {
			this.#carry += took;
			if (this.#workFrom < 0) this.#workFrom = began;
			this.#workUntil = began + took;
			this.#carries = true;
		}
	}

	/** The frame's commands are built from here to its submission; the first call of a frame holds. */
	encode(): void {
		if (this.#encodeAt >= 0) return;
		const now = performance.now();
		if (this.#beginAt < 0) this.begin(now);
		this.#encodeAt = now;
		this.#upInEncode = 0;
		this.#shift = 0;
	}

	/** End the frame in progress, if one is still open: the image stage's, which its caller began. */
	settle(): void {
		if (this.#beginAt >= 0 || this.#encodeAt >= 0) this.end();
	}

	/** Run `then` when the frame in progress, or else the next, is submitted. */
	atSubmit(then: (at: number) => void): void {
		this.#atSubmit.push(then);
	}

	/** Run `then` when the GPU reports the frame in progress, or else the next, finished. */
	atDone(then: (at: number) => void): void {
		this.#atDone.push(then);
	}

	/** The frame was submitted. */
	end(): void {
		const now = performance.now();
		this.#owns(false);
		const beginAt = this.#beginAt >= 0 ? this.#beginAt : now;
		const encodeAt = this.#encodeAt >= 0 ? this.#encodeAt : now;
		const carried = this.#carry;
		const up = this.#up;
		const cost: FrameCost = {
			prepareMs: Math.max(0, encodeAt - beginAt - this.#upInPrepare) + carried + this.#shift,
			uploadMs: up.ms,
			uploadCalls: up.calls,
			uploadBytes: up.bytes,
			encodeMs: Math.max(0, now - encodeAt - this.#upInEncode - this.#shift),
		};
		if (this.#waitFrom >= 0 && this.#waitFrom <= beginAt)
			this.#waits.push(beginAt - this.#waitFrom);
		this.#beginAt = -1;
		this.#encodeAt = -1;
		this.#waitFrom = -1;
		const carries = this.#carries;
		this.#carry = 0;
		this.#carries = false;
		// Work carried from before the frame starts the stall's window only when the frame followed it within a
		// refresh: a pass a rested view left for a later, unrelated frame is in that frame's prepare, and the time the
		// canvas sat idle between them is no stall.
		const workFrom =
			this.#workFrom >= 0 && beginAt - this.#workUntil <= STALL_MS
				? Math.min(this.#workFrom, beginAt)
				: beginAt;
		this.#workFrom = -1;
		this.#workUntil = -1;
		this.#shift = 0;
		this.#up = { ms: 0, calls: 0, bytes: 0 };
		this.#total += 1;
		this.#totalCalls += cost.uploadCalls;
		this.#totalBytes += cost.uploadBytes;
		this.#starts.push(beginAt);
		this.#prepares.push(cost.prepareMs);
		if (carries) this.#carried.push(carried);
		this.#uploads.push(cost.uploadMs);
		this.#uploadCalls.push(cost.uploadCalls);
		this.#uploadBytes.push(cost.uploadBytes);
		this.#encodes.push(cost.encodeMs);
		const cpuMs = cost.prepareMs + cost.uploadMs + cost.encodeMs;
		this.#cpus.push(cpuMs);
		if (cpuMs > STALL_MS) {
			this.#stallCount += 1;
			this.#stalls.push({ at: workFrom, until: now, cpuMs, ...cost });
			if (this.#stalls.length > STALLS_KEPT) this.#stalls.shift();
			this.#stallWindows.push([workFrom, now]);
			if (this.#stallWindows.length > WINDOW) this.#stallWindows.shift();
		}
		if (this.#edited) {
			if (this.#editFrom >= 0) this.host.edited(this.name, this.#editFrom, now, cost);
			this.#editFrom = -1;
			this.#changed = false;
			this.#edited = false;
		}
		const submitted = this.#atSubmit;
		const finished = this.#atDone;
		this.#atSubmit = [];
		this.#atDone = [];
		for (const then of submitted) then(now);
		const device = this.#device;
		if (device !== null) {
			this.#inFlight += 1;
			this.#depths.push(this.#inFlight);
			device.queue.onSubmittedWorkDone().then(
				() => {
					const done = performance.now();
					this.#inFlight -= 1;
					this.#dones.push(done - now);
					for (const then of finished) then(done);
				},
				() => (this.#inFlight -= 1),
			);
		} else for (const then of finished) then(now);
	}

	/** The canvas built its geometry again (a strip's instances, every shape of a layer) for the frame it is
	 *  about to draw; `forView` when a moved view asked for it, not a change to what is drawn. */
	rebuilt(forView = false): void {
		// A canvas that counts none (null) stays so: its readings say it counts none, not that it rebuilt.
		if (this.#rebuilds !== null) this.#rebuilds += 1;
		if (!forView && this.#changed) this.#edited = true;
	}

	/**
	 * A pointer was released on the canvas at `at` (the event's own time): where an edit is timed from. The edit is
	 * the release's own: what the canvas draws must change (`changed`) while the release is handled, which ends at
	 * `released`. A rebuild for any other cause (a key, a reload, a playhead) is no edit however soon it follows.
	 */
	pointerUp(at: number): void {
		this.#editFrom = at;
		this.#gesture = true;
		this.#changed = false;
		this.#edited = false;
	}

	/** The release's handler returned. Its handling is over once the microtasks it queued have run (a reactive
	 *  update it started), which this one, queued after them, follows; no timer would do, since the browser may run
	 *  the next input event before a timer. */
	released(): void {
		queueMicrotask(() => {
			this.#gesture = false;
			if (!this.#changed) this.#editFrom = -1;
		});
	}

	/** What the canvas draws changed, and it will build its geometry again for it. */
	changed(): void {
		if (this.#gesture) this.#changed = true;
	}

	/** Where each of the latest stalls ran, as [from, until]. */
	stallWindows(): readonly [number, number][] {
		return this.#stallWindows;
	}

	/** What the frame drew: `value` of `name` (points, pictures, instances, shapes). */
	count(name: string, value: number): void {
		this.#drawn[name] = value;
	}

	/** How many draw calls the frame made. */
	calls(value: number): void {
		this.#drawCalls = value;
	}

	/** The readings as they stand at `now`. */
	reading(now: number = performance.now()): CanvasReading {
		const canvas = this.#canvas;
		const stage = this.#renderer === 'stage';
		const gpu = this.#gpu.toArray();
		return {
			name: this.name,
			renderer: this.#renderer,
			canvas: canvas
				? {
						cssWidth: canvas.clientWidth,
						cssHeight: canvas.clientHeight,
						width: canvas.width,
						height: canvas.height,
					}
				: null,
			adapter: this.#device ? adapterOf(this.#device) : null,
			drawn: { ...this.#drawn },
			drawCalls: this.#drawCalls,
			frames: this.#total,
			rebuilds: this.#rebuilds,
			rate: frameRate(this.#starts.toArray(), now),
			phases: {
				wait: { about: WAIT, ms: distribution(this.#waits.toArray()) },
				prepare: {
					about: stage ? STAGE_PREPARE : TYPEGPU_PREPARE,
					ms: distribution(this.#prepares.toArray()),
					carriedMs: distribution(this.#carried.toArray()),
				},
				upload: {
					about: UPLOAD,
					ms: distribution(this.#uploads.toArray()),
					calls: tally(this.#uploadCalls.toArray()),
					bytes: tally(this.#uploadBytes.toArray()),
					totalCalls: this.#totalCalls,
					totalBytes: this.#totalBytes,
				},
				encode: {
					about: stage ? STAGE_ENCODE : TYPEGPU_ENCODE,
					ms: distribution(this.#encodes.toArray()),
				},
				gpu: { about: this.#gpuNote, ms: distribution(gpu), resolutionMs: smallestStep(gpu) },
				done: {
					about: DONE,
					ms: distribution(this.#dones.toArray()),
					backlogMax: this.#depths.size > 0 ? Math.max(...this.#depths.toArray()) : null,
				},
			},
			cpuMs: distribution(this.#cpus.toArray()),
			stalls: { count: this.#stallCount, recent: this.#stalls.map((stall) => ({ ...stall })) },
		};
	}

	/** The canvas is gone: its meter leaves the page's readings. */
	dispose(): void {
		this.#untap?.();
		this.#untap = null;
		this.#owns(false);
		this.#device = null;
		this.#atSubmit = [];
		this.#atDone = [];
		this.host.disposed(this);
	}
}
