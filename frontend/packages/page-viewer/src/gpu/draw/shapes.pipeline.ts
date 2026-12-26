/**
 * The labels' shape pipelines (`shape-layer.ts`, `docs/design/renderer.md` §2.4): boxes, keypoints, the segments of
 * outlines and lines, links, and polygon fills, drawn over the image stage's picture in its one pass, from records the
 * GPU holds (`#lib/gpu/labels/scene.ts`) and the row style table (`#lib/gpu/labels/style.ts`).
 *
 * `shapes` is drawn non-instanced: one triangle list of six vertices a record, the vertex shader reading
 * `records[vertex_index / 6]` from a storage buffer. The fragment computes the shape's edge from its distance to it in
 * device pixels, so an edge is smooth at any zoom, feathered over one device pixel (or hard, under deterministic
 * coverage), and the stroke is as wide on screen at every zoom. Outlines are translucent, and a pixel of a path's
 * outline is drawn once, by the segment nearest to it (`shapes-own.wgsl`), so a join is not darker than its
 * segments. Nothing is discarded: a fragment outside the shape is drawn with no coverage.
 *
 * `fills` draws a batch's polygon fills as triangles indexed into the same records (`scene.ts` `cutInsides`), the
 * vertex shader reading `records[index].p0`. A fill's edge is not antialiased: it lies under its outline.
 *
 * `masks` draws every brush mask in one draw, six vertices a mask record (`#lib/gpu/labels/masks.ts`), each its box
 * with its slot of the mask atlas (`r8unorm` pages, layers of one texture array, `#lib/gpu/labels/mask-pages.ts`)
 * stretched over it, filtered linearly and read no nearer the slot's edge than a texel's centre, tinted by its row's
 * colour at the masks' alpha.
 *
 * A video track's stretch (`#lib/gpu/labels/scene.ts` `packSegments`) is drawn as a box by the same pipeline, the
 * vertex shader placing it at the playhead uniform between the stretch's two boxes, so a playing frame writes that
 * uniform and no record. A track's keyframe rows are drawn by their stretches alone (`STYLE_TRACKED`).
 *
 * A selected or hovered row (`style.ts`) is drawn in the highlight colour by each of the three (`shapes-row.wgsl`), and a
 * selected outline opaque and wider: hovering and selecting write the row's 8 bytes of style and nothing else. A dimmed
 * row (the place a dragged shape left) is drawn by each at a share of its alpha.
 *
 * How strongly each part is drawn (the outlines, the fills, the masks) is the look's uniform, 0 for a part switched off,
 * and a layer's own opacity the alpha byte of its rows' colour, which each of the three takes its share by. Neither
 * makes what a person works on invisible: a selected outline stays opaque, and a hovered outline and a selected or
 * hovered mask are drawn at `leastStrokeAlpha` and `leastMaskAlpha` at the least, whatever their layer's opacity.
 */
import type { Program } from '#lib/gpu/core/pipelines.ts';
import {
	bindGroupLayout,
	bound,
	d,
	fragmentFn,
	premultipliedTarget,
	vertexFn,
	wgsl,
	wgslFn,
	type RenderPipeline,
	type Root,
} from '#lib/gpu/core/shaders.ts';
import { View } from '#lib/gpu/core/view.ts';
import { PAGE_TEXELS } from '#lib/gpu/labels/mask-pages.ts';
import { PictureView } from '#lib/gpu/core/stage.ts';

/** One record (`scene.ts` `PRIM_WORDS`): 32 bytes. `extra` is a box's turn (an f32's bits) and a segment's count of
 *  segments in its path; `first` is a segment's path's first record. */
export const ShapeRecord = d.struct({
	p0: d.vec2f,
	p1: d.vec2f,
	extra: d.u32,
	row: d.u32,
	packed: d.u32,
	first: d.u32,
});

/** The records of one batch, as many as its buffer holds. */
export const shapeRecords = (count: number) => d.arrayOf(ShapeRecord, count);
/** The style table: a row's colour word and its flags word (`style.ts`). */
export const styleRows = (count: number) => d.arrayOf(d.vec2u, count);

