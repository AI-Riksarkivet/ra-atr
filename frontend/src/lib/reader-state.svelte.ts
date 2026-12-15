/**
 * The page reader as the viewer uses it: load it, read pages and regions one after another, stop.
 * It stands beside HTRWorkerState (the line pipeline); a session uses one of the two.
 *
 * The model code is in lib/reader/ (ported, see its PROVENANCE.md). This file is ra-atr's own.
 */
import { splitBlocks } from './reader/answer';
import { ReaderClient } from './reader/reader.svelte';
import { autoSideFor } from './reader/speed';
import { PAGE_TOO_LARGE, type ReadResult } from './reader/types';
import {
	applyBlocks,
	beginRead,
	clearFailedReads,
	finishRead,
	groupsReplacedBy,
	rereadPlan,
	type PlannedRead,
	type Rect,
} from './reader-document';
import { READER_MODEL_BASE, READER_PACK_FOLDERS, READER_TOKENIZER_BASE } from './reader-config';
import { CPU_MAX_PATCHES, sideWithin } from './reader-size';
import type { ImageDocument, PageRead } from './types';

/** How many times a load is tried when the network cuts a download off. */
const LOAD_ATTEMPTS = 3;

/** What this browser can run the reader on, found before anything is downloaded. */
export type ReaderSupport = 'unknown' | 'gpu' | 'cpu';

interface Job {
	docId: string;
	plan: PlannedRead;
	/** The viewer's handle on a drawn region, so that it can end the region's spinner. */
	ticket?: string;
	signal: AbortSignal;
	done: () => void;
}

export interface ReaderHost {
	/** The document as the app holds it now (it may have been removed while a read waited). */
	document(docId: string): ImageDocument | undefined;
	/** The image file's bytes. */
	image(docId: string): ArrayBuffer | undefined;
	/** Called after every change to a document. */
	changed(): void;
}

export class PageReaderState {
	client = new ReaderClient();
	support = $state<ReaderSupport>('unknown');
	loading = $state(false);
	loadError = $state('');
	/** The document and read being written now. */
	current = $state<{ docId: string; readId: string } | null>(null);
	/** Documents with a read running or waiting. */
	busyDocIds = $state<Set<string>>(new Set());

	/** Set by the viewer: a drawn region's read has ended (or was dropped). */
	onTicketDone: ((ticket: string) => void) | null = null;

	#host: ReaderHost;
	#queue: Job[] = [];
	#working = false;
	#abort = new AbortController();
	#tickets = 0;

	constructor(host: ReaderHost) {
		this.#host = host;
	}

	get ready(): boolean {
		return this.client.loaded !== undefined;
	}

	get busy(): boolean {
		return this.busyDocIds.size > 0;
	}

