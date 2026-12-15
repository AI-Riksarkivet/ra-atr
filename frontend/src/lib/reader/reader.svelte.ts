/**
 * The page's side of the reader worker: one worker, a promise per request, cancellation through an AbortSignal,
 * and the worker's state as reactive state. A worker holds one pack on one backend; `initialize` starts a new
 * worker when the choice changes.
 */
import type {
	InitializeOptions,
	InitializeResult,
	PageReport,
	ReadOptions,
	ReadResult,
	TokensReport,
	WorkerRequest,
	WorkerResponse,
	WorkerState,
} from './types';

interface Pending {
	resolve: (v: unknown) => void;
	reject: (e: Error) => void;
	onPage?: ((page: PageReport) => void) | undefined;
	onTokens?: ((tokens: TokensReport) => void) | undefined;
}

const IDLE: WorkerState = { phase: 'idle', label: 'No pack loaded', backend: 'webgpu' };

/** Distributes Omit over the request union, so that each request keeps its own fields. */
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

export class ReaderClient {
	state = $state<WorkerState>(IDLE);
	/** What the loaded pack runs on; undefined until a pack is ready. */
	loaded = $state<InitializeResult>();

	#worker: Worker | undefined;
	#pending = new Map<string, Pending>();
	#next = 0;

	#start(): Worker {
		const worker = new Worker(new URL('./reader.worker.ts', import.meta.url), {
			type: 'module',
			name: 'reader',
		});
		worker.addEventListener('message', ({ data }: MessageEvent<WorkerResponse>) => {
			if (worker !== this.#worker) return;
			if (data.type === 'state') {
				this.state = data.state;
				return;
			}
			const p = this.#pending.get(data.id);
			if (!p) return;
			if (data.type === 'page') p.onPage?.(data.page);
			else if (data.type === 'tokens') p.onTokens?.(data.tokens);
			else {
				this.#pending.delete(data.id);
				if (data.type === 'result') p.resolve(data.result);
				else {
					const e = new Error(data.error.message);
					e.name = data.error.name;
					p.reject(Object.assign(e, { fitSide: data.error.fitSide }));
				}
			}
		});
		worker.addEventListener('error', (event) => {
			if (worker !== this.#worker) return;
			this.state = { ...this.state, phase: 'error', label: event.message || 'The reader worker failed.' };
			this.#rejectAll(new Error(event.message || 'The reader worker failed.'));
		});
		return worker;
	}

	#rejectAll(e: Error) {
		for (const p of this.#pending.values()) p.reject(e);
		this.#pending.clear();
	}

	#request<T>(
		msg: WithoutId<WorkerRequest>,
		signal?: AbortSignal,
		handlers: Pick<Pending, 'onPage' | 'onTokens'> = {},
	): Promise<T> {
		const worker = (this.#worker ??= this.#start());
		const id = `r${++this.#next}`;
		return new Promise<T>((resolve, reject) => {
			if (signal?.aborted) {
				reject(new DOMException('Aborted', 'AbortError'));
				return;
			}
			this.#pending.set(id, { resolve: resolve as (v: unknown) => void, reject, ...handlers });
			signal?.addEventListener(
				'abort',
				() => worker.postMessage({ type: 'cancel', id: `c${id}`, targetId: id } satisfies WorkerRequest),
				{ once: true },
			);
			worker.postMessage({ ...msg, id } as WorkerRequest);
		});
	}

	/** Load a pack in a new worker; the worker that held another pack is closed, which frees its memory. */
	async initialize(options: InitializeOptions): Promise<InitializeResult> {
		this.destroy();
		this.state = {
			phase: 'loading',
			label: 'Starting',
			backend: options.backend === 'wasm' ? 'wasm' : 'webgpu',
		};
		const result = await this.#request<InitializeResult>({ type: 'initialize', ...options });
		this.loaded = result;
		return result;
	}

	/**
	 * Read one page. `onTokens` gets the answer so far while it is written. Aborting the signal while the answer
	 * is written ends the request with what was written (`finish: 'stopped'`); before that it rejects.
	 */
	read(
		image: Blob,
		options: ReadOptions = {},
		handlers: Pick<Pending, 'onPage' | 'onTokens'> = {},
		signal?: AbortSignal,
	): Promise<ReadResult> {
		return this.#request({ type: 'read', image, ...options }, signal, handlers);
	}

	destroy() {
		this.#worker?.terminate();
		this.#worker = undefined;
		this.loaded = undefined;
		this.state = IDLE;
		this.#rejectAll(new DOMException('Closed', 'AbortError'));
	}
}
