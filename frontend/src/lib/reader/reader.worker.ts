/// <reference lib="webworker" />
/**
 * The reader worker: the three ONNX graphs of one pack on onnxruntime-web (WebGPU, or WASM on the CPU), and pages
 * read with them. The model lives here so that the page stays responsive; the page talks to it through
 * `ReaderClient` (`reader.svelte.ts`).
 *
 * A worker holds one pack on one backend for its life: the page starts a new worker for another choice, which
 * frees the old one's GPU buffers and WASM memory at once. Before the pack is downloaded, the self-check
 * (selfcheck.ts) runs a tiny fused-attention graph on the WebGPU device and, with `pack: 'auto'`, picks the pack
 * and the device by it. Requests run one at a time, a request can be
 * cancelled, and every tensor is disposed after use (the KV cache at every step).
 */
import { Tokenizer } from '@huggingface/tokenizers';
import * as ort from 'onnxruntime-web/webgpu';
import { CONNECTIONS, Pool, download, head, openStore, type Download } from './download';
import { gridOf, preprocess, resizeBilinear } from './preprocess';
import { DEFAULT_K, MAX_K } from './draft';
import {
	GRAPHS,
	HEAD_DIM,
	KV_HEADS,
	LAYERS,
	MAX_NEW,
	PLAIN,
	PUBLISHED,
	Runner,
	decoderOutputLocations,
	draftOutputLocations,
	type DraftConfig,
	type Graph,
} from './runner';
import {
	cacheKey,
	checkForced,
	climb,
	compareSampled,
	fill,
	judge,
	verdict,
	type FloatType,
	type LadderFacts,
	type ProbeManifest,
	type ProbeOutcome,
	type SelfCheckReport,
} from './selfcheck';
import { widen } from './half';
import { CALIBRATION, SPEED_VERSION, speedReport, type SpeedReport } from './speed';
import { adapterNote, type AdapterNote } from './gpu-kind';
/** A graph in words, for the start-up steps. */
const GRAPH_WORDS: Record<Graph, string> = {
	vision_encoder: 'vision encoder',
	embed_tokens: 'token table',
	decoder_model_merged: 'decoder',
	draft: 'draft',
};
import {
	PACKS,
	PAGE_TOO_LARGE,
	type AdapterReport,
	type Backend,
	type DraftReport,
	type BackendChoice,
	type InitializeOptions,
	type InitializeResult,
	type LoadStep,
	type Pack,
	type PackName,
	type PageReport,
	type Placement,
	type ReadOptions,
	type ReadResult,
	type SessionReport,
	type WorkerRequest,
	type WorkerResponse,
	type WorkerState,
} from './types';

const ORT_BUILD = 'ort-wasm-simd-threaded.asyncify';
/** At most this often is the text so far decoded and posted while the answer is written. */
const TOKENS_EVERY_MS = 80;
/** The token callback turns the event loop (for Stop) at most this often. */
const YIELD_EVERY_MS = 20;

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (msg: WorkerResponse) => scope.postMessage(msg);

