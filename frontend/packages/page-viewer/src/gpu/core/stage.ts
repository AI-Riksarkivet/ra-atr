/**
 * What the image stage (`#lib/media/image/picture.ts`) and the layers drawn over its picture share: where the picture is
 * on the canvas (`PictureView`, one uniform every layer reads, so a layer is drawn where the picture is), what a layer is
 * set up with on each device (`StageGpu`), and what a layer is (`StageLayer`).
 */
import { d, type Uniform } from './shaders.ts';
import type { RenderPass, SurfaceGpu } from './surface.ts';

/**
 * Where the picture is on the canvas: its image units (x right, y down) to CSS pixels from the canvas's top left, as
 * `origin + axisX * x + axisY * y`, which carries the zoom, the pan and a turn of the view; and the picture's size in
 * image units. A layer drawn over the picture (`StageLayer`) reads the same uniform, so it is drawn in the same place.
 */
export const PictureView = d.struct({
	axisX: d.vec2f,
	axisY: d.vec2f,
	origin: d.vec2f,
	size: d.vec2f,
});

/** What a layer is set up with on each device: the surface's own, and where the picture is on the canvas. */
export interface StageGpu extends SurfaceGpu {
	readonly picture: Uniform<typeof PictureView>;
}

/** A layer of the image stage: what is drawn over the picture (the layer contract, `#lib/media/image/picture.ts`). */
export interface StageLayer {
	readonly name: string;
	/** Set up on a device: at open, and again on the device made after a loss. */
	ready?(gpu: StageGpu): void;
	/** The device is gone, with everything made on it. */
	lost?(): void;
	/** Record this layer's draws into the stage's one pass, after the picture and every layer added before it. */
	record?(pass: RenderPass): void;
}
