/**
 * The page reader as the app uses it: load it, read pages and regions, each until its signal ends it. The model runs in
 * this browser (`client`) or on a server that a person has connected (`remote`); what it answers is handled alike.
 * It stands beside HTRWorkerState (the line pipeline); one of the two reads.
 *
 * The model code is in lib/reader/ (ported, see its PROVENANCE.md). This file is ra-atr's own.
 */
import { classKey, isPictureKind, type Looked } from '@ra-atr/document';
import {
	type Block,
	type BlockAnswer,
	type BlockReader,
	inside,
	type ReaderWord,
	splitBlocks,
} from '@ra-atr/reading';
import { SvelteMap } from 'svelte/reactivity';
import { windowStays } from './closing.ts';
import { note } from './log/note.ts';
import { failureOf } from './engine/failure';
import { Flow } from './flow';
import { cutOut } from './library/pictures';
import { ReaderClient } from './reader/reader.svelte';
import { gainOf, leftOut, sideForAgain, withPart } from './reader/again';
import { areAstray } from './reader/astray';
import { autoSideFor } from './reader/speed';
import { twice } from './reader/twice.svelte';
import { PAGE_TOO_LARGE, type ReadResult } from './reader/types';
import {
	applyBlocks,
	applyWords,
	isAsWritten,
	leaveOut,
	beginRead,
	clearFailedReads,
	finishRead,
	firstOf,
	lettersIn,
	lookedFrom,
	rereadPlan,
	type PlannedRead,
} from './reader-document';
import { PAGE_MODELS, type PageModel } from './reader-config';
import { CPU_MAX_PATCHES, sheetRound, shrinkOf, sideWithin, withSome } from './reader-size';
import { CUT_OFF, named } from './trouble';
import type { ImageDocument, PageRead, Rect, Size } from './types';

/** How many times a load is tried when the network cuts a download off. */
const LOAD_ATTEMPTS = 3;

/** What the end of an answer makes of its read. */
const ENDED = { stop: 'done', length: 'incomplete', stopped: 'stopped' } as const;

/** Regions, beside pictures, whose edges may cut through what stands in them. */
const NO_LINES: ReadonlySet<string> = new Set(['table', 'formula']);

const hasLines = (kind: string): boolean => !NO_LINES.has(kind) && !isPictureKind(kind);

/** A read that is being written. */
interface UnderWay {
	readId: string;
	/** Where the model has looked on the document so far, piece by piece; nothing when the reader does not say. */
	looked: readonly Looked[];
}

export interface ReaderHost {
	/** The document as the app holds it now (it may have been removed while a read waited). */
	document(docId: string): ImageDocument | undefined;
	/** The image file, with the document's `imageSize` set to its size; null when it cannot be had. */
	image(docId: string): Promise<Blob | null>;
	/** Called after every change to a document. */
	changed(docId: string): void;
}

export class PageReaderState {
	client = new ReaderClient();
	/** The reader on a connected server; null: the model in this browser. */
	remote: BlockReader | null = null;
	/** The model in this browser, or the one that was here last. */
	#model: PageModel = PAGE_MODELS['page-reader'];

	#host: ReaderHost;
	/** By document: a server may read several at once. */
	readonly #underWay = new SvelteMap<string, UnderWay>();

	constructor(host: ReaderHost) {
		this.#host = host;
	}

	get ready(): boolean {
		return this.client.loaded !== undefined;
	}

	/** What is being written on the document now. */
	underWay(docId: string): UnderWay | undefined {
		return this.#underWay.get(docId);
	}