// The runtime writes its log through the console (every level through console.error). Its node placement (which
// execution provider each node of a graph got) is only in that log, at verbose level, so the console is tapped
// here, before the runtime starts: the self-check counts a probe whose attention ran on the CPU as failed. The
// runtime's verbose and info lines are dropped here, its warnings and errors are shown.
let collecting: string[] | undefined;
for (const level of ['log', 'info', 'debug', 'warn', 'error'] as const) {
	const original = console[level].bind(console);
	console[level] = (...args: unknown[]) => {
		const line = args.map((x) => (typeof x === 'string' ? x : String(x))).join(' ');
		if (collecting) collecting.push(line);
		if (/\[[VI]:onnxruntime:/.test(line)) return;
		original(...args);
	};
}

let backend: Backend = 'webgpu';
/** With the vision encoder on WebGPU: bytes of one value of its attention and the device's largest buffer. */
let visionOnGpu: { bytesPerValue: number; limit: number } | undefined;
let loadedPack: (typeof PACKS)[number] | undefined;
/** Tokens beside the patches in the vision encoder's attention (its class tokens), rounded up. */
const VISION_EXTRA_TOKENS = 16;
let configured: string | undefined;
let reader: Promise<{ runner: Runner; result: InitializeResult }> | undefined;
let queue: Promise<unknown> = Promise.resolve();

interface Job {
	id: string;
	cancelled: boolean;
	complete: boolean;
	/** The answer is being written: a cancel stops the loop and the request ends with what was written. */
	writing: boolean;
}
const jobs = new Map<string, Job>();

/** The adapter in words, sent with every state once known (the page shows it by the status). */
let adapterSeen: AdapterNote | undefined;

function state(phase: WorkerState['phase'], label: string, progress?: number, step?: WorkerState['step']) {
	post({
		type: 'state',
		state: {
			phase,
			label,
			backend,
			...(progress == null ? {} : { progress }),
			step,
			since: Date.now(),
			adapter: adapterSeen,
		},
	});
}

function asError(e: unknown): Error {
	if (e instanceof Error) return e;
	// The runtime throws numbers (a C++ exception's address) and strings.
	return new Error(typeof e === 'string' ? e : `The ONNX runtime failed (${String(e)}).`);
}

function abortError() {
	const e = new Error('The request was cancelled.');
	e.name = 'AbortError';
	return e;
}
function checkCancelled(job: Job) {
	if (job.cancelled) throw abortError();
}

function fail(job: Job, e: unknown) {
	if (job.complete) return;
	job.complete = true;
	jobs.delete(job.id);
	const err = asError(e);
	const fitSide = (err as Error & { fitSide?: number }).fitSide;
	post({ type: 'error', id: job.id, error: { name: err.name, message: err.message, fitSide } });
}

function succeed(job: Job, result: unknown) {
	if (job.complete) return;
	if (!job.writing) checkCancelled(job);
	job.complete = true;
	jobs.delete(job.id);
	post({ type: 'result', id: job.id, result });
}

/** Run model work one request at a time. */
function serial<T>(job: Job, work: () => Promise<T>): Promise<T> {
	const run = queue.then(async () => {
		checkCancelled(job);
		return work();
	});
	queue = run.catch(() => undefined);
	return run;
}

function describe(adapter: GPUAdapter | GPUDevice, info: GPUAdapterInfo): AdapterReport {
	return {
		vendor: info.vendor,
		architecture: info.architecture,
		device: info.device,
		description: info.description,
		fallback: info.isFallbackAdapter,
		shaderF16: adapter.features.has('shader-f16'),
		features: [...adapter.features].sort(),
		maxBufferSize: adapter.limits.maxBufferSize,
		maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
	};
}

/**
 * WebGPU when the browser has a hardware adapter; a software fallback (SwiftShader) is slower than WASM, so
 * `auto` takes WASM there. The other choices are the page's manual override.
 */
async function pickBackend(
	choice: BackendChoice,
	subgroups = true,
): Promise<{
	backend: Backend;
	adapter?: GPUAdapter;
	device?: GPUDevice;
	reason?: string;
	/** The same adapter asked for again: an adapter gives one device only (it is "consumed" by requestDevice). */
	again?: () => Promise<GPUAdapter | null>;
}> {
	if (choice === 'wasm') return { backend: 'wasm', reason: 'the CPU (WASM) was chosen' };
	const gpu = (navigator as Navigator & { gpu?: GPU }).gpu;
	if (!gpu) {
		if (choice === 'auto') return { backend: 'wasm', reason: 'this browser has no WebGPU' };
		throw new Error('This browser has no WebGPU (navigator.gpu is missing).');
	}
	if (choice === 'webgpu-software') {
		const again = () => gpu.requestAdapter({ forceFallbackAdapter: true });
		const adapter = await again();
		if (!adapter) throw new Error('This browser gave no software (fallback) WebGPU adapter.');
		return { backend: 'webgpu', adapter, device: await deviceFor(adapter, subgroups), again };
	}
	const again = async () =>
		(await gpu.requestAdapter({ powerPreference: 'high-performance' })) ?? (await gpu.requestAdapter());
	const adapter = await again();
	if (choice === 'webgpu' && !adapter) throw new Error('This browser gave no WebGPU adapter.');
	if (!adapter) return { backend: 'wasm', reason: 'the browser gave no WebGPU adapter' };
	if (choice === 'auto' && adapter.info.isFallbackAdapter)
		return { backend: 'wasm', reason: 'the only WebGPU adapter is a software one (slower than the CPU)' };
	// subgroups=0 on a real GPU: a device of our own without subgroups (a diagnostic; the cache is then read back
	// each step, see kvOnGpu).
	return subgroups
		? { backend: 'webgpu', adapter, again }
		: { backend: 'webgpu', adapter, device: await deviceFor(adapter, false), again };
}

/**
 * A device for the runtime made here, with the features and limits its WebGPU provider asks for itself
 * (onnxruntime/core/providers/webgpu/webgpu_context.cc): needed for the software adapter (the runtime asks for its
 * own adapter by power preference only) and for `subgroups=0`.
 */
async function deviceFor(adapter: GPUAdapter, subgroups: boolean): Promise<GPUDevice> {
	const wanted = [
		'chromium-experimental-subgroup-matrix',
		'timestamp-query',
		'shader-f16',
		// subgroups=0: without it the runtime takes its shaders without subgroups. On SwiftShader the flash
		// attention's subgroup variants gave wrong outputs (e2e/attention-probe.mjs, 13 Dec); without, exact.
		...(subgroups ? ['subgroups'] : []),
	] as GPUFeatureName[];
	const limits = adapter.limits;
	const device = await adapter.requestDevice({
		requiredFeatures: wanted.filter((name) => adapter.features.has(name)),
		requiredLimits: {
			maxBindGroups: limits.maxBindGroups,
			maxComputeWorkgroupStorageSize: limits.maxComputeWorkgroupStorageSize,
			maxComputeWorkgroupsPerDimension: limits.maxComputeWorkgroupsPerDimension,
			maxStorageBuffersPerShaderStage: limits.maxStorageBuffersPerShaderStage,
			maxStorageBufferBindingSize: limits.maxStorageBufferBindingSize,
			maxBufferSize: limits.maxBufferSize,
			maxComputeInvocationsPerWorkgroup: limits.maxComputeInvocationsPerWorkgroup,
			maxComputeWorkgroupSizeX: limits.maxComputeWorkgroupSizeX,
			maxComputeWorkgroupSizeY: limits.maxComputeWorkgroupSizeY,
			maxComputeWorkgroupSizeZ: limits.maxComputeWorkgroupSizeZ,
		},
	});
	return device;
}

/** A buffer of `size` bytes; past what the browser allows for an ArrayBuffer, a WebAssembly memory instead. */
function allocate(size: number): ArrayBuffer {
	try {
		return new ArrayBuffer(size);
	} catch (e) {
		if (!(e instanceof RangeError)) throw e;
		const pages = Math.ceil(size / 65536);
		return new WebAssembly.Memory({ initial: pages, maximum: pages }).buffer;
	}
}

/**
 * The runtime's log of a session's node placement (verbose level, session_state.cc):
 *   "Node placements" / " All nodes placed on [P]. Number of nodes: N", or, for each provider,
 *   " Node(s) placed on [P]. Number of nodes: N" followed by one line "  Op (node name)" for each node.
 * Counts the operators of the nodes that did not get the WebGPU provider.
 */
function placementOf(lines: readonly string[]): Placement | undefined {
	const nodes: Record<string, number> = {};
	const cpuOperators: Record<string, number> = {};
	let provider: string | undefined;
	for (const line of lines) {
		if (!line.includes('VerifyEachNodeIsAssignedToAnEp]')) continue;
		const placed = line.match(/placed on \[(\w+)\]\. Number of nodes: (\d+)/);
		if (placed) {
			provider = placed[1]!;
			nodes[provider] = Number(placed[2]);
			continue;
		}
		const node = line.match(/VerifyEachNodeIsAssignedToAnEp\]\s+([A-Za-z0-9_.:]+) \(/);
		if (node && provider && provider !== 'WebGpuExecutionProvider') {
			cpuOperators[node[1]!] = (cpuOperators[node[1]!] ?? 0) + 1;
		}
	}
	return Object.keys(nodes).length ? { nodes, cpuOperators } : undefined;
}

/**
 * Whether the decoder's key/value cache stays in GPU buffers between steps. Not with a device handed to the
 * runtime: its WebGPU provider then names its device by a context id of 1 or more, while the runtime's WASM
 * API binds GPU outputs to device 0 (onnxruntime/wasm/api.cc, "WebGPU_Buf"), and the run fails with
 * "Failed to find allocator for device". The cache is then read back to the CPU after every step.
 */
const kvOnGpu = (on: Backend, device: GPUDevice | undefined) => on === 'webgpu' && !device;

/** WebGPU execution provider options beyond the device (onnxruntime-web 1.31 WebGpuExecutionProviderOption). */
interface WebGpuExtras {
	enableMatmulFp32Accumulation?: boolean;
	validationMode?: 'disabled' | 'wgpuOnly' | 'basic' | 'full';
}

async function createSession(
	graph: Graph,
	on: Backend,
	model: Uint8Array,
	weights: Uint8Array,
	weightsName: string,
	device: GPUDevice | undefined,
	extras: WebGpuExtras = {},
	verify = false,
	visionOutputOnGpu = false,
): Promise<{
	session: ort.InferenceSession;
	placement: Placement | undefined;
	seconds: number;
}> {
	const started = performance.now();
	const lines: string[] = [];
	collecting = lines;
	try {
		const session = await ort.InferenceSession.create(model, {
			executionProviders: [
				on === 'webgpu' ? { name: 'webgpu', ...(device ? { device } : {}), ...extras } : 'wasm',
			],
			externalData: [{ path: weightsName, data: weights }],
			// Verbose while the session is made, for the node placement; the runs log warnings only.
			logSeverityLevel: 0,
			...(graph === 'decoder_model_merged' && kvOnGpu(on, device)
				? { preferredOutputLocation: decoderOutputLocations(verify) }
				: graph === 'draft' && kvOnGpu(on, device)
					? { preferredOutputLocation: draftOutputLocations() }
					: graph === 'vision_encoder' && visionOutputOnGpu && kvOnGpu(on, device)
						? { preferredOutputLocation: { image_features: 'gpu-buffer' as const } }
						: {}),
		});
		return {
			session,
			placement: placementOf(lines),
			seconds: (performance.now() - started) / 1000,
		};
	} finally {
		collecting = undefined;
	}
}

let probeManifest: Promise<ProbeManifest> | undefined;
let probeExpected: Promise<Float32Array> | undefined;
const probeInputs = new Map<string, Float32Array>();

/** InitializeOptions.authQuery, set when the load starts. */
let authQuery = '';
/** A same-origin address with authQuery's parameters added; other addresses as they are. */
function authed(url: string): string {
	if (!authQuery) return url;
	const u = new URL(url, location.href);
	if (u.origin !== location.origin) return url;
	for (const [k, v] of new URLSearchParams(authQuery)) u.searchParams.set(k, v);
	return u.href;
}

async function fetchOk(url: string): Promise<Response> {
	const res = await fetch(authed(url));
	if (!res.ok) throw new Error(`Could not load ${url} (${res.status}).`);
	return res;
}

/** The probe's manifest (static/selfcheck/probe.json), once a worker: 3 KB, all a cached result needs. */
function loadProbeManifest(base: string): Promise<ProbeManifest> {
	probeManifest ??= (async () =>
		(await (await fetchOk(`${base}probe.json`)).json()) as ProbeManifest)().catch((e) => {
		probeManifest = undefined;
		throw e;
	});
	return probeManifest;
}

/** The probe's manifest and expected outputs (0.19 MB), fetched only when a probe runs. */
async function loadProbeAssets(base: string) {
	probeExpected ??= (async () =>
		new Float32Array(await (await fetchOk(`${base}expected.bin`)).arrayBuffer()))().catch((e) => {
		probeExpected = undefined;
		throw e;
	});
	const [manifest, expected] = await Promise.all([loadProbeManifest(base), probeExpected]);
	return { manifest, expected };
}

/** The browser's store of probe results (IndexedDB: a worker has no localStorage). Undefined where refused. */
function openProbeCache(): Promise<IDBDatabase | undefined> {
	return new Promise((resolve) => {
		try {
			const request = indexedDB.open('htr-selfcheck', 1);
			request.onupgradeneeded = () => request.result.createObjectStore('results');
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => resolve(undefined);
		} catch {
			resolve(undefined);
		}
	});
}

async function probeCache<T>(mode: 'get' | 'put', key: string, value?: T): Promise<T | undefined> {
	const db = await openProbeCache();
	if (!db) return undefined;
	try {
		return await new Promise<T | undefined>((resolve) => {
			const tx = db.transaction('results', mode === 'get' ? 'readonly' : 'readwrite');
			const store = tx.objectStore('results');
			const request = mode === 'get' ? store.get(key) : store.put(value, key);
			request.onsuccess = () => resolve(mode === 'get' ? (request.result as T | undefined) : undefined);
			request.onerror = () => resolve(undefined);
		});
	} finally {
		db.close();
	}
}

/**
 * The probe graph of one float type on one WebGPU device (undefined: the runtime's own), with the extras the
 * pack's sessions get; its outputs against the shipped float32 CPU outputs.
 */
async function runProbe(
	base: string,
	float: FloatType,
	subgroups: boolean,
	device: GPUDevice | undefined,
	extras: WebGpuExtras,
): Promise<ProbeOutcome> {
	const started = performance.now();
	const { manifest, expected } = await loadProbeAssets(base);
	const model = new Uint8Array(await (await fetchOk(`${base}${manifest.graphs[float]}`)).arrayBuffer());
	const lines: string[] = [];
	collecting = lines;
	let session: ort.InferenceSession;
	try {
		session = await ort.InferenceSession.create(model, {
			executionProviders: [{ name: 'webgpu', ...(device ? { device } : {}), ...extras }],
			logSeverityLevel: 0,
		});
	} finally {
		collecting = undefined;
	}
	try {
		const feeds: Record<string, ort.Tensor> = {};
		for (const input of manifest.inputs) {
			const n = input.dims.reduce((a, b) => a * b, 1);
			const key = `${input.seed}:${n}`;
			let data = probeInputs.get(key);
			if (!data) probeInputs.set(key, (data = fill(input.seed, n)));
			feeds[input.name] = new ort.Tensor('float32', data, input.dims);
		}
		const outputs = await session.run(feeds, { logSeverityLevel: 2 });
		const cases = [];
		for (const out of manifest.outputs) {
			const tensor = outputs[out.name];
			const data = tensor ? ((await tensor.getData()) as Float32Array) : new Float32Array(0);
			cases.push({
				...judge(
					out.name,
					out.label,
					compareSampled(data, expected.subarray(out.offset, out.offset + out.count), out.stride),
					float,
					manifest.tolerance?.[out.name]?.[float],
				),
				...(out.draft ? { draft: true } : {}),
			});
		}
		for (const t of Object.values(outputs)) t.dispose();
		const placement = placementOf(lines);
		const onCpu = Object.keys(placement?.cpuOperators ?? {}).filter((op) => op.endsWith('Attention'));
		const error = onCpu.length
			? `${onCpu.join(', ')} ran on the CPU, not on WebGPU: the probe says nothing about the GPU`
			: undefined;
		return {
			float,
			subgroups,
			...verdict(cases, error),
			cases,
			error,
			seconds: (performance.now() - started) / 1000,
		};
	} finally {
		await session.release();
	}
}

/** runProbe, its result kept in this browser per runtime, probe version, adapter, float type and device. */
async function probeCached(
	options: InitializeOptions,
	adapter: GPUAdapter,
	float: FloatType,
	subgroups: boolean,
	device: GPUDevice | undefined,
	extras: WebGpuExtras,
): Promise<ProbeOutcome> {
	const manifest = await loadProbeManifest(options.selfcheckBase);
	const key = cacheKey({
		runtime: `onnxruntime-web ${ort.env.versions.web ?? ''}`,
		probeVersion: manifest.version,
		adapter: adapter.info,
		float,
		subgroups,
		options: { ...extras },
	});
	if (!options.selfcheckFresh) {
		const kept = await probeCache<ProbeOutcome & { at: number }>('get', key);
		if (kept) return { ...kept, cachedAt: kept.at };
	}
	const outcome = await runProbe(options.selfcheckBase, float, subgroups, device, extras);
	// A probe that could not run (an error before any number) may be passing trouble: not kept.
	if (outcome.cases.length) await probeCache('put', key, { ...outcome, at: Date.now() });
	return outcome;
}

/** Tokens the draft proposes a call when the page does not say (`draft=`); 0 would make the plain packs default. */
const DEFAULT_DRAFT = DEFAULT_K;

/**
 * The tied table [1024, 72512] as one tensor for both graphs: a GPU buffer written once (device given), else a CPU
 * tensor over the downloaded bytes (the runtime uploads it each call).
 */
/** Values widened and written a slice at a time: the peak is the float16 file and one slice, not a float32 copy. */
const WIDEN_SLICE = 2 * 2 ** 20;

function makeTable(
	bytes: Uint8Array,
	float16: boolean,
	device: GPUDevice | undefined,
	storedFloat16 = false,
): ort.Tensor {
	if (storedFloat16 && !float16) {
		// A float16 file for a float32 graph (fast32w16d): widened once, here.
		const aligned = bytes.byteOffset % 2 === 0 ? bytes : bytes.slice();
		const half = new Uint16Array(aligned.buffer, aligned.byteOffset, aligned.byteLength / 2);
		const dims = [1024, half.length / 1024];
		if (device) {
			const buffer = device.createBuffer({
				size: half.length * 4,
				usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
			});
			const slice = new Float32Array(WIDEN_SLICE);
			for (let start = 0; start < half.length; start += WIDEN_SLICE) {
				const part = half.subarray(start, Math.min(half.length, start + WIDEN_SLICE));
				widen(part, slice);
				// writeBuffer copies the data before it returns: the slice can be reused at once.
				device.queue.writeBuffer(buffer, start * 4, slice.buffer, 0, part.length * 4);
			}
			return ort.Tensor.fromGpuBuffer(buffer, {
				dataType: 'float32',
				dims,
				dispose: () => buffer.destroy(),
			});
		}
		const full = new Float32Array(half.length);
		widen(half, full);
		return new ort.Tensor('float32', full, dims);
	}
	const dims = [1024, bytes.byteLength / (float16 ? 2 : 4) / 1024];
	if (device) {
		const buffer = device.createBuffer({
			size: bytes.byteLength,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
		});
		device.queue.writeBuffer(buffer, 0, bytes.buffer, bytes.byteOffset, bytes.byteLength);
		return ort.Tensor.fromGpuBuffer(buffer, {
			dataType: float16 ? 'float16' : 'float32',
			dims,
			dispose: () => buffer.destroy(),
		});
	}
	const aligned = bytes.byteOffset % 4 === 0 ? bytes : bytes.slice();
	const n = aligned.byteLength / (float16 ? 2 : 4);
	return float16
		? new ort.Tensor('float16', new Uint16Array(aligned.buffer, aligned.byteOffset, n), dims)
		: new ort.Tensor('float32', new Float32Array(aligned.buffer, aligned.byteOffset, n), dims);
}

/** The reader's static cache: one GPU buffer [1, 8, capacity, 64] a layer and kind (runner.ts, `in-place`). */
function makeCache(device: GPUDevice, capacity: number, float16: boolean): ort.Tensor[] {
	const bytes = KV_HEADS * capacity * HEAD_DIM * (float16 ? 2 : 4);
	return Array.from({ length: 2 * LAYERS }, () => {
		const buffer = device.createBuffer({
			size: Math.ceil(bytes / 4) * 4,
			usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
		});
		return ort.Tensor.fromGpuBuffer(buffer, {
			dataType: float16 ? 'float16' : 'float32',
			dims: [1, KV_HEADS, capacity, HEAD_DIM],
			dispose: () => buffer.destroy(),
		});
	});
}

/**
 * The address of a pack's file: in the pack's folder (`packFolders` may move it), or in that of the pack whose
 * identical file it uses (`sameFiles`).
 */
function packFile(options: InitializeOptions, pack: Pack, file: string): string {
	const graph = file.replace(/\.onnx(_data)?$|\.bin$/, '') as Graph | 'table_t';
	const owner = pack.sameFiles?.[graph] ?? pack.name;
	return authed(`${options.modelBase}${options.packFolders?.[owner] ?? owner}/${file}`);
}

/**
 * One turn of the worker's event loop (a Stop message from the page is handled in it), without setTimeout's clamp:
 * after five nested timeouts the browser waits at least 4 ms a timeout, and the reader yields once a token.
 */
const turn = new MessageChannel();
const waiting: (() => void)[] = [];
turn.port1.onmessage = () => waiting.shift()?.();
function yieldToEvents(): Promise<void> {
	return new Promise((resolve) => {
		waiting.push(resolve);
		turn.port2.postMessage(0);
	});
}

function load(options: InitializeOptions): Promise<{ runner: Runner; result: InitializeResult }> {
	reader ??= (async () => {
		const started = performance.now();
		authQuery = options.authQuery ?? '';
		const tokenizerLoad = (async () => {
			const text = async (name: string) => {
				const res = await fetch(authed(`${options.tokenizerBase}${name}`));
				if (!res.ok) throw new Error(`Could not load ${name} (${res.status}).`);
				return (await res.json()) as object;
			};
			const [json, config] = await Promise.all([text('tokenizer.json'), text('tokenizer_config.json')]);
			return new Tokenizer(json, config);
		})();
		tokenizerLoad.catch(() => undefined);
		const forced = options.pack === 'auto' ? undefined : PACKS.find((x) => x.name === options.pack);
		const draftK = Math.max(0, Math.min(MAX_K, Math.round(options.draft ?? DEFAULT_DRAFT)));
		if (options.pack !== 'auto' && !forced) throw new Error(`Unknown pack: ${options.pack}`);
		const picked = await pickBackend(options.backend, options.subgroups ?? true);
		backend = picked.backend;
		adapterSeen =
			picked.backend === 'webgpu' && picked.adapter
				? adapterNote(picked.adapter.info, navigator.userAgent)
				: undefined;
		state('loading', 'Starting');
		let adapter = picked.adapter ? describe(picked.adapter, picked.adapter.info) : undefined;
		const hasF16 = picked.adapter?.features.has('shader-f16') ?? false;

		const isolated = scope.crossOriginIsolated;
		const onCpu = new Set<Graph>(options.cpuGraphs ?? []);
		// Set before the first session (the self-check's): the runtime reads these once.
		const someOnCpu =
			backend === 'wasm' ||
			onCpu.size > 0 ||
			(options.backend === 'auto' && picked.adapter !== undefined && !hasF16);
		const threads =
			options.threads || (someOnCpu && isolated ? Math.min(8, navigator.hardwareConcurrency || 4) : 1);
		ort.env.wasm.numThreads = isolated ? threads : 1;
		// The runtime is served from this site, the build that matches the installed onnxruntime-web.
		ort.env.wasm.wasmPaths = {
			mjs: authed(`${options.ortBase}${ORT_BUILD}.mjs`),
			wasm: authed(`${options.ortBase}${ORT_BUILD}.wasm`),
		};
		ort.env.logLevel = 'warning';

		// The self-check: the fused attention probed on the device the pack will read with; with `auto`, the
		// ladder picks pack and device by it (selfcheck.ts).
		const probeExtras: WebGpuExtras = options.validationMode
			? { validationMode: options.validationMode }
			: {};
		const facts: LadderFacts = {
			webgpu: backend === 'webgpu' && picked.adapter !== undefined,
			noWebgpuReason: picked.reason,
			shaderF16: hasF16,
			subgroups: (options.subgroups ?? true) && (picked.adapter?.features.has('subgroups') ?? false),
			// Rung d, as the page chose before the fused packs: q8v on a hardware adapter without shader-f16.
			fallbackPack: picked.adapter && !hasF16 && !picked.adapter.info.isFallbackAdapter ? 'q8v' : 'fp16',
			draft: draftK > 0,
		};
		let withoutSubgroups: Promise<GPUDevice> | undefined;
		const deviceWith = (subgroups: boolean): Promise<GPUDevice | undefined> =>
			subgroups === facts.subgroups
				? Promise.resolve(picked.device)
				: (withoutSubgroups ??= (async () => {
						// A fresh adapter: the one picked may already have given its device.
						const fresh = (await picked.again?.()) ?? undefined;
						if (!fresh)
							throw new Error('The browser gave no second WebGPU adapter for a device without subgroups.');
						return deviceFor(fresh, false);
					})());
		const probe = async (float: FloatType, subgroups: boolean) => {
			state(
				'loading',
				`Self-check: ${float} attention on WebGPU, subgroups ${subgroups ? 'on' : 'off'}`,
				undefined,
				'selfcheck',
			);
			return probeCached(
				options,
				picked.adapter!,
				float,
				subgroups,
				await deviceWith(subgroups),
				probeExtras,
			);
		};
		const probeVersion = facts.webgpu ? (await loadProbeManifest(options.selfcheckBase)).version : '';
		const selfcheck: SelfCheckReport = forced
			? await checkForced(forced, facts, probe, probeVersion)
			: await climb(facts, probe, probeVersion);
		// The probe's inputs (the vision block's weights: 15 M values) are not needed again.
		probeInputs.clear();
		let pack = PACKS.find((x) => x.name === selfcheck.pack)!;
		// A pack chosen by the ladder but not on this server (a mirror without the draft, or without the float16
		// vision graph): the same rung's plain pack, then (rung h) the default's packs, whose probe passed too, rather
		// than a failed load. HEAD requests for a candidate's vision graph and, for a draft pack, its draft.
		if (selfcheck.mode === 'ladder' && pack.fused) {
			const chain = [
				pack.name,
				pack.draft?.base,
				...(selfcheck.rung === 'h' ? (['fast32w16d', 'fast32w16'] as const) : []),
			].filter((name, i, all): name is PackName => !!name && all.indexOf(name) === i);
			// A draft pack only where the chosen one was one (the verify-block case passed and a draft is wanted).
			const draftOk = pack.draft !== undefined;
			for (const name of chain) {
				const candidate = PACKS.find((x) => x.name === name)!;
				if (candidate.draft && !draftOk) continue;
				const files = candidate.draft ? ['vision_encoder.onnx', 'draft.onnx'] : ['vision_encoder.onnx'];
				const sizes = await Promise.all(files.map((f) => head(packFile(options, candidate, f))));
				if (sizes.every((h) => h.size)) {
					if (name !== pack.name) {
						selfcheck.draft = {
							used: candidate.draft !== undefined,
							reason: `the server has no ${pack.name} files: the ${name} pack`,
						};
						selfcheck.pack = name;
						pack = candidate;
					}
					break;
				}
			}
		}
		loadedPack = pack;
		const device = backend === 'webgpu' ? await deviceWith(selfcheck.subgroups) : undefined;

		// A float16 graph on an adapter without shader-f16: in `auto` it goes to the CPU without being tried.
		// The draft computes in the decoder's float type.
		const floatIndex = (graph: Graph) => (graph === 'draft' ? 2 : GRAPHS.indexOf(graph));
		const needsF16 = (graph: Graph) =>
			pack.float16[floatIndex(graph)]! && picked.adapter !== undefined && !hasF16;
		// The fused layout has no embed_tokens graph (the table is folded into the decoder); a draft pack adds the
		// draft and the tied table (one raw file after the graphs' files).
		const graphs: readonly Graph[] = pack.draft
			? ['vision_encoder', 'decoder_model_merged', 'draft']
			: pack.fused
				? ['vision_encoder', 'decoder_model_merged']
				: GRAPHS;
		const extras: WebGpuExtras = { ...probeExtras };
		const accumulate = options.matmulFp32Accumulation ?? pack.matmulFp32Accumulation;
		if (accumulate !== undefined) extras.enableMatmulFp32Accumulation = accumulate;

		// All six files at once over one pool of connections (large files in range chunks), each graph's session
		// made as soon as its two files are in. All of a pack's bytes are in JavaScript memory at the peak.
		const store = (options.cache ?? false) ? await openStore() : undefined;
		const pool = new Pool(CONNECTIONS);
		const urls = graphs.flatMap((graph) => {
			const base = packFile(options, pack, `${graph}.onnx`);
			return [base, `${base}_data`];
		});
		if (pack.draft) urls.push(packFile(options, pack, 'table_t.bin'));
		const heads = await Promise.all(urls.map((url) => head(url)));
		const total = heads.reduce((sum, h) => sum + h.size, 0) || pack.bytes.reduce((a, b) => a + b, 0);
		let loaded = 0;
		let fromDisk = 0;
		const downloadStarted = performance.now();
		let label = `Downloading ${pack.label}`;
		let step: LoadStep = 'download';
		let detail: string | undefined;
		let since = Date.now();
		let lastPost = 0;
		const report = (force = false) => {
			const now = performance.now();
			if (!force && now - lastPost < 100) return;
			lastPost = now;
			const seconds = (now - downloadStarted) / 1000;
			post({
				type: 'state',
				state: {
					phase: 'loading',
					label,
					backend,
					progress: Math.min(100, (100 * loaded) / total),
					step,
					since,
					detail,
					adapter: adapterSeen,
					bytes: {
						done: loaded,
						total,
						perSecond: seconds > 0 ? loaded / seconds : 0,
						fromDisk: loaded > 0 && fromDisk >= loaded / 2,
					},
				},
			});
		};
		const files: (Promise<Download> | undefined)[] = heads.map((h) =>
			download(h, {
				pool,
				store,
				allocate,
				onBytes: (n) => {
					loaded += n;
					report();
				},
			}).then((d) => {
				if (d.fromCache) fromDisk += d.data.byteLength;
				return d;
			}),
		);
		// No unhandled rejection for files not awaited yet when an earlier one fails.
		for (const f of files) f?.catch(() => undefined);
		report(true);
		const sessions: Partial<Record<Graph, ort.InferenceSession>> = {};
		const reports: SessionReport[] = [];
		for (const [index, graph] of graphs.entries()) {
			label = `Downloading ${pack.label}`;
			step = 'download';
			detail = undefined;
			report(true);
			let model: Download | undefined = await files[2 * index]!;
			let weights: Download | undefined = await files[2 * index + 1]!;
			files[2 * index] = files[2 * index + 1] = undefined;
			let on: Backend = onCpu.has(graph) ? 'wasm' : backend;
			let fallbackReason: string | undefined;
			if (on === 'webgpu' && options.backend === 'auto' && needsF16(graph)) {
				on = 'wasm';
				fallbackReason = 'the adapter has no shader-f16, which this float16 graph needs';
			}
			let made: Awaited<ReturnType<typeof createSession>>;
			label = `Creating session ${index + 1} of ${graphs.length}, ${graph.replace(/_/g, ' ')}, on ${on === 'webgpu' ? 'WebGPU' : 'WASM'}`;
			step = 'session';
			detail = `${GRAPH_WORDS[graph]}, ${index + 1} of ${graphs.length}`;
			since = Date.now();
			report(true);
			try {
				made = await createSession(
					graph,
					on,
					model.data,
					weights!.data,
					`${graph}.onnx_data`,
					device,
					extras,
					pack.draft !== undefined,
					// Fused layout only (its decoder takes the features as a tensor; the old one joins them on the
					// CPU), and only when the decoder is meant for WebGPU too.
					graph === 'vision_encoder' && pack.fused === true && !onCpu.has('decoder_model_merged'),
				);
			} catch (e) {
				if (on !== 'webgpu' || options.backend !== 'auto') throw asError(e);
				// `auto` only: a graph that WebGPU refuses runs on the CPU, and the page says so.
				fallbackReason = asError(e).message;
				on = 'wasm';
				label = `Creating session ${index + 1} of ${graphs.length}, ${graph.replace(/_/g, ' ')}, on WASM (WebGPU refused it)`;
				since = Date.now();
				report(true);
				made = await createSession(
					graph,
					on,
					model!.data,
					weights!.data,
					`${graph}.onnx_data`,
					undefined,
					{},
					pack.draft !== undefined,
				);
			}
			sessions[graph] = made.session;
			reports.push({
				graph,
				backend: on,
				fallbackReason,
				placement: made.placement,
				bytes: model.data.byteLength + weights.data.byteLength,
				fromCache: weights.fromCache,
				keepError: weights.keepError ?? model.keepError,
				downloadSeconds: model.seconds + weights.seconds,
				createSeconds: made.seconds,
			});
			model = weights = undefined;
			if (on === 'webgpu') {
				// The device the runtime really runs on: the one handed in (the software adapter's), else its own.
				const used = device ?? ((await ort.env.webgpu.device) as GPUDevice | undefined);
				if (used) adapter = describe(used, used.adapterInfo);
				// The fused vision graph writes no [tokens, tokens] attention matrix (flash attention): no size check.
				if (used && graph === 'vision_encoder' && !pack.fused) {
					const limit = Math.min(used.limits.maxStorageBufferBindingSize, used.limits.maxBufferSize);
					visionOnGpu = {
						bytesPerValue: (pack.float16[0] ? 2 : 4) * (pack.headsPerStep ?? 1),
						limit: options.bufferLimit ? Math.min(limit, options.bufferLimit) : limit,
					};
				}
			}
		}
		const tableFile = pack.draft ? await files[2 * graphs.length]! : undefined;
		files[2 * graphs.length] = undefined;
		const tokenizer = await tokenizerLoad;
		const runner = new Runner(
			ort.Tensor,
			{
				vision: sessions.vision_encoder!,
				embed: sessions.embed_tokens,
				decoder: sessions.decoder_model_merged!,
				draft: sessions.draft,
			},
			tokenizer,
			{ logSeverityLevel: 2 },
		);
		// Draft packs: the tied table once for both graphs, and the reader's static cache (draft.ts, runner.ts).
		const decoderOn = reports.find((r) => r.graph === 'decoder_model_merged')!.backend;
		const onGpu = kvOnGpu(decoderOn, device);
		// The vision output left in a GPU buffer goes to the decoder as it is; a decoder that ended up on the CPU
		// (WebGPU refused it) gets it read back first.
		runner.featuresToCpu = !onGpu;
		let draftReport: DraftReport | undefined;
		let tableBytes = tableFile?.data;
		const gpuDevice =
			decoderOn === 'webgpu'
				? (device ?? ((await ort.env.webgpu.device) as GPUDevice | undefined))
				: undefined;
		const float16 = pack.float16[2]!;
		const draftConfig = (tableOnGpu: boolean): DraftConfig => {
			const table = makeTable(
				tableBytes!,
				float16,
				tableOnGpu ? gpuDevice : undefined,
				pack.draft?.tableStorage === 'float16',
			);
			return {
				table,
				tableOnGpu: tableOnGpu && gpuDevice !== undefined,
				k: draftK,
				cacheMode: onGpu ? 'in-place' : 'cpu-slice',
				makeCache: onGpu && gpuDevice ? (capacity) => makeCache(gpuDevice, capacity, float16) : undefined,
			};
		};
		if (tableBytes) {
			label = 'Widening the token table to float32';
			step = 'session';
			detail = 'token table, widened to float32';
			since = Date.now();
			report(true);
			runner.setDraft(draftConfig(gpuDevice !== undefined));
			draftReport = {
				k: draftK,
				cacheMode: runner.draft!.cacheMode,
				tableOnGpu: runner.draft!.tableOnGpu,
			};
		}
		// A warm-up read of a blank 64 x 64 image (vision, first step, one more token): WebGPU compiles its shaders
		// on first use, and this way that is paid here rather than on the first page. Shapes that differ on a real
		// page may still compile a few more.
		let warmupSeconds: number | undefined;
		if (options.warmup !== false && reports.some((r) => r.backend === 'webgpu')) {
			label = 'Warming up (compiling GPU shaders)';
			step = 'warmup';
			detail = undefined;
			since = Date.now();
			report(true);
			const warmStarted = performance.now();
			const blank = preprocess(new Uint8ClampedArray(64 * 64 * 4).fill(255), 64, 64, 4);
			try {
				// Draft packs: 3 tokens, the end token not stopping it, so that one draft and one verify call run.
				await runner.read(blank, { maxNewTokens: 3, warmup: true });
			} catch (e) {
				if (!runner.draft?.tableOnGpu) throw e;
				// The table as a GPU input was refused: a CPU tensor, uploaded each call (slower, the same numbers).
				draftReport!.tableNote = `the table as a GPU input failed (${asError(e).message.slice(0, 160)}); a CPU tensor instead`;
				runner.draft.table.dispose();
				runner.setDraft(draftConfig(false));
				await runner.read(blank, { maxNewTokens: 3, warmup: true });
			}
			warmupSeconds = (performance.now() - warmStarted) / 1000;
			if (draftReport && runner.draft) {
				draftReport.tableOnGpu = runner.draft.tableOnGpu;
				draftReport.cacheMode = runner.draft.cacheMode;
				draftReport.cacheNote = runner.draft.cacheNote;
			}
		}
		// The encoder's speed on this device (speed.ts): the page reads smaller by default on a slow GPU.
		let speed: SpeedReport | undefined;
		if (reports.find((r) => r.graph === 'vision_encoder')?.backend === 'webgpu') {
			label = 'Measuring the speed of this GPU';
			step = 'warmup';
			detail = undefined;
			since = Date.now();
			report(true);
			speed = await measureSpeed(runner, picked.adapter, pack, probeExtras, options);
		}
		tableBytes = undefined; // the tensor holds its own copy (GPU buffer, or the CPU tensor's view)
		const result: InitializeResult = {
			warmupSeconds,
			draft: draftReport,
			speed,
			choice: options.pack,
			pack: pack.name,
			filesFrom: new URL('.', new URL(urls[0]!, location.href)).href,
			selfcheck,
			backend,
			adapter: backend === 'webgpu' ? adapter : undefined,
			sessions: reports,
			kvOnGpu: kvOnGpu(reports.find((r) => r.graph === 'decoder_model_merged')!.backend, device),
			visionOutputOnGpu:
				pack.fused === true &&
				reports.find((r) => r.graph === 'vision_encoder')!.backend === 'webgpu' &&
				!runner.featuresToCpu &&
				kvOnGpu('webgpu', device),
			wasmThreads: ort.env.wasm.numThreads ?? 1,
			crossOriginIsolated: isolated,
			loadSeconds: (performance.now() - started) / 1000,
			runtime: `onnxruntime-web ${ort.env.versions.web ?? ''}`,
		};
		state('ready', `${pack.label} ready`);
		return { runner, result };
	})().catch((e) => {
		reader = undefined;
		const err = asError(e);
		state('error', err.message);
		throw err;
	});
	return reader;
}

/** The image's pixels as stored: no colour management, no alpha premultiplication. */
async function decodeImage(image: Blob): Promise<ImageData> {
	const bitmap = await createImageBitmap(image, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
	try {
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		const context = canvas.getContext('2d', { willReadFrequently: true });
		if (!context) throw new Error('This browser gave no 2D canvas in the worker.');
		context.drawImage(bitmap, 0, 0);
		return context.getImageData(0, 0, bitmap.width, bitmap.height);
	} finally {
		bitmap.close();
	}
}

interface Decoded {
	data: Uint8ClampedArray | Uint8Array;
	width: number;
	height: number;
}

/** The image scaled down so that its longer side is at most `maxSide` pixels (Pillow's bilinear), or itself. */
function scaleToSide(pixels: Decoded, maxSide: number): Decoded {
	const longer = Math.max(pixels.width, pixels.height);
	if (!(maxSide > 0) || longer <= maxSide) return pixels;
	const width = Math.max(1, Math.round((pixels.width * maxSide) / longer));
	const height = Math.max(1, Math.round((pixels.height * maxSide) / longer));
	// Three channels come back; the fourth is filled in so that the rest sees the same layout.
	const rgb = resizeBilinear(pixels.data, pixels.width, pixels.height, 4, width, height);
	const data = new Uint8Array(width * height * 4);
	for (let i = 0, j = 0; j < rgb.length; i += 4, j += 3) {
		data[i] = rgb[j]!;
		data[i + 1] = rgb[j + 1]!;
		data[i + 2] = rgb[j + 2]!;
		data[i + 3] = 255;
	}
	return { data, width, height };
}

/** The vision encoder's largest buffer: one head's attention, (patches + class tokens) squared values. */
function attentionBytes(grid: { rows: number; cols: number }, bytesPerValue: number): number {
	const tokens = grid.rows * grid.cols + VISION_EXTRA_TOKENS;
	return tokens * tokens * bytesPerValue;
}

/** The longest side (a multiple of 16 px) at which the page's attention matrix fits the device. */
function sideThatFits(
	width: number,
	height: number,
	vision: { bytesPerValue: number; limit: number },
): number {
	const longer = Math.max(width, height);
	for (let side = Math.floor(Math.min(longer, 2048) / 16) * 16; side > 16; side -= 16) {
		const w = Math.max(1, Math.round((width * side) / longer));
		const h = Math.max(1, Math.round((height * side) / longer));
		if (attentionBytes(gridOf(w, h), vision.bytesPerValue) <= vision.limit) return side;
	}
	return 16;
}

async function read(image: Blob, options: ReadOptions, job: Job): Promise<ReadResult> {
	if (!reader) throw new Error('Load a pack before reading a page.');
	const { runner } = await reader;
	return serial(job, async () => {
		state('reading', 'Preparing the page', undefined, 'prepare');
		const started = performance.now();
		const pixels = await decodeImage(image);
		const given = scaleToSide(pixels, options.maxSide ?? 0);
		const largestBuffer = visionOnGpu && {
			bytes: attentionBytes(gridOf(given.width, given.height), visionOnGpu.bytesPerValue),
			limit: visionOnGpu.limit,
		};
		if (visionOnGpu && largestBuffer && largestBuffer.bytes > largestBuffer.limit) {
			const { rows, cols } = gridOf(given.width, given.height);
			const fitSide = sideThatFits(given.width, given.height, visionOnGpu);
			const mb = (n: number) => `${(n / 2 ** 20).toFixed(0)} MiB`;
			throw Object.assign(
				new Error(
					`This page is too large for this WebGPU adapter: ${rows} x ${cols} patches need one buffer of ` +
						`${mb(largestBuffer.bytes)} in the vision encoder, and the adapter allows ${mb(largestBuffer.limit)}. ` +
						`Scaled down to ${fitSide} px on its longer side it fits.` +
						(visionOnGpu.bytesPerValue > 2 && loadedPack?.headsPerStep
							? ' Or load the fp16 pack (one head at a time, a quarter of the buffer).'
							: ''),
				),
				{ name: PAGE_TOO_LARGE, fitSide },
			);
		}
		const page = preprocess(given.data, given.width, given.height, 4);
		const report: PageReport = {
			width: pixels.width,
			height: pixels.height,
			readWidth: given.width,
			readHeight: given.height,
			largestBuffer,
			contentSize: page.contentSize,
			imageSize: page.imageSize,
			rows: page.rows,
			cols: page.cols,
		};
		const preprocessSeconds = (performance.now() - started) / 1000;
		post({ type: 'page', id: job.id, page: report });
		checkCancelled(job);
		state('reading', `Encoding the page (${page.rows} x ${page.cols} patches)`, undefined, 'vision');
		const decodeStarted = { at: 0 };
		let posted = 0;
		let yielded = 0;
		// The token callback's parts (Timings): the turn of the event loop, and the text and its post.
		const callback = { yield: 0, post: 0 };
		try {
			const result = await runner.read(page, {
				maxNewTokens: options.maxNewTokens ?? MAX_NEW,
				rule: options.rule === 'plain' ? PLAIN : PUBLISHED,
				cancelled: () => job.cancelled,
				onVisionDone: () =>
					state('reading', 'First decoder step (the whole page at once)', undefined, 'prefill'),
				onToken: async (_token, ids, step) => {
					const now = performance.now();
					if (step === 0) {
						decodeStarted.at = now;
						job.writing = true;
						state('reading', 'Writing', undefined, 'decode');
					}
					// A turn of the event loop between steps, so that a Stop from the page reaches this worker. Not
					// setTimeout(0): nested timers are clamped to 4 ms, which cost 4 ms a token (14 Dec, Timings).
					// At most one every YIELD_EVERY_MS: the tokens of one draft round come microseconds apart (no GPU
					// call between them), so a turn per token only adds turns; one a round reaches a Stop as soon.
					if (now - yielded >= YIELD_EVERY_MS) {
						await yieldToEvents();
						yielded = performance.now();
						callback.yield += (yielded - now) / 1000;
					}
					if (step > 0 && now - posted < TOKENS_EVERY_MS && (step + 1) % 8 !== 0) return;
					posted = now;
					const postStarted = performance.now();
					post({
						type: 'tokens',
						id: job.id,
						tokens: {
							tokens: step + 1,
							raw: runner.streamAnswer(ids),
							seconds: (now - decodeStarted.at) / 1000,
						},
					});
					callback.post += (performance.now() - postStarted) / 1000;
				},
			});
			if (result.draft?.outside)
				Object.assign(result.draft.outside, { onTokenYield: callback.yield, onTokenPost: callback.post });
			const after = result.decodeSeconds - result.firstStepSeconds;
			return {
				page: report,
				newIds: result.newIds,
				raw: result.raw,
				blocks: result.blocks,
				tokens: result.tokens,
				finish: result.finish,
				ended: result.ended,
				prefixLength: result.prefixLength,
				preprocessSeconds,
				visionSeconds: result.visionSeconds,
				firstStepSeconds: result.firstStepSeconds,
				decodeSeconds: result.decodeSeconds,
				runSeconds: result.runSeconds,
				draft: result.draft,
				tokensPerSecond: result.tokens > 1 && after > 0 ? (result.tokens - 1) / after : 0,
			};
		} finally {
			state('ready', 'Ready');
		}
	});
}

/** The encoder on `page`, its output read back (so its GPU work is done): seconds. */
async function timeEncoder(runner: Runner, page: ReturnType<typeof preprocess>): Promise<number> {
	const started = performance.now();
	const features = await runner.encodePage(page);
	try {
		if (features.location === 'gpu-buffer') await features.getData();
	} finally {
		features.dispose();
	}
	return (performance.now() - started) / 1000;
}

/**
 * The encoder on a blank CALIBRATION page, twice (the first run may compile shaders for its shapes), scaled to a
 * full page (speed.ts). Kept in IndexedDB per runtime, adapter, the pack's vision graph and the device options, as
 * the self-check's results are; `selfcheck=fresh` measures again.
 */
async function measureSpeed(
	runner: Runner,
	adapter: GPUAdapter | undefined,
	pack: Pack,
	extras: WebGpuExtras,
	options: InitializeOptions,
): Promise<SpeedReport> {
	const info = adapter?.info;
	const key = `speed:${JSON.stringify([
		SPEED_VERSION,
		ort.env.versions.web ?? '',
		pack.sameFiles?.vision_encoder ?? pack.name,
		info ? [info.vendor, info.architecture, info.device, info.description, info.isFallbackAdapter] : [],
		options.subgroups ?? true,
		extras,
	])}`;
	if (!options.selfcheckFresh) {
		const kept = await probeCache<{ runs: number[]; at: number }>('get', key);
		if (kept?.runs.length) return speedReport(kept.runs, kept.at);
	}
	const { width, height } = CALIBRATION;
	const blank = preprocess(new Uint8ClampedArray(width * height * 4).fill(255), width, height, 4);
	const runs = [await timeEncoder(runner, blank), await timeEncoder(runner, blank)];
	await probeCache('put', key, { runs, at: Date.now() });
	return speedReport(runs);
}

async function handle(msg: WorkerRequest, job: Job) {
	try {
		if (msg.type === 'initialize') {
			const key = JSON.stringify([msg.modelBase, msg.pack, msg.backend, msg.cpuGraphs ?? [], msg.draft]);
			if (configured && configured !== key) throw new Error('This worker already holds another pack.');
			configured = key;
			const { result } = await load(msg);
			succeed(job, result);
		} else if (msg.type === 'read') {
			succeed(job, await read(msg.image, msg, job));
		}
	} catch (e) {
		fail(job, e);
	}
}

scope.addEventListener('message', ({ data }: MessageEvent<WorkerRequest>) => {
	if (data.type === 'cancel') {
		const job = jobs.get(data.targetId);
		if (job) {
			job.cancelled = true;
			if (!job.writing) fail(job, abortError());
		}
		return;
	}
	if (jobs.has(data.id)) {
		post({
			type: 'error',
			id: data.id,
			error: { name: 'Error', message: 'A request with this ID is already running.' },
		});
		return;
	}
	const job: Job = { id: data.id, cancelled: false, complete: false, writing: false };
	jobs.set(data.id, job);
	void handle(data, job);
});
