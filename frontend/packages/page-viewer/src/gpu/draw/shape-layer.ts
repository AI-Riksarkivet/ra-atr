/**
 * A label table's shapes on the image stage (`docs/design/renderer.md` §2.4, §2.6): a layer of the stage
 * (`#lib/media/image/picture.ts` `StageLayer`) that records its draws into the stage's one pass, after the picture, on
 * the app's one device.
 *
 * What it draws is handed over each frame by its holder (`produce`, called as the frame records its pass): the base batch, the
 * delta batch, each with its polygons' fills, a video's track stretches and the playhead they are drawn at, the links,
 * the style table and the masks (`#lib/gpu/labels/scene.ts`, `style.ts`, `link-path.ts`, `masks.ts`). The GPU holds each
 * one, and a frame uploads only what is not what it holds: a batch or its fills that are another object than the one
 * uploaded last (the delta, the tracks and the links, the words that differ from what their buffers hold), the playhead
 * when it moved (one uniform of 8 bytes), the rows of the style table whose 8 bytes changed, the mask records written
 * since, and the masks' texels painted since, each rectangle one `writeTexture` into the mask atlas. A pan, a zoom and a
 * frame that changed nothing upload none of them, and a playing video's frame the playhead alone. The masks are drawn
 * first, in one draw; then each batch as its fills, then its records; the tracks after the delta; the links last.
 *
 * Lost and restored with the device: everything it holds on the GPU is made again from what its holder keeps on the
 * CPU, at the first frame after the new device is ready; the masks' texels are not kept on the CPU, so the holder is told
 * (`masksLost`) and paints them again.
 */
import { writeBytes } from '#lib/gpu/core/buffers.ts';
import { DEFAULT_ALPHA } from './default-alpha.ts';
import { PROPOSAL } from './proposal-look.ts';
import { compileAhead, pipelinesCompiled } from '#lib/gpu/core/pipelines.ts';
import type { RenderPass } from '#lib/gpu/core/surface.ts';
import { d, type RenderPipeline, type Uniform } from '#lib/gpu/core/shaders.ts';
import type { FrameMeter } from '#lib/gpu/frame.ts';
import { MASK_WORDS, type MaskFrame } from '#lib/gpu/labels/masks.ts';
import { PAGE_TEXELS } from '#lib/gpu/labels/mask-pages.ts';
import { PRIM_WORDS, type Packed } from '#lib/gpu/labels/scene.ts';
import { words } from '#lib/gpu/core/words.ts';
import { changedRuns, STYLE_WORDS } from '#lib/gpu/labels/style.ts';
import type { StageGpu, StageLayer } from '#lib/gpu/core/stage.ts';
import {
	maskAtlas,
	maskRecords,
	masksLayout,
	program,
	shapeRecords,
	shapesLayout,
	ShapeStyle,
	styleRows,
	type ShapePipelines,
} from './shapes.pipeline.ts';

/** What one frame draws. Each part is uploaded when it is not what the GPU holds. */
export interface ShapeFrame {
	base: Packed;
	delta: Packed;
	/** The base's and the delta's polygon fills, as indices of their records. */
	baseFill: Uint32Array;
	deltaFill: Uint32Array;
	links: Packed;
	/** The video tracks' stretches, drawn at the playhead (`scene.ts` `packSegments`). */
	tracks: Packed;
	/** The playhead, a whole unit of the item's time base, which the tracks are drawn at. */
	playhead: number;
	/** The style table, `STYLE_WORDS` words a row, for its first `rows` rows. */
	style: Uint32Array;
	rows: number;
	/** The rows of `style` written since the frame before took it, or null for any of them: only those are compared
	 *  with what the GPU holds. */
	restyled: Iterable<number> | null;
	masks: MaskFrame;
}

/** How the layer draws its shapes (`ShapeStyle`): an alpha of 0 is a part switched off. */
export interface ShapeLook {
	/** An outline's width in CSS pixels, at every zoom. */
	strokePx: number;
	/** An outline's alpha: a box's, a polygon's, a line's and a keypoint's circle's. A proposal's, opaque at the default,
	 *  follows it. */
	strokeAlpha: number;
	/** A fill's alpha: a box's, a keypoint's and a polygon's. */
	fillAlpha: number;
	/** A brush mask's alpha where it covers. */
	maskAlpha: number;
}

