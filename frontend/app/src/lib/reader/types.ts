/**
 * The packs of the reader and the messages between the page and the reader worker
 * (initialize / read / cancel, one id per request; `state` and `tokens` messages while a request runs).
 */
import type { ReaderWord } from '@ra-atr/reading';
import type { Looked } from '@ra-atr/document';
import type { DraftStats } from './draft';
import type { AdapterNote } from './gpu-kind';
import type { Prepared } from './prepare';
import type { Graph, Rule } from './runner';
import type { SelfCheckReport } from './selfcheck';
import type { SpeedReport } from './speed';

/** WebGPU, or the ONNX runtime's WebAssembly build on the CPU. */
export type Backend = 'webgpu' | 'wasm';

/**
 * How the backend is chosen.
 * - `auto`: WebGPU when the browser has a hardware adapter, else WASM (a software adapter is slower than WASM);
 *   a graph that cannot be created on WebGPU is created on WASM instead.
 * - `webgpu`: WebGPU on whatever adapter the browser gives, no falling back.
 * - `webgpu-software`: WebGPU on the browser's software (fallback) adapter, for tests without a GPU.
 * - `wasm`: the CPU.
 */
export type BackendChoice = 'auto' | 'webgpu' | 'webgpu-software' | 'wasm';

export type PackName = 'fast32w16d' | 'fast32w16' | 'fast16v' | 'mix_v16_d32' | 'fast16' | 'fp16' | 'q8v';

/** A pack, or `auto`: the self-check's ladder picks it (selfcheck.ts). */
export type PackChoice = PackName | 'auto';

export interface Pack {
	name: PackName;
	label: string;
	/** The plain name the page shows. */
	title: string;
	/** What is inside and how it reads, in a few words. */
	note: string;
	/** Bytes of the three weight files (vision, token table, decoder), as exported on 7 December. */
	bytes: [number, number, number];
	/** Which graphs (vision, token table, decoder) compute in float16: WebGPU needs `shader-f16` for those. */
	float16: [boolean, boolean, boolean];
	/**
	 * Vision attention heads computed together (export_onnx.py --attention-heads-per-step): fewer, larger GPU
	 * dispatches, and a largest buffer that many times one head's [tokens, tokens] matrix.
	 */
	headsPerStep?: number;
	/**
	 * The fused layout (runs/htr/onnx/export_fused.py, 12-13 Dec): two graphs, no embed_tokens. The vision
	 * attention is one MultiHeadAttention node a block (flash attention on WebGPU, no [tokens, tokens] buffer);
	 * the decoder has GroupQueryAttention, the token table folded into its tied lm_head (input_ids in) and its
	 * cache in and out in the graph's own float type.
	 */
	fused?: boolean;
	/**
	 * WebGPU option for MatMulNBits: accumulate in f32 rather than in f16 (onnxruntime-web 1.31 docs: the same
	 * memory traffic). On for the 8-bit packs, whose CPU measurements accumulate in f32.
	 */
	matmulFp32Accumulation?: boolean;
	/**
	 * A draft pack (13 Dec; runs/htr/onnx/export_draft.py): the fused vision graph, the block-verifying decoder
	 * (logits of every new row, the reader's layer 1/4/8 states, the tied table as an input), the DFlash2 draft
	 * (draft.onnx) and the tied table once, as a raw file (table_t.bin, [1024, 72512] in the decoder's float
	 * type), fed to both graphs. `base` is the same rung's pack without the draft. `tableStorage: 'float16'`: the
	 * file is float16 and the page widens it to the decoder's float32 as it writes the GPU buffer (fast32w16d).
	 */
	draft?: { base: PackName; tableBytes: number; tableStorage?: 'float16' | undefined } | undefined;
	/**
	 * Graphs whose two files are byte for byte those of another pack: fetched from that pack's folder, so a mirror
	 * holds them once and the browser keeps one copy for both packs.
	 */
	sameFiles?: Partial<Record<Graph | 'table_t', PackName>> | undefined;
}