/** How a layer draws its shapes: one uniform, written when the layer's style is set. */
export const ShapeStyle = d.struct({
	/** A link's colour, its alpha straight. */
	linkColour: d.vec4f,
	/** A selected or hovered row's colour, in place of its own (its alpha unused). */
	highlight: d.vec4f,
	/** A proposal's halo's colour, its alpha straight. */
	halo: d.vec4f,
	/** An outline's width, in CSS pixels at every zoom. */
	strokePx: d.f32,
	/** An outline's alpha, and the least a hovered row's is drawn at. */
	strokeAlpha: d.f32,
	leastStrokeAlpha: d.f32,
	/** A fill's alpha: a box's, a keypoint's and a polygon's. */
	fillAlpha: d.f32,
	/** A link's line's width, and its arrowhead's length and half width, in CSS pixels. */
	linkPx: d.f32,
	headLength: d.f32,
	headHalf: d.f32,
	/** A keypoint's radius, in CSS pixels. */
	pointPx: d.f32,
	/** A proposal's outline: its width as a share of an accepted one's and the least it is drawn (device pixels), how
	 *  far its colour is lightened, and the width of the halo either side of it, in CSS pixels, and its least in device
	 *  pixels. */
	proposalWidth: d.f32,
	proposalMinPx: d.f32,
	proposalLight: d.f32,
	haloPx: d.f32,
	haloMinPx: d.f32,
	/** A proposal's outline's alpha, and its halo's share of its own. */
	proposalAlpha: d.f32,
	/** A brush mask's alpha where it covers, and the least a selected or hovered row's is drawn at. */
	maskAlpha: d.f32,
	leastMaskAlpha: d.f32,
	/** A selected outline's width, as a share of its own. */
	selectWidth: d.f32,
	/** A dimmed row's alpha, as a share of its own: its outline's, its fill's and its mask's. */
	dimAlpha: d.f32,
});

/** What the shape pipeline reads: the surface's view, where the picture is, the layer's style, the playhead (a whole
 *  unit of the item's time base as its low and high words, which a video track's stretches are drawn at), its style
 *  table and one batch's records. */
export const shapesLayout = bindGroupLayout({
	view: { uniform: View },
	pv: { uniform: PictureView },
	sh: { uniform: ShapeStyle },
	playhead: { uniform: d.vec2u },
	styles: { storage: styleRows, access: 'readonly' },
	records: { storage: shapeRecords, access: 'readonly' },
});

/** One mask record (`#lib/gpu/labels/masks.ts` `MASK_WORDS`): 32 bytes. `at` and `size` are its slot's origin and size
 *  in texels, x in the low 16 bits and y in the high. */
export const MaskRecord = d.struct({
	box: d.vec4f,
	row: d.u32,
	page: d.u32,
	at: d.u32,
	size: d.u32,
});

/** The mask records, as many as their buffer holds. */
export const maskRecords = (count: number) => d.arrayOf(MaskRecord, count);

/** The mask atlas: `r8unorm` pages, the layers of one texture array, sampled. */
export function maskAtlas(root: Root, layers: number) {
	return root
		.createTexture({ size: [PAGE_TEXELS, PAGE_TEXELS, layers], format: 'r8unorm' })
		.$usage('sampled');
}

/** What the mask pipeline reads: the surface's view, where the picture is, the layer's style, its style table, the mask
 *  records, the atlas and its sampler. */
export const masksLayout = bindGroupLayout({
	view: { uniform: View },
	pv: { uniform: PictureView },
	sh: { uniform: ShapeStyle },
	styles: { storage: styleRows, access: 'readonly' },
	masks: { storage: maskRecords, access: 'readonly' },
	atlas: { texture: d.texture2dArray(d.f32) },
	smp: { sampler: 'filtering' },
});

/** The three pipelines: every record's quad, the polygons' fills, and the masks. */
export interface ShapePipelines {
	shapes: RenderPipeline;
	fills: RenderPipeline;
	masks: RenderPipeline;
}