/** A keypoint's radius in CSS pixels: drawn at it, and picked within it. */
export const POINT_MARKER_PX = 4;
/** A link's colour (amber, which reads against the page and the shapes and is no status's colour, so a link is never
 *  taken for a state), its alpha, its line's width, and its arrowhead's length and half width, in CSS pixels. */
const LINK_RGB = [0xf5 / 255, 0x9e / 255, 0x0b / 255] as const;
const LINK_ALPHA = 0.9;
const LINK_PX = 2;
const HEAD_LENGTH_PX = 14;
const HEAD_HALF_PX = 6;
/** A selected or hovered row's colour (blue 500), and a selected outline's width as a share of its own. */
const HIGHLIGHT_RGB = [0x3b / 255, 0x82 / 255, 0xf6 / 255] as const;
const SELECT_WIDTH = 1.5;
/** A dimmed row's alpha as a share of its own: the place a dragged shape left, faint beside the shape under the
 *  pointer. */
const DIM_ALPHA = 0.35;

type RecordBuffer = ReturnType<typeof recordBuffer>;
type StyleBuffer = ReturnType<typeof styleBuffer>;
type MaskBuffer = ReturnType<typeof maskBuffer>;
type MaskAtlas = ReturnType<typeof maskAtlas>;

function playheadUniform(gpu: StageGpu) {
	return gpu.root.createUniform(d.vec2u);
}

function maskBuffer(gpu: StageGpu, records: number) {
	return gpu.root.createBuffer(maskRecords(records)).$usage('storage');
}

function recordBuffer(gpu: StageGpu, records: number, name: string) {
	return gpu.root.createBuffer(shapeRecords(records)).$usage('storage').$name(name);
}

function styleBuffer(gpu: StageGpu, rows: number) {
	return gpu.root.createBuffer(styleRows(rows)).$usage('storage');
}

function indexBuffer(gpu: StageGpu, indices: number) {
	return gpu.root.createBuffer(d.arrayOf(d.u32, indices)).$usage('index');
}

type IndexBuffer = ReturnType<typeof indexBuffer>;
/** A pipeline bound to an index buffer, which draws indexed. */
type IndexedPipeline = ReturnType<RenderPipeline['withIndexBuffer']>;

/** A batch's buffer (named for what it holds) and what it holds, and its fills' indices and what they hold. */
interface Batch {
	name: string;
	buffer: RecordBuffer | null;
	capacity: number;
	from: Packed | null;
	bound: RenderPipeline | null;
	fill: IndexBuffer | null;
	fillCapacity: number;
	fillFrom: Uint32Array | null;
	fillBound: IndexedPipeline | null;
}

const emptyBatch = (name: string): Batch => ({
	name,
	buffer: null,
	capacity: 0,
	from: null,
	bound: null,
	fill: null,
	fillCapacity: 0,
	fillFrom: null,
	fillBound: null,
});

/** What the layer holds on a device: dropped with it, made again on the next. */
interface OnDevice {
	gpu: StageGpu;
	pipelines: ShapePipelines | null;
	look: Uniform<typeof ShapeStyle>;
	playhead: ReturnType<typeof playheadUniform>;
	/** The unit the playhead uniform holds. */
	playheadHeld: number;
	styles: StyleBuffer | null;
	/** Rows `styles` has room for. */
	styleCapacity: number;
	/** The style words the buffer holds, as large as the buffer; its first `heldRows` rows are uploaded. */
	styleHeld: Uint32Array;
	heldRows: number;
	base: Batch;
	delta: Batch;
	tracks: Batch;
	links: Batch;
	/** The mask atlas and the layers it has, the mask records' buffer and the records it has room for. */
	atlas: MaskAtlas | null;
	atlasLayers: number;
	masks: MaskBuffer | null;
	maskCapacity: number;
	maskSampler: ReturnType<StageGpu['root']['createSampler']>;
	masksBound: RenderPipeline | null;
}

const EMPTY_DELTA: Packed = {
	words: new Uint32Array(0),
	floats: new Float32Array(0),
	count: 0,
	rows: new Uint32Array(0),
};

/** Room for `n` records or rows: a power of two, at least 64, so a buffer grows seldom. */
const roomFor = (n: number): number => Math.max(64, 2 ** Math.ceil(Math.log2(Math.max(1, n))));