/**
 * The packs the page can load (14 Dec: only those on the model repo, directly or through `sameFiles`): the default
 * and its plain base (the ladder's rungs a and b), the half-precision encoder offer (fast16v, its plain base
 * mix_v16_d32, and fast16 whose vision graph both use), and rung d's old layout (fp16, q8v). The other exports
 * (fast16d, fast32d, fast8h16, fast8, fast32, mix_v32_d16, fp16_g4, q8, q4, fp32_web) were dropped from the page:
 * they are not on the repo.
 */
export const PACKS: readonly Pack[] = [
	{
		name: 'fast16',
		title: 'Fast, float16',
		label: 'fast fp16',
		note: "Fused graphs (flash attention, one decoder call a token), float16 throughout: the fp16 pack's numbers. Needs shader-f16.",
		bytes: [877_957_344, 0, 379_445_248],
		float16: [true, false, true],
		fused: true,
	},
	{
		name: 'fast32w16',
		title: 'Fast layout in float32, half the download (testing)',
		label: 'fast fp32, fp16 weights (test)',
		note: 'fast32 with the vision weights stored in float16 and cast to float32 while the session is made (runs/htr/onnx/make_w16.py): float32 arithmetic, no shader-f16 needed.',
		bytes: [878_533_600, 0, 758_890_496],
		float16: [false, false, false],
		fused: true,
		sameFiles: { vision_encoder: 'fast32w16d' },
	},
	{
		name: 'fast32w16d',
		title: 'Fast, float32 arithmetic (default)',
		label: 'fast fp32, fp16 weights, draft',
		note: 'Every weight stored in float16 (vision, decoder, draft, the tied table) and widened to float32 when the session is made: the download of the float16 packs, the readings of float32 (63 of 65 test pages token-identical to the CPU reference, 64 keep every tag). No shader-f16 needed.',
		bytes: [878_533_600, 0, 231_112_704],
		float16: [false, false, false],
		fused: true,
		draft: { base: 'fast32w16', tableBytes: 148_504_576, tableStorage: 'float16' },
	},
	{
		name: 'fast16v',
		title: 'Fast, half-precision vision encoder, with draft',
		label: 'fast fp16 vision, fp32 decoder, draft',
		note: "The default's decoder, draft and token table (float16 weights, float32 arithmetic) with the vision encoder computing in float16: on GPUs with fast float16 arithmetic the wait before the first token may be shorter (no faster on an NVIDIA RTX card: 0.90 s against 0.95 s a full page). On the 65 test pages on real WebGPU: CER 3.81 % against 3.83 % (the CPU reference), boxes 0.9095 against 0.9095, 56 of 65 pages keep every box and class tag against 64 for the default; 40 token-identical against 63. Needs shader-f16; its float16 vision attention must pass the self-check.",
		bytes: [877_957_344, 0, 231_112_704],
		float16: [true, false, false],
		fused: true,
		draft: { base: 'mix_v16_d32', tableBytes: 148_504_576, tableStorage: 'float16' },
		// Every file is another pack's: the float16 fused vision graph of fast16, the rest of fast32w16d.
		sameFiles: {
			vision_encoder: 'fast16',
			decoder_model_merged: 'fast32w16d',
			draft: 'fast32w16d',
			table_t: 'fast32w16d',
		},
	},
	{
		name: 'mix_v16_d32',
		title: 'Half-precision vision encoder, no draft',
		label: 'fast fp16 vision, fp32 decoder',
		note: 'fast16v without the draft (draft=0): the fused float16 vision encoder with the fused float32 decoder. Needs shader-f16.',
		bytes: [877_957_344, 0, 758_890_496],
		float16: [true, false, false],
		fused: true,
		// Byte for byte fast16's vision graph and fast32w16's decoder (cmp, 14 Dec): both on the model repo.
		sameFiles: { vision_encoder: 'fast16', decoder_model_merged: 'fast32w16' },
	},
	{
		name: 'fp16',
		title: 'Best quality',
		label: 'fp16',
		note: 'float16 throughout; reads as the PyTorch model on the test pages. Needs shader-f16.',
		bytes: [877_957_344, 148_504_576, 379_445_248],
		float16: [true, true, true],
	},
	{
		name: 'q8v',
		title: 'Smallest, works without shader-f16',
		label: 'q8v',
		note: '8-bit vision and decoder in float32 arithmetic, float16 token table; the smallest vision encoder.',
		bytes: [584_992_512, 148_504_576, 219_727_872],
		float16: [false, true, false],
		sameFiles: { embed_tokens: 'fp16' },
	},
];