export const program: Program<ShapePipelines> = {
	name: 'label shapes',
	build: ({ root, format }, compile) => {
		const toDevice = wgslFn(
			[d.vec2f],
			d.vec2f,
		)(wgsl('gpu/draw/shapes-device')).$uses(bound(shapesLayout));
		const coverage = wgslFn(
			[d.f32],
			d.f32,
		)(wgsl('gpu/draw/shapes-coverage')).$uses(bound(shapesLayout));
		const segmentAt = wgslFn(
			[d.vec2f, d.u32],
			d.vec2f,
		)(wgsl('gpu/draw/shapes-segment')).$uses(bound(shapesLayout, { toDevice }));
		const ownDistance = wgslFn(
			[d.vec2f, d.u32, d.f32],
			d.f32,
		)(wgsl('gpu/draw/shapes-own')).$uses(bound(shapesLayout, { segmentAt }));
		const headDistance = wgslFn([d.vec2f, d.vec2f], d.f32)(wgsl('gpu/draw/shapes-head'));
		const rowColour = wgslFn(
			[d.vec2u],
			d.vec4f,
		)(wgsl('gpu/draw/shapes-row')).$uses(bound(shapesLayout));
		const offset = wgslFn([d.vec2u, d.vec2u, d.f32], d.f32)(wgsl('gpu/core/time-offset'));
		const flat = {
			kind: d.interpolate('flat', d.u32),
			index: d.interpolate('flat', d.u32),
			a: d.interpolate('flat', d.vec2f),
			b: d.interpolate('flat', d.vec2f),
			axis: d.interpolate('flat', d.vec2f),
			extent: d.interpolate('flat', d.vec2f),
			colour: d.interpolate('flat', d.vec4f),
			line: d.interpolate('flat', d.vec4f),
		};
		const vertex = vertexFn({
			in: { vi: d.builtin.vertexIndex },
			out: { position: d.builtin.position, ...flat },
		})(wgsl('gpu/draw/shapes.vertex')).$uses(bound(shapesLayout, { toDevice, rowColour, offset }));
		const fragment = fragmentFn({ in: { position: d.builtin.position, ...flat }, out: d.vec4f })(
			wgsl('gpu/draw/shapes.fragment'),
		).$uses(bound(shapesLayout, { coverage, ownDistance, headDistance }));
		const shapes = root
			.createRenderPipeline({
				vertex,
				fragment,
				targets: premultipliedTarget(format),
				primitive: { topology: 'triangle-list' },
			})
			.$name('label shapes');
		const fillVertex = vertexFn({
			in: { vi: d.builtin.vertexIndex },
			out: { position: d.builtin.position, colour: d.interpolate('flat', d.vec4f) },
		})(wgsl('gpu/draw/fills.vertex')).$uses(bound(shapesLayout, { toDevice, rowColour }));
		const fillFragment = fragmentFn({
			in: { colour: d.interpolate('flat', d.vec4f) },
			out: d.vec4f,
		})(wgsl('gpu/draw/fills.fragment'));
		const fills = root
			.createRenderPipeline({
				vertex: fillVertex,
				fragment: fillFragment,
				targets: premultipliedTarget(format),
				primitive: { topology: 'triangle-list' },
			})
			.$name('label fills');
		const maskDevice = wgslFn(
			[d.vec2f],
			d.vec2f,
		)(wgsl('gpu/draw/shapes-device')).$uses(bound(masksLayout));
		const maskColour = wgslFn(
			[d.vec2u],
			d.vec4f,
		)(wgsl('gpu/draw/shapes-row')).$uses(bound(masksLayout));
		const maskIn = {
			texel: d.vec2f,
			low: d.interpolate('flat', d.vec2f),
			high: d.interpolate('flat', d.vec2f),
			page: d.interpolate('flat', d.u32),
			colour: d.interpolate('flat', d.vec4f),
		};
		const maskVertex = vertexFn({
			in: { vi: d.builtin.vertexIndex },
			out: { position: d.builtin.position, ...maskIn },
		})(wgsl('gpu/draw/masks.vertex')).$uses(
			bound(masksLayout, { toDevice: maskDevice, rowColour: maskColour }),
		);
		const maskFragment = fragmentFn({ in: maskIn, out: d.vec4f })(
			wgsl('gpu/draw/masks.fragment'),
		).$uses(bound(masksLayout));
		const masks = root
			.createRenderPipeline({
				vertex: maskVertex,
				fragment: maskFragment,
				targets: premultipliedTarget(format),
				primitive: { topology: 'triangle-list' },
			})
			.$name('label masks');
		compile(shapes);
		compile(fills);
		compile(masks);
		return { shapes, fills, masks };
	},
};