export class ShapeLayer implements StageLayer {
	readonly name: string;
	readonly #produce: () => ShapeFrame;
	readonly #requestDraw: () => void;
	readonly #meter: () => FrameMeter | null;
	readonly #masksLost: () => void;
	#look: ShapeLook;
	#on: OnDevice | null = null;

	constructor({
		name,
		look,
		produce,
		requestDraw,
		meter,
		masksLost,
	}: {
		name: string;
		look: ShapeLook;
		/** What the frame draws, packed for it now: called as the frame records its pass. */
		produce: () => ShapeFrame;
		/** Ask the stage for a frame. */
		requestDraw: () => void;
		/** The stage's performance meter while the readout is on. */
		meter: () => FrameMeter | null;
		/** The device is gone, and the mask atlas with it. */
		masksLost: () => void;
	}) {
		this.name = name;
		this.#produce = produce;
		this.#requestDraw = requestDraw;
		this.#meter = meter;
		this.#masksLost = masksLost;
		this.#look = look;
		// Compiled off the frame while the table is read, so the first frame of shapes does not wait on the driver.
		compileAhead(program);
	}

	ready(gpu: StageGpu): void {
		const on: OnDevice = {
			gpu,
			pipelines: null,
			look: gpu.root.createUniform(ShapeStyle),
			playhead: playheadUniform(gpu),
			playheadHeld: 0,
			styles: null,
			styleCapacity: 0,
			styleHeld: new Uint32Array(0),
			heldRows: 0,
			base: emptyBatch('base records'),
			delta: emptyBatch('delta records'),
			tracks: emptyBatch('track stretches'),
			links: emptyBatch('link records'),
			atlas: null,
			atlasLayers: 0,
			masks: null,
			maskCapacity: 0,
			maskSampler: gpu.root.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
			masksBound: null,
		};
		this.#on = on;
		this.#writeLook(on);
		// The delta's buffers are made, and bound, before the first edit: that edit only writes its records.
		this.#holdBatch(on, on.delta, EMPTY_DELTA, true);
		this.#holdFill(on, on.delta, new Uint32Array(0));
		void pipelinesCompiled(gpu, program).then(
			(pipelines) => {
				if (this.#on !== on) return;
				on.pipelines = pipelines;
				this.#bind(on);
				this.#requestDraw();
			},
			(error: unknown) => reportError(error),
		);
	}

	lost(): void {
		this.#on = null;
		this.#masksLost();
	}

	/** Set how the shapes are drawn: one uniform written, drawn at the next frame. */
	setLook(look: ShapeLook): void {
		this.#look = look;
		if (this.#on) this.#writeLook(this.#on);
	}

	#writeLook(on: OnDevice): void {
		const { strokePx, strokeAlpha, fillAlpha, maskAlpha } = this.#look;
		on.look.write({
			linkColour: d.vec4f(...LINK_RGB, LINK_ALPHA),
			highlight: d.vec4f(...HIGHLIGHT_RGB, 1),
			halo: d.vec4f(...PROPOSAL.halo),
			strokePx,
			strokeAlpha,
			leastStrokeAlpha: DEFAULT_ALPHA.outline,
			fillAlpha,
			linkPx: LINK_PX,
			headLength: HEAD_LENGTH_PX,
			headHalf: HEAD_HALF_PX,
			pointPx: POINT_MARKER_PX,
			proposalWidth: PROPOSAL.width,
			proposalMinPx: PROPOSAL.minDevicePx,
			proposalLight: PROPOSAL.light,
			haloPx: PROPOSAL.haloPx,
			haloMinPx: PROPOSAL.haloMinDevicePx,
			// Opaque at the outlines' default, by which it holds its contrast, and as much fainter than that as they are.
			proposalAlpha: Math.min(1, strokeAlpha / DEFAULT_ALPHA.outline),
			maskAlpha,
			leastMaskAlpha: DEFAULT_ALPHA.masks,
			selectWidth: SELECT_WIDTH,
			dimAlpha: DIM_ALPHA,
		});
	}

	/** The frame's shapes, uploaded where they are not what the GPU holds: written to the queue before the pass that
	 *  reads them is submitted, so the pass reads them. */
	#upload(on: OnDevice): ShapeFrame {
		const frame = this.#produce();
		let rebind = this.#holdStyle(on, frame);
		rebind = this.#holdBatch(on, on.base, frame.base, false) || rebind;
		rebind = this.#holdBatch(on, on.delta, frame.delta, true) || rebind;
		rebind = this.#holdBatch(on, on.tracks, frame.tracks, true) || rebind;
		rebind = this.#holdBatch(on, on.links, frame.links, true) || rebind;
		// A playing frame moves the playhead: one uniform written, the tracks' records left as they are.
		if (frame.playhead !== on.playheadHeld) {
			on.playhead.write(d.vec2u(...words(frame.playhead)));
			on.playheadHeld = frame.playhead;
		}
		rebind = this.#holdFill(on, on.base, frame.baseFill) || rebind;
		rebind = this.#holdFill(on, on.delta, frame.deltaFill) || rebind;
		rebind = this.#holdMasks(on, frame.masks) || rebind;
		if (rebind) this.#bind(on);
		return frame;
	}