export type WorkerPhase = 'idle' | 'loading' | 'ready' | 'reading' | 'error';

export interface WorkerState {
	phase: WorkerPhase;
	label: string;
	backend: Backend;
	/** Percent of the bytes to download, while loading. ra-atr: and of the page, while the vision encoder takes it in. */
	progress?: number | undefined;
	/** What is happening now, for the status line. */
	step?: LoadStep | ReadStep | undefined;
	/** Date.now() when that step began: the page ticks a timer from it. */
	since?: number | undefined;
	/** Bytes over all files of the pack, while loading. */
	bytes?: { done: number; total: number; perSecond: number; fromDisk: boolean } | undefined;
	/** The step's object in words, e.g. the graph whose session is being made and its number ("vision encoder, 1 of 3"). */
	detail?: string | undefined;
	/** The WebGPU adapter in words and whether it looks integrated (gpu-kind.ts), once the worker has one. */
	adapter?: AdapterNote | undefined;
}

/** Start-up steps: the GPU self-check, the pack's files, a session per graph, the warm-up read. */
export type LoadStep = 'selfcheck' | 'download' | 'session' | 'warmup';
export type ReadStep = 'prepare' | 'vision' | 'prefill' | 'decode';

/** The WebGPU adapter the worker runs on (or would run on). */
export interface AdapterReport {
	vendor: string;
	architecture: string;
	device: string;
	description: string;
	/** A software adapter (SwiftShader in Chrome). */
	fallback: boolean;
	shaderF16: boolean;
	features: string[];
	/** Limits of the device the runtime uses (it asks for the adapter's maxima, not WebGPU's defaults). */
	maxBufferSize: number;
	maxStorageBufferBindingSize: number;
}

/** Where the nodes of one graph run, from the runtime's own log of its node placement. */
export interface Placement {
	/** Nodes by execution provider, e.g. { WebGpuExecutionProvider: 5040, CPUExecutionProvider: 12 }. */
	nodes: Record<string, number>;
	/** The operators of the nodes that are not on WebGPU, with their counts. */
	cpuOperators: Record<string, number>;
}

export interface SessionReport {
	graph: Graph;
	/** What the session was created on. */
	backend: Backend;
	/** The error of the attempt on WebGPU, when the graph fell back to WASM. */
	fallbackReason?: string | undefined;
	placement?: Placement | undefined;
	bytes: number;
	fromCache: boolean;
	/** Why the files could not be kept in the browser for the next visit. */
	keepError?: string | undefined;
	downloadSeconds: number;
	createSeconds: number;
}

/**
 * ra-atr: another model of the same architecture, read with the graphs of the pack `fast32w16d` over the weights that
 * its authors published (tools/original-reader/graphs.py).
 */
export interface OwnWeights {
	/** The folder with the graphs, on this site, ending in `/`. */
	graphs: string;
	/** The files that each graph takes its weights from: the graph's name for one, and its address. */
	files: Record<OwnGraph, Record<string, string>>;
	/** Those of the files whose values are bfloat16, which the browser's runtime does not know (half.ts). */
	bfloat16?: readonly string[] | undefined;
	/** Where the token table lies in one of the decoder's files; decoder and drafter take it as an input. */
	table: { file: string; offset: number; length: number };
}
export type OwnGraph = 'vision_encoder' | 'decoder_model_merged' | 'draft';
/** ra-atr: the pack whose graphs these are, and whose place in the self-check's ladder they have. */
export const OWN_PACK = 'fast32w16d' satisfies PackName;

