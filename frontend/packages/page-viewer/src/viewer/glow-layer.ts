/**
 * Where the model looked, over the page's picture and under its marks: the glow of every word, and that of the words that
 * are pointed at, chosen or found, each a small texture that is uploaded when its glow is another.
 */
import { compileAhead, pipelinesCompiled } from '#lib/gpu/core/pipelines.ts';
import { d, type RenderPipeline, type Root, type Uniform } from '#lib/gpu/core/shaders.ts';
import type { StageGpu, StageLayer } from '#lib/gpu/core/stage.ts';
import type { RenderPass } from '#lib/gpu/core/surface.ts';
import type { Glow } from './glow.ts';
import { Dye, glowLayout, program } from './glow.pipeline.ts';

/** The two glows of a page, in what colour, and how strong each is at its strongest, 0 to 1. */
export interface Glows {
	readonly every: Glow;
	readonly lit: Glow;
	/** `0xRRGGBB`. */
	readonly colour: number;
	readonly strength: { readonly every: number; readonly lit: number };
}

const glowTexture = (root: Root, { columns, rows }: Glow) =>
	root.createTexture({ size: [columns, rows], format: 'r8unorm' }).$usage('sampled');

/** A glow on the device, and the version of it that is there. */
interface Held {
	glow: Glow;
	texture: ReturnType<typeof glowTexture>;
	version: number;
}

interface OnDevice {
	gpu: StageGpu;
	dye: Uniform<typeof Dye>;
	sampler: ReturnType<Root['createSampler']>;
	pipeline: RenderPipeline | null;
	held: { every: Held; lit: Held; bound: RenderPipeline } | null;
}

export class GlowLayer implements StageLayer {
	readonly name = 'glow';
	#glows: Glows | null = null;
	#on: OnDevice | null = null;

	constructor() {
		compileAhead(program);
	}

	/** Draw these from the next frame on; null: nothing. */
	set(glows: Glows | null): void {
		this.#glows = glows;
		if (this.#on && glows) this.#writeDye(this.#on, glows);
	}

	ready(gpu: StageGpu): void {
		const { root } = gpu;
		const on: OnDevice = {
			gpu,
			dye: root.createUniform(Dye),
			sampler: root.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
			pipeline: null,
			held: null,
		};
		this.#on = on;
		if (this.#glows) this.#writeDye(on, this.#glows);
		void pipelinesCompiled(gpu, program).then(
			(pipeline) => {
				if (this.#on === on) on.pipeline = pipeline;
			},
			(error: unknown) => reportError(error),
		);
	}

	lost(): void {
		this.#on = null;
	}

	#writeDye(on: OnDevice, { colour, strength }: Glows): void {
		const part = (shift: number): number => ((colour >> shift) & 0xff) / 255;
		on.dye.write({ colour: d.vec3f(part(16), part(8), part(0)), ...strength });
	}

	record(pass: RenderPass): void {
		const [on, glows] = [this.#on, this.#glows];
		if (!on?.pipeline || !glows) return;
		if (on.held?.every.glow !== glows.every || on.held.lit.glow !== glows.lit) {
			this.#release(on);
			on.held = this.#hold(on, on.pipeline, glows);
		}
		for (const held of [on.held.every, on.held.lit]) {
			if (held.version === held.glow.version) continue;
			held.texture.write(held.glow.texels);
			held.version = held.glow.version;
		}
		on.held.bound.with(pass).draw(6);
	}

	#hold({ gpu, dye, sampler }: OnDevice, pipeline: RenderPipeline, glows: Glows) {
		const held = (glow: Glow): Held => ({
			glow,
			texture: glowTexture(gpu.root, glow),
			version: -1,
		});
		const [every, lit] = [held(glows.every), held(glows.lit)];
		const bound = pipeline.with(
			gpu.root.createBindGroup(glowLayout, {
				view: gpu.view,
				pv: gpu.picture,
				dye,
				everyTexture: every.texture.createView(d.texture2d(d.f32)),
				litTexture: lit.texture.createView(d.texture2d(d.f32)),
				smp: sampler,
			}),
		);
		return { every, lit, bound };
	}

	#release(on: OnDevice): void {
		on.held?.every.texture.destroy();
		on.held?.lit.texture.destroy();
		on.held = null;
	}

	close(): void {
		if (!this.#on) return;
		this.#release(this.#on);
		this.#on.dye.buffer.destroy();
		this.#on = null;
	}
}
