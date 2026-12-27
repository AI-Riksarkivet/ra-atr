/**
 * The app's one GPU device (#63, `docs/design/renderer.md` §2.3). Every hand-written canvas (the atlas, the knowledge
 * graph, a recording's time strip, the image stage's picture) is a surface configured on it (`surface.ts`), so a shader
 * compiles on one device and opening a panel pays for no device of its own.
 *
 * - The adapter and the device are requested as the app starts (`hooks.client.ts`, where a GPU adapter answered the
 *   probe), not when the first surface opens, and the device is kept for the life of the tab: no surface destroys it,
 *   and closing the last one leaves it for the next. Making the device holds the GPU process, and every frame the page
 *   renders meanwhile waits on it: measured on the scale reading's machine (an NVIDIA GB10), `requestDevice` held it
 *   170 ms, and asked by the atlas's first surface it held the frame that drew a 10M space's first points 191 ms,
 *   the load's one frame past 100 ms. Asked at the start it overlaps the sign-in and the first reads, where no canvas draws.
 *   Asking later and narrower (when a page with a canvas opens) puts the same wait on that page's first frames, so it
 *   would not keep a load free of a frame past 100 ms.
 * - The device is asked for the adapter's own `maxTextureDimension2D`, `maxBufferSize` and
 *   `maxStorageBufferBindingSize`, and for `timestamp-query` only while the performance readout is on (`perf.ts`), so
 *   with it off the device is the same as one asked for with nothing.
 * - TypeGPU wraps it (`initFromDevice`), so its root never owns the device and `root.destroy()` never ends it.
 * - **Loss.** One `device.lost` handler for the app: whatever ended the device (a driver reset, the browser reclaiming
 *   the GPU, a `destroy()`), every surface is told it is gone, a new adapter and device are asked for, and every surface
 *   is set up again on it. Each canvas builds what it draws from what it holds on the CPU, so its restore is its open.
 *   One loss blanks every canvas at once, and they come back together.
 * - **No device.** A refusal is not kept: each canvas that was refused says so and offers Try again (`retryGpu`), which
 *   asks the browser again, and a device made on any ask sets up every surface still waiting for one, so one Try again
 *   brings every canvas back on the one device.
 */
import { setGlobalJITPreference, tgpu, type TgpuRoot } from 'typegpu';
import { perfEnabled } from '../perf.ts';

// TypeGPU can compile its buffer writers with `new Function`, after probing whether it may; under the app's CSP (no
// 'unsafe-eval') the probe alone is a violation, so it is told never to, and writes through its plain writer.
setGlobalJITPreference('disabled');

/** The device, its TypeGPU root and the format every surface's canvas is configured with. */
export interface Gpu {
	readonly device: GPUDevice;
	readonly root: TgpuRoot;
	readonly format: GPUTextureFormat;
}

/** Why there is no device: an unsupported browser is a canvas's outcome (it says so), not an exception. */
export interface Refusal {
	readonly reason: string;
}

/** What the host tells a surface. */
export interface HostedSurface {
	/** The device is gone: drop everything made on it. */
	lost(): void;
	/** A device is here (the first, or the one made after a loss): set everything up on it. */
	ready(gpu: Gpu): void;
	/** No device could be had after a loss. */
	refused(why: Refusal): void;
}

const REASON = 'WebGPU is required (not available in this browser)';

/** The limits asked for at the adapter's own value rather than WebGPU's default. */
const RAISED: readonly (
	| 'maxTextureDimension2D'
	| 'maxBufferSize'
	| 'maxStorageBufferBindingSize'
)[] = ['maxTextureDimension2D', 'maxBufferSize', 'maxStorageBufferBindingSize'];

let current: Promise<Gpu | Refusal> | null = null;
const hosted = new Set<HostedSurface>();

async function makeGpu(): Promise<Gpu | Refusal> {
	if (typeof navigator === 'undefined' || !navigator.gpu) return { reason: REASON };
	let adapter: GPUAdapter | null = null;
	try {
		// A browser that has only just been started may say twice that it has none before it has found one.
		for (let asked = 0; !adapter && asked < 3; asked++)
			adapter = await navigator.gpu.requestAdapter();
	} catch {
		return { reason: REASON };
	}
	if (!adapter) return { reason: REASON };
	try {
		const requiredLimits: Record<string, number> = {};
		for (const limit of RAISED) requiredLimits[limit] = adapter.limits[limit];
		// The performance readout's GPU time needs `timestamp-query` (`frame.ts`); asked for only while it is on, and only
		// where the adapter offers it.
		const requiredFeatures: GPUFeatureName[] =
			perfEnabled() && adapter.features.has('timestamp-query') ? ['timestamp-query'] : [];
		const device = await adapter.requestDevice({ requiredFeatures, requiredLimits });
		const gpu: Gpu = {
			device,
			root: tgpu.initFromDevice({ device }),
			format: navigator.gpu.getPreferredCanvasFormat(),
		};
		void device.lost.then(() => restore(gpu));
		return gpu;
	} catch (error) {
		// The browser has WebGPU and an adapter: what failed is this start of a device, which Try again may get past.
		const why = error instanceof Error && error.message ? ` (${error.message})` : '';
		return { reason: `The GPU device could not be started${why}` };
	}
}

/** The device was lost: every surface drops what it made on it, then is set up on a new one, or told there is none. */
async function restore(gone: Gpu): Promise<void> {
	const now = current === null ? null : await current;
	if (now !== gone) return;
	current = null;
	for (const surface of hosted) surface.lost();
	await retryGpu();
}

/** The app's device, made on the first ask and the same one on every later ask while it lives. A device made on any ask
 *  sets up every surface hosted then; a surface already on it is not set up again (`surface.ts`). */
export function acquireGpu(): Promise<Gpu | Refusal> {
	current ??= makeGpu().then((made) => {
		// A refusal is not kept: a later ask (a canvas opened again, a Try again) asks the browser again.
		if ('reason' in made) current = null;
		else
			for (const surface of hosted) {
				// One canvas that fails to set itself up is reported, and keeps no other from its device.
				try {
					surface.ready(made);
				} catch (error) {
					reportError(error);
				}
			}
		return made;
	});
	return current;
}

/** Ask for the app's device again, and tell every hosted surface that none came. */
export async function retryGpu(): Promise<void> {
	const next = await acquireGpu();
	if ('reason' in next) for (const surface of hosted) surface.refused(next);
}

/** Tell `surface` of every loss and restore from now on, until the function returned is called. */
export function host(surface: HostedSurface): () => void {
	hosted.add(surface);
	return () => hosted.delete(surface);
}

/**
 * Whether every analytic coverage a shader computes is drawn as `step(0.5)` (`docs/design/renderer.md` §6.1 item 9), so
 * a picture does not depend on an adapter's rounding of a feathered edge: set before the app starts by a screenshot
 * test (`globalThis.__workbenchDeterministicCoverage`), and carried in every surface's view (`view.ts`).
 */
export function deterministicCoverage(): boolean {
	return (
		(globalThis as { __workbenchDeterministicCoverage?: unknown })
			.__workbenchDeterministicCoverage === true
	);
}