export interface InitializeOptions {
	/** The folder of the packs, ending in `/`: `<modelBase><pack>/<graph>.onnx`. */
	modelBase: string;
	/**
	 * A pack's folder relative to modelBase when it is not the pack's name (e.g. `{"fp16": "../fp16"}` on the
	 * Hugging Face model repo, whose fp16 export sits beside the web packs).
	 */
	packFolders?: Partial<Record<PackName, string>> | undefined;
	/**
	 * Query parameters to add to every request of this site's own files the worker makes (`__sign=...` on a private
	 * Hugging Face Space: the page's own requests are let through by their referrer, which holds the page's query,
	 * but a worker's referrer is its script's address, so its requests must carry the signature themselves).
	 */
	authQuery?: string | undefined;
	/** The folder with tokenizer.json and tokenizer_config.json, ending in `/`. */
	tokenizerBase: string;
	/** The folder with the ONNX runtime's wasm build (static/ort), ending in `/`. */
	ortBase: string;
	/** The folder with the self-check's probe graphs and expected outputs (static/selfcheck), ending in `/`. */
	selfcheckBase: string;
	/**
	 * ra-atr: the folder with the decoder graphs that also say where on the page they looked and which scores are the
	 * highest (static/decoders), ending in `/`; unset: no word boxes.
	 */
	decodersBase?: string | undefined;
	/** ra-atr: the folder with the vision encoders in steps (static/encoders), ending in `/`; unset: as one graph. */
	encodersBase?: string | undefined;
	/** `auto`: the ladder of selfcheck.ts; a pack name forces that pack (its probe still runs and is reported). */
	pack: PackChoice;
	/** ra-atr: read with another model than the packs'; WebGPU only, and only where the self-check passes. */
	own?: OwnWeights | undefined;
	/** ra-atr: what the model is decoded with; unset: runner.ts PUBLISHED. */
	rule?: Rule | undefined;
	/** ra-atr: the folder that the files are kept in; unset: download.ts STORE_DIR. */
	store?: string | undefined;
	backend: BackendChoice;
	/** Graphs to run on the CPU (WASM) even when the others are on WebGPU. */
	cpuGraphs?: Graph[];
	/** Keep the downloaded files in the browser's Cache Storage. */
	cache?: boolean;
	/** WASM threads; 0 lets the worker choose. */
	threads?: number;
	/** For tests: treat the device's largest buffer as this many bytes when checking a page's size. */
	bufferLimit?: number;
	/** WebGPU: MatMulNBits accumulates in f32 (`acc32=1`) or f16 (`acc32=0`); unset: the pack's choice. */
	matmulFp32Accumulation?: boolean | undefined;
	/** `subgroups=0`: the software adapter's device without the subgroups feature (tests). */
	subgroups?: boolean | undefined;
	/** WebGPU validation (`validation=`); unset: the runtime's default, 'basic'. */
	validationMode?: 'disabled' | 'wgpuOnly' | 'basic' | 'full' | undefined;
	/** `selfcheck=fresh`: run the probes again rather than take their results from this browser's cache. */
	selfcheckFresh?: boolean | undefined;
	/** `warmup=0`: no warm-up read after the sessions are made (to measure what the warm-up saves). */
	warmup?: boolean | undefined;
	/** `draft=K`: tokens the draft proposes a call on the draft packs (0: no draft; the ladder takes the plain packs). */
	draft?: number | undefined;
}

/** The draft path as set up at start-up. */
export interface DraftReport {
	k: number;
	/** How the reader's cache is kept (runner.ts CacheMode), after the warm-up tried it. */
	cacheMode: string;
	cacheNote?: string | undefined;
	/** The tied table is one GPU buffer fed to both graphs (else a CPU tensor uploaded each call). */
	tableOnGpu: boolean;
	tableNote?: string | undefined;
}