	/**
	 * Load the model into this browser. On a graphics card where there is one; without, Swemotron-HTR's own ladder takes
	 * the pack for the CPU: one to two minutes a page and several GB of memory. Rejects when it cannot be had.
	 */
	async load(model: PageModel): Promise<void> {
		if (this.ready && this.#model === model) return;
		this.#model = model;
		// Ask the browser not to evict the packs. Some ask the person, and the load does not wait for an answer.
		void navigator.storage?.persist?.().catch(() => {});
		const here = (path: string) => new URL(path, location.origin).href;
		const { decodersBase, encodersBase, own, ...files } = model.files;
		for (let attempt = 1; ; attempt++) {
			try {
				await this.client.initialize({
					...files,
					decodersBase: decodersBase && here(decodersBase),
					encodersBase: encodersBase && here(encodersBase),
					own: own && { ...own, graphs: here(own.graphs) },
					rule: model.rule,
					store: model.store,
					ortBase: here(__ORT_BASE__),
					selfcheckBase: here('/selfcheck/'),
					pack: 'auto',
					backend: 'auto',
					cache: true,
				});
				return;
			} catch (e) {
				// A download cut off by the network (fetch reports those as a TypeError: a dropped connection, a
				// change of network) is tried again: the files that arrived whole are kept in the browser, so only
				// the others are fetched. Anything else is the model's or the device's. The worker's errors arrive
				// as plain Errors that carry the original's name.
				if ((e as Error).name !== 'TypeError') throw e;
				if (attempt === LOAD_ATTEMPTS) throw named(CUT_OFF, e);
			}
		}
	}

	/** Close the worker: frees the model's memory. */
	unload() {
		this.client.destroy();
	}

	/** Make a page ready that this browser's model reads next, while it reads another one. */
	async prepare(docId: string): Promise<void> {
		const image = await this.#host.image(docId);
		const doc = this.#host.document(docId);
		if (this.remote || !image || !doc?.imageSize) return;
		const [first] = rereadPlan(doc, doc.imageSize);
		if (first.whole) this.client.prepare(image, this.#sideFor(first));
	}

	/**
	 * Read a page: the whole image, or again what was read on it before (reader-document.ts rereadPlan).
	 * Resolves when its reads have ended.
	 */
	async readDocument(docId: string, signal: AbortSignal): Promise<void> {
		// The one that reads now: another may be connected before the picture is here.
		const reader = this.#reader;
		const image = await this.#host.image(docId);
		const doc = this.#host.document(docId);
		if (signal.aborted || !image || !doc?.imageSize) return;
		const plan = rereadPlan(doc, doc.imageSize);
		clearFailedReads(doc);
		this.#host.changed(docId);
		for (const planned of plan) if (!(await this.#read(docId, planned, reader, signal))) return;
	}

	/**
	 * Read a region the user drew, as a page of its own. What it replaces is gone already (engine/regions.ts). Resolves
	 * when the read has ended. `asTable`: it is one table.
	 */
	async readRegion(docId: string, rect: Rect, signal: AbortSignal, asTable = false): Promise<void> {
		const doc = this.#host.document(docId);
		if (doc) {
			clearFailedReads(doc);
			this.#host.changed(docId);
		}
		const region = {
			x: Math.round(rect.x),
			y: Math.round(rect.y),
			w: Math.round(rect.w),
			h: Math.round(rect.h),
		};
		const planned = { rect: region, whole: false, replaces: [], asTable };
		await this.#read(docId, planned, this.#reader, signal);
	}

	/** Do a read that failed because the page was too large once more, at the size that fits. */
	async readScaledDown(
		docId: string,
		{ rect, whole, fitSide, asTable }: Pick<PageRead, 'rect' | 'whole' | 'fitSide' | 'asTable'>,
		signal: AbortSignal,
	): Promise<void> {
		const doc = this.#host.document(docId);
		if (!doc || !fitSide) return;
		clearFailedReads(doc);
		this.#host.changed(docId);
		const replaces = whole ? doc.groups.map(({ id }) => id) : [];
		const planned = { rect, whole, replaces, maxSide: fitSide, asTable };
		await this.#read(docId, planned, this.#reader, signal);
	}

	/** Whether what is left of the document can be read after it. What was written of one that is stopped is kept. */
	async #read(
		docId: string,
		asked: PlannedRead,
		reader: BlockReader,
		signal: AbortSignal,
	): Promise<boolean> {
		const image = await this.#host.image(docId);
		const doc = this.#host.document(docId);
		if (!doc?.imageSize || !image || signal.aborted) return false;
		const plan = { ...asked, rect: asked.whole ? asked.rect : within(asked.rect, doc.imageSize) };

		const prompt = () => (plan.asTable ? undefined : reader.ownPrompt?.());
		const { id: readId } = beginRead(doc, plan.rect, plan.whole, plan.replaces, {
			requestedSide: plan.maxSide,
			asTable: plan.asTable,
			model: reader.model,
			prompt: prompt(),
		});
		this.#underWay.set(docId, { readId, looked: [] });
		this.#host.changed(docId);

		let written: readonly Block[] = [];
		/** What the model is shown of the page: what is to be read with some of the page round it, on a sheet. */
		let [part, shown] = [plan.rect, plan.rect];
		const leaveOutRound = (
			blocks: readonly Block[],
			words: readonly ReaderWord[] = [],
			side?: number,
		) => {
			const target = this.#host.document(docId);
			if (!target || part === plan.rect) return;
			const frame = { ...plan.rect, x: plan.rect.x - shown.x, y: plan.rect.y - shown.y };
			const sheet = { size: { width: shown.w, height: shown.h }, shrunk: shrinkOf(shown, side) };
			leaveOut(target, readId, blocks, inside({ blocks, words }, frame, sheet));
		};
		const flow = new Flow((letters) =>
			this.#change(docId, (doc) => applyBlocks(doc, readId, firstOf(written, letters), shown)),
		);
		const onWritten = (blocks: readonly Block[]) => {
			written = blocks;
			flow.come(lettersIn(blocks));
		};
		const finish = (
			outcome: Pick<PageRead, 'status' | 'failure' | 'fitSide' | 'scaledTo' | 'gained' | 'astray'>,
		) =>
			this.#change(docId, (target) => finishRead(target, readId, { ...outcome, prompt: prompt() }));
		try {
			const { asTable } = plan;
			// A region is read as a page of its own. Tables fill what they are read from: the answer is begun for the model
			// at its corner.
			const isOnSheet = !plan.whole && !asTable && !!(await reader.isOurs?.(signal));
			// What it reads of the page round it can only be left out again where its words have a place.
			if (isOnSheet && reader.isHere && this.client.loaded?.placesWords)
				part = withSome(part, doc.imageSize);
			if (isOnSheet) shown = sheetRound(part);
			const picture = plan.whole ? image : await cutOut(image, part, shown);
			const onLooked = (piece: Looked) => {
				const { looked } = this.#underWay.get(docId)!;
				const more = lookedFrom(piece, shown, plan.rect);
				this.#underWay.set(docId, { readId, looked: [...looked, more] });
			};
			const { scaledTo, fuller, ...first } = await reader
				.read(picture, {
					maxSide: reader.isHere ? this.#sideFor({ ...plan, rect: shown }) : plan.maxSide,
					isRegion: !plan.whole,
					asTable,
					signal,
					onWritten,
					onLooked,
					side: doc.part?.side,
				})
				.finally(() => windowStays(signal));
			onWritten(first.blocks);
			flow.end();
			// `finish` tells the host of the change.
			const target = this.#host.document(docId);
			// What a person has done with the text since the first answer is worth more than some words.
			const more = target && isAsWritten(target, readId, first.blocks) ? fuller : undefined;
			const { blocks, words } = more ?? first;
			if (target && more) applyBlocks(target, readId, blocks, shown, { isAnew: true });
			if (target && words) applyWords(target, readId, words, shown);
			leaveOutRound(blocks, words, scaledTo);
			finish({
				status: ENDED[first.finish],
				scaledTo,
				...(more && { gained: more.gained }),
				...((await this.#isAstray(docId, readId, image, plan, reader, signal)) && { astray: true }),
			});
			return true;
		} catch (e) {
			// What came until then is kept.
			flow.end();
			leaveOutRound(written);
			const error = e as Error & { fitSide?: number };
			if (error.name === 'AbortError') {
				finish({ status: 'stopped' });
				return false;
			}
			const failure = failureOf(error);
			const fitSide = error.name === PAGE_TOO_LARGE ? error.fitSide : undefined;
			finish({ status: 'error', failure, fitSide });
			// The rest of the page would fail the same way.
			return !failure.trouble;
		} finally {
			this.#underWay.delete(docId);
		}
	}

	/** The page readers place their regions well, and so do the line models: only other models are looked after. */
	async #isAstray(
		docId: string,
		readId: string,
		image: Blob,
		{ whole }: PlannedRead,
		reader: BlockReader,
		signal: AbortSignal,
	): Promise<boolean> {
		if (!whole || reader.isHere || (await reader.isOurs?.(signal))) return false;
		const groups = this.#host.document(docId)?.groups ?? [];
		const boxes = groups.flatMap(({ rect, readId: by, blockClass = 'Text' }) =>
			rect && by === readId ? [{ rect: { ...rect }, isText: hasLines(classKey(blockClass)) }] : [],
		);
		return areAstray(image, boxes);
	}

	#change(docId: string, change: (doc: ImageDocument) => void) {
		const doc = this.#host.document(docId);
		if (!doc) return;
		change(doc);
		this.#host.changed(docId);
	}

	/** What reads now: the server, or the model in this browser. */
	get #reader(): BlockReader {
		if (this.remote) return this.remote;
		const isOurs = () => Promise.resolve(true);
		return { model: this.#model.repo, isHere: true, isOurs, read: this.#readHere };
	}

	#readHere: BlockReader['read'] = async (
		image,
		{ maxSide, isRegion, asTable, signal, onWritten, onLooked, side },
	) => {
		const first = await this.client.read(
			image,
			{ rule: 'published', maxNewTokens: this.#model.maxNewTokens, maxSide, asTable },
			{
				onTokens: ({ raw }) => onWritten(splitBlocks(raw)),
				onLooked,
			},
			signal,
		);
		const { width, height, readWidth, readHeight } = first.page;
		const isSmaller = readWidth !== width || readHeight !== height;
		const scaledTo = isSmaller ? Math.max(readWidth, readHeight) : undefined;
		const { raw, finish, words } = first;
		const answer = { blocks: splitBlocks(raw, { finish }), finish, words, scaledTo };
		// Where it was read smaller, for want of room or speed, a second reading would take as long and see no more.
		if (!twice.wanted || isRegion || asTable || isSmaller) return answer;
		return { ...answer, fuller: await this.#fuller(image, first, { maxSide, side, signal }) };
	};

	/**
	 * The page's answer with what it passed over at first, where some is there now: read a second time, or by itself. The
	 * first one stands on the page meanwhile, and stays there if this is stopped or fails.
	 */
	async #fuller(
		image: Blob,
		first: ReadResult,
		{ maxSide, side, signal }: { maxSide?: number; side?: 'left' | 'right'; signal: AbortSignal },
	): Promise<BlockAnswer['fuller']> {
		// How often it leaves something out, and what helps, is known of this model.
		if (this.#model !== PAGE_MODELS['page-reader']) return;
		const read = async (picture: Blob, maxSide?: number) => {
			if (signal.aborted) return;
			const began = performance.now();
			const answer = await this.client
				.read(picture, { rule: 'published', maxSide }, {}, signal)
				.catch(() => undefined);
			return answer && { answer, blocks: blocksOf(answer), took: performance.now() - began };
		};
		const blocksOf = ({ raw, finish }: ReadResult) => splitBlocks(raw, { finish });
		let page = { blocks: blocksOf(first), words: first.words ?? [], gained: 0 };
		let left = await leftOut(image, first, page.blocks);
		const smaller = left && sideForAgain(first, left);
		const again = smaller ? await read(image, smaller) : undefined;
		if (again) {
			const { answer, blocks, took } = again;
			const gained = gainOf(first, answer);
			note('info', 'page.again', 'A page was read a second time: a part had been passed over', {
				facts: { gained },
				took,
			});
			if (gained > 0) {
				page = { blocks, words: answer.words ?? [], gained };
				left = await leftOut(image, answer, blocks);
			}
		}
		for (const { part, sheet } of left?.parts ?? []) {
			const beside = await read(sheet, maxSide);
			if (!beside) continue;
			const { answer, blocks, took } = beside;
			const more = withPart(page, part, answer, blocks, { size: first.page, side });
			note('info', 'page.part', 'A part of a page was read by itself: it had been passed over', {
				facts: { gained: more?.gained ?? 0 },
				took,
			});
			if (more)
				page = {
					blocks: [...more.blocks],
					words: [...more.words],
					gained: page.gained + more.gained,
				};
		}
		return page.gained > 0 && !signal.aborted ? page : undefined;
	}

	/**
	 * The longer side to scale a read to in this browser; 0: as it is. On a GPU the speed measurement found slow, a
	 * full-size page is read scaled down (speed.ts). On the CPU it is scaled to what WebAssembly's memory holds
	 * (reader-size.ts), whatever was asked.
	 */
	#sideFor({ rect, maxSide }: PlannedRead): number {
		const loaded = this.client.loaded;
		const visionOnCpu =
			loaded?.sessions.find((s) => s.graph === 'vision_encoder')?.backend === 'wasm';
		const fits = visionOnCpu ? sideWithin(rect.w, rect.h, CPU_MAX_PATCHES) : 0;
		const wanted = maxSide ?? (visionOnCpu ? 0 : autoSideFor(loaded?.speed?.estimate));
		return fits && (!wanted || wanted > fits) ? fits : wanted;
	}
}

/** The part of a drawn region that lies in the image, one pixel at the least. */
function within({ x, y, w, h }: Rect, { width, height }: Size): Rect {
	const [left, top] = [Math.max(0, Math.min(x, width - 1)), Math.max(0, Math.min(y, height - 1))];
	return {
		x: left,
		y: top,
		w: Math.max(1, Math.min(x + w, width) - left),
		h: Math.max(1, Math.min(y + h, height) - top),
	};
}
