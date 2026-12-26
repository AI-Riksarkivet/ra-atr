/**
 * Every renderer's pipelines are built once on the app's device and kept with it (`docs/design/renderer.md` §2.3): a
 * canvas opened again, a second canvas of the same kind and a canvas popped out into a window of its own all draw with
 * the pipelines, and so the shader modules, made the first time. They are made again only on the device made after a
 * loss, since the cache is keyed by the device's root and goes with it.
 *
 * A pipeline holds no resource of its own: what it reads is named by a bind group layout (`shaders.ts` `bound`), and
 * each renderer fills that layout with its own uniforms, textures and the surface's view in a bind group of its own.
 */
import type { TgpuRoot } from 'typegpu';
import { acquireGpu } from './host.ts';
import type { RenderPipeline } from './shaders.ts';

/** What a pipeline is made on: the device's root and the format every surface's canvas is configured with. */
export interface PipelineGpu {
	readonly root: TgpuRoot;
	readonly format: GPUTextureFormat;
}

/** How a program's pipelines are compiled once declared: at once, or off the frame (`pipelinesCompiled`). */
export type Compile = (pipeline: RenderPipeline) => void;

/** A renderer's pipelines, declared in its `*.pipeline.ts` (which exports it as `program`) and built by `build`, which
 *  hands each pipeline it declares to `compile`. */
export interface Program<P> {
	readonly name: string;
	build(gpu: PipelineGpu, compile: Compile): P;
}

const built = new WeakMap<TgpuRoot, Map<Program<unknown>, unknown>>();
const compiling = new WeakMap<TgpuRoot, Map<Program<unknown>, Promise<unknown>>>();

function onDevice<V>(
	cache: WeakMap<TgpuRoot, Map<Program<unknown>, V>>,
	root: TgpuRoot,
): Map<Program<unknown>, V> {
	let held = cache.get(root);
	if (!held) {
		held = new Map();
		cache.set(root, held);
	}
	return held;
}

/** `program`'s pipelines on the device `gpu` is on: built and compiled on the first ask, the same on every later one. A
 *  pipeline compiled here blocks the GPU's first use of it until the driver is done; a renderer that draws first while
 *  data is still arriving asks `pipelinesCompiled` instead. */
export function pipelinesOf<P>(gpu: PipelineGpu, program: Program<P>): P {
	const held = onDevice(built, gpu.root);
	if (held.has(program)) return held.get(program) as P;
	if (onDevice(compiling, gpu.root).has(program))
		throw new Error(`${program.name} is being compiled: wait for pipelinesCompiled`);
	const pipelines = program.build(gpu, (pipeline) => pipeline.initSync());
	held.set(program, pipelines);
	return pipelines;
}

/**
 * `program`'s pipelines on the device `gpu` is on, once the driver has compiled them off the frame
 * (`GPUDevice.createRenderPipelineAsync`, through TypeGPU's `initAsync`): asked again while compiling, the same wait.
 * Measured on the scale reading's 10M (`make scale-readings`, its Chromium): the atlas's dot pipeline made at its first draw
 * held the GPU process 170 ms, and the frame that drew the first points with it took 191 ms; compiled ahead, during the
 * reads the atlas makes before it draws, it holds no frame.
 */
export function pipelinesCompiled<P>(gpu: PipelineGpu, program: Program<P>): Promise<P> {
	const held = onDevice(built, gpu.root);
	if (held.has(program)) return Promise.resolve(held.get(program) as P);
	const pending = onDevice(compiling, gpu.root);
	const already = pending.get(program);
	if (already) return already as Promise<P>;
	const waits: Promise<void>[] = [];
	const pipelines = program.build(gpu, (pipeline) => void waits.push(pipeline.initAsync()));
	const done = Promise.all(waits).then(
		() => {
			pending.delete(program);
			held.set(program, pipelines);
			return pipelines;
		},
		(error: unknown) => {
			pending.delete(program);
			throw error;
		},
	);
	pending.set(program, done);
	return done;
}

/** Start compiling `program`'s pipelines on the app's device, for a renderer that will draw with them soon: nothing if
 *  the browser has no device (the canvas says why), and a failure is the drawing canvas's to report, which waits on the
 *  same compile. */
export function compileAhead(program: Program<unknown>): void {
	void acquireGpu().then((gpu) => {
		if (!('reason' in gpu)) pipelinesCompiled(gpu, program).catch(() => {});
	});
}