export interface InitializeResult {
	/** What was asked for: a pack, or `auto`. */
	choice: PackChoice;
	pack: PackName;
	/** The folder the pack's vision graph was fetched from (its other files may come from a shared folder). */
	filesFrom: string;
	/** Which pack and device the self-check chose, and why (or a forced pack's probe). */
	selfcheck: SelfCheckReport;
	backend: Backend;
	adapter?: AdapterReport | undefined;
	sessions: SessionReport[];
	/** The decoder's key/value cache stays in GPU buffers between steps (else it is read back each step). */
	kvOnGpu: boolean;
	/**
	 * The vision output stays in a GPU buffer and goes to the decoder as it is (fused packs, the runtime's own
	 * device): the vision call then returns before its GPU work ends, which finishes inside the first decoder call.
	 */
	visionOutputOnGpu?: boolean | undefined;
	/** The decoder says where the model looked, so that the words of a reading have a place. */
	placesWords: boolean;
	wasmThreads: number;
	crossOriginIsolated: boolean;
	loadSeconds: number;
	/** The warm-up read at the end of the load (WebGPU only), included in loadSeconds. */
	warmupSeconds?: number | undefined;
	/** Draft packs: the draft path's set-up. */
	draft?: DraftReport | undefined;
	/** The vision encoder on WebGPU: its measured speed and the page size it implies (speed.ts). */
	speed?: SpeedReport | undefined;
	runtime: string;
}

export interface ReadOptions {
	maxNewTokens?: number;
	/** `published`: the rule of the model's own server (runner.ts PUBLISHED). `plain`: argmax only. */
	rule?: 'published' | 'plain';
	/** Scale the image down to at most this many pixels on its longer side before reading; 0: as it is. */
	maxSide?: number;
	/** ra-atr: the image shows one table: the answer is made to begin with one. */
	asTable?: boolean;
}

/** The image as the model sees it. */
export interface PageReport {
	width: number;
	height: number;
	/** The size the model was given: the image's, unless `maxSide` scaled it down. */
	readWidth: number;
	readHeight: number;
	contentSize: [number, number];
	imageSize: [number, number];
	rows: number;
	cols: number;
	/**
	 * With the vision encoder on WebGPU: the bytes of its largest buffer for this page (one attention matrix,
	 * patches x patches values) and the largest buffer the device allows.
	 */
	largestBuffer?: { bytes: number; limit: number } | undefined;
}

/** The name of the error of a page whose attention matrix is larger than the device's largest buffer. */
export const PAGE_TOO_LARGE = 'PageTooLarge';

/** The answer so far, while it is being written. */
export interface TokensReport {
	tokens: number;
	raw: string;
	seconds: number;
}

export interface ReadResult {
	page: PageReport;
	newIds: number[];
	raw: string;
	/** ra-atr: the words, in reading order. */
	words?: ReaderWord[] | undefined;
	/** ra-atr: the logarithm of the probability the model gave each of `newIds`. */
	logProbs: number[];
	tokens: number;
	finish: 'stop' | 'length' | 'stopped';
	ended: boolean;
	prefixLength: number;
	preprocessSeconds: number;
	visionSeconds: number;
	firstStepSeconds: number;
	decodeSeconds: number;
	/** Steps after the first: seconds inside `session.run`, summed; the rest of decodeSeconds is JavaScript. */
	runSeconds: number;
	/** New tokens a second after the first decoder step (which reads the whole page). */
	tokensPerSecond: number;
	/** Draft packs: reader and draft calls, tokens kept a reader call, time in each graph's session.run. */
	draft?: DraftStats | undefined;
}

export type WorkerRequest =
	| ({ type: 'initialize'; id: string } & InitializeOptions)
	/** ra-atr: `prepared`: the image, made ready for the model already. */
	| ({ type: 'read'; id: string; image: Blob; prepared?: Prepared | undefined } & ReadOptions)
	| { type: 'cancel'; id: string; targetId: string };

export type WorkerResponse =
	| { type: 'state'; state: WorkerState }
	| { type: 'page'; id: string; page: PageReport }
	| { type: 'tokens'; id: string; tokens: TokensReport }
	/** ra-atr: where the model has looked since the last of these, in pixels of the image given to `read`. */
	| { type: 'looked'; id: string; looked: Looked }
	| { type: 'result'; id: string; result: unknown }
	| { type: 'error'; id: string; error: { name: string; message: string; fitSide?: number | undefined } };
