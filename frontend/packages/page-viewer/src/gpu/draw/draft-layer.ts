/**
 * The drafts of the labeling canvas's tools and editors on the image stage (`draft.ts`, `docs/design/renderer.md`
 * §2.9): a layer of the stage (`#lib/media/image/picture.ts` `StageLayer`), added after the labels' layers so a preview
 * is drawn over every shape, recording into the stage's one pass.
 *
 * Each draft is drawn in the order it was made, by its own small buffer: a frame uploads only the words of a draft that
 * differ from what its buffer holds (a dragged handle's few records, never the labels' batches), and its fill's
 * indices when they changed. An empty draft is not drawn. A draft that outgrows its buffer gets one twice as large.
 *
 * Lost and restored with the device: the buffers are made again from the drafts at the first frame on the new one.
 */
import { writeBytes } from '#lib/gpu/core/buffers.ts';
import { compileAhead, pipelinesCompiled } from '#lib/gpu/core/pipelines.ts';
import type { RenderPass } from '#lib/gpu/core/surface.ts';
import { d, type RenderPipeline } from '#lib/gpu/core/shaders.ts';
import type { StageGpu, StageLayer } from '#lib/gpu/core/stage.ts';
import { DRAFT_WORDS, Draft } from './draft.ts';
import { draftLayout, draftRecords, program, type DraftPipelines } from './draft.pipeline.ts';

function recordBuffer(gpu: StageGpu, records: number) {
	return gpu.root.createBuffer(draftRecords(records)).$usage('storage').$name('draft records');
}

function indexBuffer(gpu: StageGpu, indices: number) {
	return gpu.root.createBuffer(d.arrayOf(d.u32, indices)).$usage('index').$name('draft fills');
}

type RecordBuffer = ReturnType<typeof recordBuffer>;
type IndexBuffer = ReturnType<typeof indexBuffer>;
type IndexedPipeline = ReturnType<RenderPipeline['withIndexBuffer']>;

/** What one draft holds on a device. */
interface Held {
	buffer: RecordBuffer | null;
	capacity: number;
	/** The words the buffer holds, and the version of the draft they are. */
	words: Uint32Array;
	version: number;
	bound: RenderPipeline | null;
	fill: IndexBuffer | null;
	fillCapacity: number;
	fills: Uint32Array | null;
	fillBound: IndexedPipeline | null;
}

const nothingHeld = (): Held => ({
	buffer: null,
	capacity: 0,
	words: new Uint32Array(0),
	version: -1,
	bound: null,
	fill: null,
	fillCapacity: 0,
	fills: null,
	fillBound: null,
});

/** Room for `n` records or indices: a power of two, at least 16. */
const roomFor = (n: number): number => Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, n))));

export class DraftLayer implements StageLayer {
	readonly name = 'draft';
	readonly #drafts: Draft[] = [];
	#on: { gpu: StageGpu; pipelines: DraftPipelines | null; held: Map<Draft, Held> } | null = null;

	constructor() {
		compileAhead(program);
	}

	/** A new draft, drawn over every draft made before it. */
	draft(): Draft {
		const draft = new Draft();
		this.#drafts.push(draft);
		return draft;
	}

	ready(gpu: StageGpu): void {
		const on = { gpu, pipelines: null as DraftPipelines | null, held: new Map<Draft, Held>() };
		this.#on = on;
		void pipelinesCompiled(gpu, program).then(
			(pipelines) => {
				if (this.#on === on) on.pipelines = pipelines;
			},
			(error: unknown) => reportError(error),
		);
	}

	lost(): void {
		this.#on = null;
	}

	record(pass: RenderPass): void {
		const on = this.#on;
		if (!on?.pipelines) return;
		for (const draft of this.#drafts) {
			if (draft.count === 0) continue;
			let held = on.held.get(draft);
			if (!held) {
				held = nothingHeld();
				on.held.set(draft, held);
			}
			this.#hold(on.gpu, on.pipelines, held, draft);
			if (draft.fills.length > 0 && held.fillBound) {
				held.fillBound.with(pass).drawIndexed(draft.fills.length);
			}
			held.bound?.with(pass).draw(6 * draft.count);
		}
	}

	/** Bring `held` to `draft`: the words that differ from what its buffer holds, all of them into a larger buffer when it
	 *  has no room, and the fill's indices when they are others. */
	#hold(gpu: StageGpu, pipelines: DraftPipelines, held: Held, draft: Draft): void {
		if (held.version === draft.version && held.buffer) return;
		held.version = draft.version;
		const words = draft.words.subarray(0, draft.count * DRAFT_WORDS);
		let rebind = false;
		if (!held.buffer || draft.count > held.capacity) {
			held.buffer?.destroy();
			held.capacity = roomFor(draft.count);
			held.buffer = recordBuffer(gpu, held.capacity);
			held.words = new Uint32Array(held.capacity * DRAFT_WORDS);
			writeBytes(gpu.root, held.buffer, words);
			held.words.set(words);
			rebind = true;
		} else {
			const was = held.words;
			let first = 0;
			let last = words.length;
			while (first < last && was[first] === words[first]) first += 1;
			while (last > first && was[last - 1] === words[last - 1]) last -= 1;
			if (last > first) {
				writeBytes(gpu.root, held.buffer, words.subarray(first, last), first * 4);
				was.set(words.subarray(first, last), first);
			}
		}
		const fills = draft.fills;
		if (fills !== held.fills) {
			held.fills = fills;
			if (fills.length > 0) {
				if (!held.fill || fills.length > held.fillCapacity) {
					held.fill?.destroy();
					held.fillCapacity = roomFor(fills.length);
					held.fill = indexBuffer(gpu, held.fillCapacity);
					rebind = true;
				}
				writeBytes(gpu.root, held.fill, fills);
			}
		}
		if (rebind || !held.bound) {
			const group = gpu.root.createBindGroup(draftLayout, {
				view: gpu.view,
				pv: gpu.picture,
				records: held.buffer,
			});
			held.bound = pipelines.shapes.with(group);
			held.fillBound = held.fill ? pipelines.fills.with(group).withIndexBuffer(held.fill) : null;
		}
	}

	/** Let go of every buffer; the device stays the app's. */
	close(): void {
		const on = this.#on;
		this.#on = null;
		if (!on) return;
		for (const held of on.held.values()) {
			held.buffer?.destroy();
			held.fill?.destroy();
		}
	}
}
