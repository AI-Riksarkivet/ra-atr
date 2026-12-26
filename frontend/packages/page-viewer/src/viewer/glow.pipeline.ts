/**
 * The pipeline of the glows (`glow-layer.ts`): one quad over the picture, placed as the picture is, in which two glows
 * are sampled and the stronger one colours the picture under it.
 */
import type { Program } from '#lib/gpu/core/pipelines.ts';
import {
	bindGroupLayout,
	bound,
	d,
	fragmentFn,
	vertexFn,
	wgsl,
	type RenderPipeline,
} from '#lib/gpu/core/shaders.ts';
import { PictureView } from '#lib/gpu/core/stage.ts';
import { View } from '#lib/gpu/core/view.ts';

/** The colour they glow in, and how strong the strongest of each is, 0 to 1. */
export const Dye = d.struct({ colour: d.vec3f, every: d.f32, lit: d.f32 });

export const glowLayout = bindGroupLayout({
	view: { uniform: View },
	pv: { uniform: PictureView },
	dye: { uniform: Dye },
	everyTexture: { texture: d.texture2d(d.f32) },
	litTexture: { texture: d.texture2d(d.f32) },
	smp: { sampler: 'filtering' },
});

export const program: Program<RenderPipeline> = {
	name: 'glow',
	build: ({ root, format }, compile) => {
		const vertex = vertexFn({
			in: { vi: d.builtin.vertexIndex },
			out: { position: d.builtin.position, uv: d.vec2f },
		})(wgsl('media/image/picture.vertex')).$uses(bound(glowLayout));
		const fragment = fragmentFn({ in: { uv: d.vec2f }, out: d.vec4f })(
			wgsl('viewer/glow.fragment'),
		).$uses(bound(glowLayout));
		const pipeline = root
			.createRenderPipeline({
				vertex,
				fragment,
				targets: {
					format,
					blend: {
						color: { srcFactor: 'zero', dstFactor: 'src', operation: 'add' },
						alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' },
					},
				},
				primitive: { topology: 'triangle-list' },
			})
			.$name('glow');
		compile(pipeline);
		return pipeline;
	},
};