	/** Bring the atlas to hold the masks' layers (a larger one made and the layers it held copied into it on the GPU),
	 *  write the texels painted since, and the records written since, all of them into a buffer made larger. */
	#holdMasks(on: OnDevice, masks: MaskFrame): boolean {
		const { root } = on.gpu;
		let made = false;
		if (masks.layers > on.atlasLayers) {
			const atlas = maskAtlas(root, masks.layers);
			if (on.atlas !== null)
				atlas.copyFrom(on.atlas, { size: [PAGE_TEXELS, PAGE_TEXELS, on.atlasLayers] });
			on.atlas?.destroy();
			on.atlas = atlas;
			on.atlasLayers = masks.layers;
			made = true;
		}
		for (const { page, x, y, width, height, pixels } of masks.uploads)
			on.atlas!.write(pixels, { origin: [x, y, page], size: [width, height, 1] });
		const { records, count } = masks;
		if (!on.masks || count > on.maskCapacity) {
			on.masks?.destroy();
			on.maskCapacity = roomFor(count);
			on.masks = maskBuffer(on.gpu, on.maskCapacity);
			if (count > 0) writeBytes(root, on.masks, records.subarray(0, count * MASK_WORDS));
			return true;
		}
		if (masks.to > masks.from)
			writeBytes(root, on.masks, records.subarray(masks.from, masks.to), masks.from * 4);
		return made;
	}

	/** Bring `batch`'s fills to hold `indices`, all of them, in a buffer with room for them. */
	#holdFill(on: OnDevice, batch: Batch, indices: Uint32Array): boolean {
		if (batch.fillFrom === indices && batch.fill) return false;
		batch.fillFrom = indices;
		let made = false;
		if (!batch.fill || indices.length > batch.fillCapacity) {
			batch.fill?.destroy();
			batch.fillCapacity = roomFor(indices.length);
			batch.fill = indexBuffer(on.gpu, batch.fillCapacity);
			made = true;
		}
		if (indices.length > 0) writeBytes(on.gpu.root, batch.fill, indices);
		return made;
	}

	/** Bring the style buffer to hold `frame`'s table: its changed rows, or all of it in a buffer made larger. */
	#holdStyle(on: OnDevice, frame: ShapeFrame): boolean {
		const { root } = on.gpu;
		const rows = frame.rows;
		let made = false;
		let held: Uint32Array | null = on.styleHeld.subarray(0, on.heldRows * STYLE_WORDS);
		if (!on.styles || rows > on.styleCapacity) {
			on.styles?.destroy();
			on.styleCapacity = roomFor(rows + (rows >> 2));
			on.styles = styleBuffer(on.gpu, on.styleCapacity);
			on.styleHeld = new Uint32Array(on.styleCapacity * STYLE_WORDS);
			held = null;
			made = true;
		}
		const next = frame.style.subarray(0, rows * STYLE_WORDS);
		const runs = changedRuns(held, next, rows, frame.restyled);
		const styles = on.styles;
		for (let r = 0; r < runs.length; r += 2) {
			const from = runs[r]! * STYLE_WORDS;
			const to = runs[r + 1]! * STYLE_WORDS;
			writeBytes(root, styles, next.subarray(from, to), from * 4);
			// What the buffer holds now: a copy, since the holder writes its table in place.
			on.styleHeld.set(next.subarray(from, to), from);
		}
		on.heldRows = rows;
		return made;
	}

	/** Bring `batch` to hold `packed`: a buffer with room for it, and the words that differ from what it holds (all of
	 *  them for the base, which is packed again whole). */
	#holdBatch(on: OnDevice, batch: Batch, packed: Packed, diff: boolean): boolean {
		if (batch.from === packed && batch.buffer) return false;
		const before = batch.buffer ? batch.from : null;
		batch.from = packed;
		let made = false;
		const records = packed.words.length / PRIM_WORDS;
		if (!batch.buffer || records > batch.capacity) {
			batch.buffer?.destroy();
			batch.capacity = roomFor(records);
			batch.buffer = recordBuffer(on.gpu, batch.capacity, batch.name);
			made = true;
		}
		const words = packed.words;
		if (words.length === 0) return made;
		let first = 0;
		let last = words.length;
		if (diff && !made && before) {
			const held = before.words;
			const common = Math.min(held.length, words.length);
			while (first < common && held[first] === words[first]) first += 1;
			if (held.length >= words.length)
				while (last > first && held[last - 1] === words[last - 1]) last -= 1;
		}
		if (last > first) writeBytes(on.gpu.root, batch.buffer, words.subarray(first, last), first * 4);
		return made;
	}

	#bind(on: OnDevice): void {
		const pipelines = on.pipelines;
		if (!pipelines || !on.styles) return;
		for (const batch of [on.base, on.delta, on.tracks, on.links]) {
			const group = batch.buffer
				? on.gpu.root.createBindGroup(shapesLayout, {
						view: on.gpu.view,
						pv: on.gpu.picture,
						sh: on.look,
						playhead: on.playhead,
						styles: on.styles,
						records: batch.buffer,
					})
				: null;
			batch.bound = group ? pipelines.shapes.with(group) : null;
			batch.fillBound =
				group && batch.fill ? pipelines.fills.with(group).withIndexBuffer(batch.fill) : null;
		}
		on.masksBound =
			on.atlas && on.masks
				? pipelines.masks.with(
						on.gpu.root.createBindGroup(masksLayout, {
							view: on.gpu.view,
							pv: on.gpu.picture,
							sh: on.look,
							styles: on.styles,
							masks: on.masks,
							atlas: on.atlas.createView(d.texture2dArray(d.f32)),
							smp: on.maskSampler,
						}),
					)
				: null;
	}

	record(pass: RenderPass): void {
		const on = this.#on;
		if (!on || !on.pipelines) return;
		const frame = this.#upload(on);
		let calls = 0;
		if (frame.masks.count > 0 && on.masksBound) {
			on.masksBound.with(pass).draw(6 * frame.masks.count);
			calls += 1;
		}
		const fills = this.#look.fillAlpha > 0;
		for (const [batch, packed, indices] of [
			[on.base, frame.base, frame.baseFill],
			[on.delta, frame.delta, frame.deltaFill],
			[on.tracks, frame.tracks, null],
			[on.links, frame.links, null],
		] as const) {
			if (fills && indices && indices.length > 0 && batch.fillBound) {
				batch.fillBound.with(pass).drawIndexed(indices.length);
				calls += 1;
			}
			if (packed.count > 0 && batch.bound) {
				batch.bound.with(pass).draw(6 * packed.count);
				calls += 1;
			}
		}
		const meter = this.#meter();
		if (meter) {
			meter.count(`${this.name}: base records`, frame.base.count);
			meter.count(`${this.name}: delta records`, frame.delta.count);
			meter.count(
				`${this.name}: fill triangles`,
				(frame.baseFill.length + frame.deltaFill.length) / 3,
			);
			meter.count(`${this.name}: links`, frame.links.count);
			meter.count(`${this.name}: track stretches`, frame.tracks.count / 2);
			meter.count(`${this.name}: mask atlas MiB`, (on.atlasLayers * PAGE_TEXELS ** 2) / 2 ** 20);
			meter.count(`${this.name}: draw calls`, calls);
		}
	}

	/** Let go of everything on the device; the device stays the app's. */
	close(): void {
		const on = this.#on;
		this.#on = null;
		if (!on) return;
		for (const batch of [on.base, on.delta, on.tracks, on.links]) {
			batch.buffer?.destroy();
			batch.fill?.destroy();
		}
		on.styles?.destroy();
		on.atlas?.destroy();
		on.masks?.destroy();
		on.look.buffer.destroy();
		on.playhead.buffer.destroy();
	}
}
