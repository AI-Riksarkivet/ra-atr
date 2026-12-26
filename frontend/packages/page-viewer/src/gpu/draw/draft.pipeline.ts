/**
 * The draft's pipelines (`draft.ts`, `draft-layer.ts`, `docs/design/renderer.md` §2.9): a tool's or an editor's live
 * preview, drawn over the labels in the image stage's one pass, from records that carry their own colours and widths.
 *
 * `shapes` draws six vertices a record, the vertex shader reading `records[vertex_index / 6]`: a box, a handle (a box
 * of a size on screen), a circle, or one segment of a path, its outline feathered over one device pixel as the labels'
 * are (`shapes.pipeline.ts`), a path's translucent outline drawn each pixel once by the segment nearest to it
 * (`shapes-own.wgsl`). `fills` draws a path's triangles, each corner the point it indexes (a record's near end, or its
 * far one).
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
} from '#lib/gpu/core/shaders.ts';
import { View } from '#lib/gpu/core/view.ts';
import { PictureView } from '#lib/gpu/core/stage.ts';

/** One record (`draft.ts` `DRAFT_WORDS`): 40 bytes. `extra` and `first` are a segment's count of segments in its path
 *  and its path's first record; `packed` its kind and flags. */
export const DraftRecord = d.struct({
	p0: d.vec2f,
	p1: d.vec2f,
	extra: d.u32,
	stroke: d.u32,
	packed: d.u32,
	first: d.u32,
	width: d.f32,
	fill: d.u32,
});

/** A draft's records, as many as its buffer holds. */
export const draftRecords = (count: number) => d.arrayOf(DraftRecord, count);

/** What the draft's pipelines read: the surface's view, where the picture is, and one draft's records. */
export const draftLayout = bindGroupLayout({
	view: { uniform: View },
	pv: { uniform: PictureView },
	records: { storage: draftRecords, access: 'readonly' },
});

export interface DraftPipelines {
	shapes: RenderPipeline;
	fills: RenderPipeline;
}

export const program: Program<DraftPipelines> = {
	name: 'draft',
	build: ({ root, format }, compile) => {
		const toDevice = wgslFn(
			[d.vec2f],
			d.vec2f,
		)(wgsl('gpu/draw/shapes-device')).$uses(bound(draftLayout));
		const coverage = wgslFn(
			[d.f32],
			d.f32,
		)(wgsl('gpu/draw/shapes-coverage')).$uses(bound(draftLayout));
		const segmentAt = wgslFn(
			[d.vec2f, d.u32],
			d.vec2f,
		)(wgsl('gpu/draw/shapes-segment')).$uses(bound(draftLayout, { toDevice }));
		const ownDistance = wgslFn(
			[d.vec2f, d.u32, d.f32],
			d.f32,
		)(wgsl('gpu/draw/shapes-own')).$uses(bound(draftLayout, { segmentAt }));
		const flat = {
			kind: d.interpolate('flat', d.u32),
			index: d.interpolate('flat', d.u32),
			a: d.interpolate('flat', d.vec2f),
			axis: d.interpolate('flat', d.vec2f),
			extent: d.interpolate('flat', d.vec2f),
			stroke: d.interpolate('flat', d.vec4f),
			fill: d.interpolate('flat', d.vec4f),
			halfWidth: d.interpolate('flat', d.f32),
		};
		const vertex = vertexFn({
			in: { vi: d.builtin.vertexIndex },
			out: { position: d.builtin.position, ...flat },
		})(wgsl('gpu/draw/draft.vertex')).$uses(bound(draftLayout, { toDevice }));
		const fragment = fragmentFn({ in: { position: d.builtin.position, ...flat }, out: d.vec4f })(
			wgsl('gpu/draw/draft.fragment'),
		).$uses({ coverage, ownDistance });
		const shapes = root
			.createRenderPipeline({
				vertex,
				fragment,
				targets: premultipliedTarget(format),
				primitive: { topology: 'triangle-list' },
			})
			.$name('draft');
		const fillVertex = vertexFn({
			in: { vi: d.builtin.vertexIndex },
			out: { position: d.builtin.position, colour: d.interpolate('flat', d.vec4f) },
		})(wgsl('gpu/draw/draft-fills.vertex')).$uses(bound(draftLayout, { toDevice }));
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
			.$name('draft fills');
		compile(shapes);
		compile(fills);
		return { shapes, fills };
	},
};