	/**
	 * Whether a hardware WebGPU adapter is there. Without one the reader's own ladder takes the CPU pack:
	 * about one to two minutes a page and several GB of memory, which the start screen says before the
	 * download starts.
	 */
	async probe(): Promise<ReaderSupport> {
		let support: ReaderSupport = 'cpu';
		try {
			const adapter =
				(await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })) ??
				(await navigator.gpu?.requestAdapter());
			if (adapter && !adapter.info.isFallbackAdapter) support = 'gpu';
		} catch {
			// No adapter: the CPU.
		}
		this.support = support;
		return support;
	}

	async load(): Promise<void> {
		if (this.loading || this.ready) return;
		this.loading = true;
		this.loadError = '';
		try {
			// Ask the browser not to evict the packs; a refusal changes nothing here.
			await navigator.storage?.persist?.().catch(() => false);
			const here = (path: string) => new URL(path, location.origin).href;
			for (let attempt = 1; ; attempt++) {
				try {
					await this.client.initialize({
						modelBase: READER_MODEL_BASE,
						packFolders: READER_PACK_FOLDERS,
						tokenizerBase: READER_TOKENIZER_BASE,
						ortBase: here(__ORT_BASE__),
						selfcheckBase: here('/selfcheck/'),
						pack: 'auto',
						backend: 'auto',
						cache: true,
					});
					break;
				} catch (e) {
					// A download cut off by the network (fetch reports those as a TypeError: a dropped
					// connection, a change of network) is tried again: the files that arrived whole are kept in
					// the browser, so only the others are fetched. Anything else is the model's or the device's.
					// The worker's errors arrive as plain Errors that carry the original's name.
					if ((e as Error).name !== 'TypeError' || attempt >= LOAD_ATTEMPTS) throw e;
				}
			}
		} catch (e) {
			const error = e as Error;
			if (error.name !== 'AbortError') this.loadError = error.message;
		} finally {
			this.loading = false;
		}
	}

	/** Close the worker: frees the model's memory. Reads that wait are dropped. */
	unload() {
		this.stop();
		this.client.destroy();
	}

	/**
	 * Read a page: the whole image, or again what was read on it before (reader-document.ts rereadPlan).
	 * Resolves when its reads have ended.
	 */
	async readDocument(docId: string): Promise<void> {
		const doc = this.#host.document(docId);
		const bytes = this.#host.image(docId);
		if (!doc || !bytes || this.busyDocIds.has(docId)) return;
		const size = doc.imageSize ?? (await this.#measure(docId, bytes));
		if (!size) return;
		const plan = rereadPlan(doc, size);
		clearFailedReads(doc);
		this.#host.changed();
		await Promise.all(plan.map((planned) => this.#enqueue(docId, planned)));
	}

	/**
	 * Read a region the user drew, as a page of its own. It replaces the blocks centred in it and the block
	 * it lies in (reader-document.ts groupsReplacedBy). Returns a ticket; `onTicketDone` is called with it
	 * when the read has ended.
	 */
	readRegion(docId: string, rect: Rect): string {
		const ticket = `read-ticket-${++this.#tickets}`;
		const doc = this.#host.document(docId);
		if (doc) {
			clearFailedReads(doc);
			this.#host.changed();
		}
		const region = {
			x: Math.round(rect.x),
			y: Math.round(rect.y),
			w: Math.round(rect.w),
			h: Math.round(rect.h),
		};
		// What it replaces is decided when the read starts: blocks may arrive in the region until then.
		void this.#enqueue(docId, { rect: region, whole: false, replaces: [] }, ticket);
		return ticket;
	}

	/** Read again a read that failed because the page was too large, at the size that fits. */
	async readScaledDown(docId: string, readId: string): Promise<void> {
		const doc = this.#host.document(docId);
		const read = doc?.reads?.find((r) => r.id === readId);
		if (!doc || !read?.fitSide) return;
		const planned: PlannedRead = {
			rect: read.rect,
			whole: read.whole,
			replaces: [],
			maxSide: read.fitSide,
		};
		clearFailedReads(doc);
		this.#host.changed();
		await this.#enqueue(docId, planned);
	}

	/** Stop the read that is running and drop those that wait. What was written is kept. */
	stop() {
		this.#abort.abort();
		this.#abort = new AbortController();
	}

	#enqueue(docId: string, plan: PlannedRead, ticket?: string): Promise<void> {
		return new Promise((done) => {
			this.#queue.push({ docId, plan, ticket, signal: this.#abort.signal, done });
			this.busyDocIds = new Set([...this.busyDocIds, docId]);
			void this.#work();
		});
	}

	async #work() {
		if (this.#working) return;
		this.#working = true;
		try {
			for (let job = this.#queue.shift(); job; job = this.#queue.shift()) {
				try {
					if (!job.signal.aborted) await this.#read(job);
				} finally {
					this.current = null;
					if (!this.#queue.some((waiting) => waiting.docId === job.docId)) {
						const busy = new Set(this.busyDocIds);
						busy.delete(job.docId);
						this.busyDocIds = busy;
					}
					if (job.ticket) this.onTicketDone?.(job.ticket);
					job.done();
				}
			}
		} finally {
			this.#working = false;
		}
	}

	async #measure(docId: string, bytes: ArrayBuffer) {
		try {
			const bitmap = await createImageBitmap(new Blob([bytes]));
			const size = { width: bitmap.width, height: bitmap.height };
			bitmap.close();
			const doc = this.#host.document(docId);
			if (doc) doc.imageSize = size;
			return size;
		} catch {
			return undefined;
		}
	}

	/** The image to hand to the model: the file itself for the whole page, a cut-out for a region. */
	async #imageFor(bytes: ArrayBuffer, plan: PlannedRead): Promise<Blob> {
		const file = new Blob([bytes]);
		if (plan.whole) return file;
		const bitmap = await createImageBitmap(file);
		try {
			const { x, y, w, h } = plan.rect;
			const canvas = new OffscreenCanvas(w, h);
			canvas.getContext('2d')!.drawImage(bitmap, -x, -y);
			return await canvas.convertToBlob({ type: 'image/png' });
		} finally {
			bitmap.close();
		}
	}

	async #read(job: Job) {
		const { docId, signal } = job;
		const bytes = this.#host.image(docId);
		let doc = this.#host.document(docId);
		if (!doc || !bytes) return;
		const image = doc.imageSize ?? (await this.#measure(docId, bytes));
		if (!image) return;

		// Keep a drawn region inside the image.
		const plan = { ...job.plan };
		if (!plan.whole) {
			const x = Math.max(0, Math.min(plan.rect.x, image.width - 1));
			const y = Math.max(0, Math.min(plan.rect.y, image.height - 1));
			plan.rect = {
				x,
				y,
				w: Math.max(1, Math.min(plan.rect.w, image.width - x)),
				h: Math.max(1, Math.min(plan.rect.h, image.height - y)),
			};
		}

		doc = this.#host.document(docId);
		if (!doc) return;
		const replaces = job.ticket ? groupsReplacedBy(doc, plan.rect) : plan.replaces;
		const read = beginRead(doc, plan.rect, plan.whole, replaces, plan.maxSide);
		const readId = read.id;
		this.current = { docId, readId };
		this.#host.changed();

		const size = { width: plan.rect.w, height: plan.rect.h };
		const show = (raw: string) => {
			const target = this.#host.document(docId);
			if (!target) return;
			applyBlocks(target, readId, splitBlocks(raw, { open: true }), size);
			this.#host.changed();
		};
		const finish = (outcome: Pick<PageRead, 'status' | 'error' | 'fitSide' | 'scaledTo'>) => {
			const target = this.#host.document(docId);
			if (!target) return;
			finishRead(target, readId, outcome);
			this.#host.changed();
		};

		let scaledTo: number | undefined;
		try {
			const blob = await this.#imageFor(bytes, plan);
			// On a GPU the speed measurement found slow, a full-size page is read scaled down (speed.ts).
			// On the CPU it is scaled to what WebAssembly's memory holds (reader-size.ts), whatever was asked.
			const loaded = this.client.loaded;
			const visionOnCpu =
				loaded?.sessions.find((s) => s.graph === 'vision_encoder')?.backend === 'wasm';
			const fits = visionOnCpu ? sideWithin(plan.rect.w, plan.rect.h, CPU_MAX_PATCHES) : 0;
			const wanted = plan.maxSide ?? (visionOnCpu ? 0 : autoSideFor(loaded?.speed?.estimate));
			const maxSide = fits && (!wanted || wanted > fits) ? fits : wanted;
			const result: ReadResult = await this.client.read(
				blob,
				{ rule: 'published', maxSide },
				{
					onPage: (page) => {
						if (page.readWidth !== page.width || page.readHeight !== page.height)
							scaledTo = Math.max(page.readWidth, page.readHeight);
					},
					onTokens: (tokens) => show(tokens.raw),
				},
				signal,
			);
			show(result.raw);
			finish({
				status:
					result.finish === 'stop' ? 'done' : result.finish === 'length' ? 'incomplete' : 'stopped',
				scaledTo,
			});
		} catch (e) {
			const error = e as Error & { fitSide?: number };
			if (error.name === 'AbortError') finish({ status: 'stopped', scaledTo });
			else
				finish({
					status: 'error',
					error: error.message,
					fitSide: error.name === PAGE_TOO_LARGE ? error.fitSide : undefined,
				});
		}
	}
}
