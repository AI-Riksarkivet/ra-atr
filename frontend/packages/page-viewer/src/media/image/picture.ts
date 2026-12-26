/**
 * The image stage's own renderer (`docs/design/renderer.md` §3): the picture under the labels, drawn on the app's one
 * GPU device (`#lib/gpu/core/host.ts`) as a surface of its own (`#lib/gpu/core/surface.ts`), in one render pass a frame.
 *
 * - **The size check comes first.** A still's width and height are the loaded `<img>`'s (`naturalWidth`,
 *   `naturalHeight`, read from its header; the browser has not decoded its pixels for a texture yet), and are checked
 *   before any texture is made: a picture is one texture when both sides fit the device's `maxTextureDimension2D` and
 *   its texels with their mipmaps (`width × height × 4 × 4/3` bytes) fit `PICTURE_BYTES`; otherwise it is decoded
 *   smaller (`createImageBitmap` with `resizeWidth` and `resizeHeight`) to the largest size that fits both, and the
 *   stage says both sizes (`PictureSize`). No texture is asked for that the device would refuse. Tiles are not built
 *   (owner, 2026-12-06): a picture that needs them is drawn smaller until a row of its own adds them.
 * - **A still is mipmapped**, by TypeGPU's `generateMipmaps` (owner, 2026-12-06), in `rgba8unorm-srgb`: the texture is
 *   sampled as linear light, so its mipmaps and its filtering average light, not code values, and dark text on paper
 *   does not thicken when zoomed out. The helper compiles its own shader and submits its own commands, outside the
 *   shader registry and outside the frame meter (both accepted on the row). A raster is decoded from the picture's
 *   bytes (a `Blob`) in a worker (`PictureDecoder`), one picture at a time; decoded from the `<img>` on the main thread
 *   it held that thread (measured 2026-12-10 on the GB10, headless Chromium 159: 597 ms for a 10000 × 14000 page and
 *   3956 ms for a 20000 × 14000 one), and so did a decode of the bytes there that resized. An SVG, which Chromium
 *   decodes from no `Blob`, is rasterized from the `<img>`; a raster the worker cannot decode is the load's error. The
 *   bitmap is uploaded in bands of rows, a task each (`BAND_BYTES`), and closed; the bytes are kept, as what a restore
 *   after a device loss decodes again, and so is the `<img>`, the magnetic tool's pixel source.
 * - **Only the holder's latest load commits a texture** (`showStill`'s `current`): a page turned away from while its
 *   picture is decoded or uploaded never takes the stage, even when the page turned to has not arrived yet.
 * - **A decoded film's frames** (`#lib/media/video`, the labeling canvas) are drawn from the ring of textures its
 *   decoder copies each frame into once (`frameSlot`, `writeFrameSlot`): showing a frame is choosing its slot
 *   (`showFrameSlot`), one bind group a slot made the first time it is shown, so a step back inside the ring uploads
 *   nothing. The slots are the ring's, made on the stage's device; on a loss they are gone with it, and the holder is
 *   told (`attachFrames`'s `lost`, then `ready` on the new device) to make its ring again and decode the frame shown.
 * - **A `<video>` element's frame** (the explorer's player, and the labeling canvas for a file its decoder cannot read)
 *   is copied into the stage's own texture (`copyVideoFrame`, one `copyExternalImageToTexture` per presented frame) and
 *   drawn as a still is, with the sliders, but with no mipmaps.
 * - **The sliders** are one uniform the picture's own fragment reads (`picture-adjust.wgsl`): a tick is one write and
 *   one draw of the stage's pass, whose layers record what they hold without packing anything again.
 * - **Lost and restored with the device.** Everything on the GPU is made from what the stage holds on the CPU (the
 *   picture's bytes, the video element, the view and the sliders), or by its holder (a film's ring), so a restore on the
 *   device made after a loss is the open.
 *
 * **The layer contract.** A layer is drawn over the picture, in the order layers were added, every one of them after
 * the picture, whether the picture is a still or a video's frame (`StageLayer`, `#lib/gpu/core/stage.ts`): each records its draws into the stage's
 * one render pass (`record`), reading where the picture is from `StageGpu.picture`. A layer that changes alone asks for
 * a frame (`requestDraw`).
 */
import type { FrameMeter } from '#lib/gpu/frame.ts';
import { pipelinesOf } from '#lib/gpu/core/pipelines.ts';
import { d, type RenderPipeline, type Root, type Uniform } from '#lib/gpu/core/shaders.ts';
import { Surface, type SurfaceGpu } from '#lib/gpu/core/surface.ts';
import { perfWorkBegan, perfWorked } from '#lib/gpu/perf.ts';
import { PictureView, type StageGpu, type StageLayer } from '#lib/gpu/core/stage.ts';
import { DecodeDropped, PictureDecoder } from './picture-decode.ts';
import { Adjust, PICTURE_FORMAT, pictureLayout, program } from './picture.pipeline.ts';
import { nextTask } from '#lib/next-task.ts';
import { stillSize, type Still } from './still.ts';

/** The picture's own size and the size its texture holds, in pixels: the same unless it was decoded smaller. */
export interface PictureSize {
	width: number;
	height: number;
	drawnWidth: number;
	drawnHeight: number;
}

/** The most one picture's texels and mipmaps may take: this design's bound (`docs/design/renderer.md` §3). */
const PICTURE_BYTES = 2 ** 30;

/** The bound in force: `PICTURE_BYTES`, unless the browser suite lowered it (`test-hooks.ts`). */
let pictureBound = PICTURE_BYTES;

/** Lower the bound for the browser suite, whose software adapter's side limit is reached long before 1 GiB. */
export function lowerPictureBound(bytes: number): void {
	if (bytes > 0) pictureBound = Math.min(PICTURE_BYTES, bytes);
}

/** A texture's bytes with its full mip chain: four bytes a texel, and a third more for the smaller copies. */
const withMips = (width: number, height: number): number => (width * height * 4 * 4) / 3;

/** The size a `width` × `height` picture is drawn at: itself when both sides fit `maxSide` and its bytes fit
 *  `maxBytes`, otherwise scaled down, keeping its shape, to the largest whole size that fits both. */
function drawnSize(
	width: number,
	height: number,
	maxSide: number,
	maxBytes: number,
): { width: number; height: number } {
	const scale = Math.min(
		1,
		maxSide / Math.max(width, height),
		Math.sqrt(maxBytes / withMips(width, height)),
	);
	if (scale >= 1) return { width, height };
	return {
		width: Math.max(1, Math.min(maxSide, Math.floor(width * scale))),
		height: Math.max(1, Math.min(maxSide, Math.floor(height * scale))),
	};
}

/** The levels of a full mip chain for a `width` × `height` texture, down to one texel. */
const mipLevels = (width: number, height: number): number =>
	Math.floor(Math.log2(Math.max(width, height))) + 1;

/** A picture texture of `width` × `height` with `levels` mip levels, sampled and written as an image source. */
function pictureTexture(root: Root, width: number, height: number, levels: number) {
	return root
		.createTexture({ size: [width, height], format: PICTURE_FORMAT, mipLevelCount: levels })
		.$usage('sampled', 'render');
}
type PictureTexture = ReturnType<typeof pictureTexture>;

/** The rows of a still uploaded in one task: about 13 ms of the main thread at most (`PictureStage.#upload`). */
const BAND_BYTES = 32 * 2 ** 20;

/** Resolve a still's waiting load without drawing it: what an overtaken load comes to. */
function settle(source: Extract<Source, { kind: 'still' }>): void {
	const resolve = source.uploaded;
	source.uploaded = null;
	resolve?.();
}

/** Whether a video element has a current frame of a size: what a copy of it needs. */
function hasFrame(video: HTMLVideoElement): boolean {
	return (
		video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
		video.videoWidth > 0 &&
		video.videoHeight > 0
	);
}

/** What the stage holds on a device: dropped with it, made again on the next. */
interface OnDevice {
	gpu: StageGpu;
	adjust: Uniform<typeof Adjust>;
	sampler: ReturnType<Root['createSampler']>;
	texture: PictureTexture | null;
	/** The pipeline with this picture's bind group: null while there is no texture. */
	drawing: RenderPipeline | null;
	/** Each frame slot's pipeline with its bind group, made the first time the slot is shown. */
	slots: WeakMap<FrameSlot, RenderPipeline>;
}

/** A slot of a film's ring on the stage's device (`frameSlot`), opaque to the ring: one frame as an RGBA texture the
 *  browser copies it into. */
export interface FrameSlot {
	readonly texture: PictureTexture;
}

/** What a film's holder is told of the stage's device while it shows the film's frames (`attachFrames`). */
export interface FrameEvents {
	/** The slots were lost with the device: the ring holds nothing drawable now. */
	lost: () => void;
	/** The stage is on a device (the first, or one made after a loss): slots can be made. */
	ready: () => void;
}

type Source =
	| {
			kind: 'still';
			img: Still;
			bytes: Blob;
			/** Whether the load that showed it is still the holder's latest: an overtaken load commits nothing. */
			current: () => boolean;
			uploaded: (() => void) | null;
			failed: (e: unknown) => void;
	  }
	| { kind: 'video'; video: HTMLVideoElement; ready: () => void }
	| { kind: 'frames'; width: number; height: number; shown: FrameSlot | null; events: FrameEvents };

const CLEAR: GPUColor = { r: 0, g: 0, b: 0, a: 0 };

export class PictureStage {
	readonly #surface: Surface;
	readonly #meter: FrameMeter | null;
	readonly #layers: StageLayer[] = [];
	#on: OnDevice | null = null;
	#source: Source | null = null;
	/** Counts the sources shown: an upload that finishes after another source was shown is dropped. */
	#seq = 0;
	/** Decodes a still's bytes off the main thread. */
	readonly #decoder = new PictureDecoder();
	#view = { axisX: [1, 0], axisY: [0, 1], origin: [0, 0], size: [1, 1] };
	#adjust = { brightness: 1, contrast: 1, saturation: 1 };
	#size = { width: 1, height: 1 };
	#sized: PictureSize | null = null;
	/** The picture's sizes, each time a texture of another size is made for it. */
	onSized?: (size: PictureSize) => void;
	/** A picture or a frame that cannot be drawn: the stage's own words. */
	onFailed?: (message: string) => void;

	/**
	 * The stage on `canvas`, set up on the app's device as soon as there is one and again after a loss (`ready`, told
	 * once it is), or the reason it cannot draw (`refused`): a device that comes later, whichever canvas asked for it, is
	 * told by `ready`. `meter` times its frames while the performance readout is on; a frame's caller begins it
	 * (`meter.begin`), and `draw` ends it.
	 */
	constructor(
		canvas: HTMLCanvasElement,
		{
			meter,
			refused,
			ready,
		}: { meter: FrameMeter | null; refused: (reason: string) => void; ready?: () => void },
	) {
		this.#meter = meter;
		meter?.markStage();
		this.#surface = Surface.open(canvas, {
			meter,
			refused,
			ready: (gpu) => {
				this.#ready(gpu);
				ready?.();
			},
			lost: () => this.#lost(),
			draw: () => {
				meter?.begin();
				this.draw();
			},
		});
	}

	/** The picture's sizes, once a texture holds it. */
	get size(): PictureSize | null {
		return this.#sized;
	}

	#ready(gpu: SurfaceGpu): void {
		const { root } = gpu;
		const picture = root.createUniform(PictureView);
		const adjust = root.createUniform(Adjust);
		const sampler = root.createSampler({
			magFilter: 'linear',
			minFilter: 'linear',
			mipmapFilter: 'linear',
			addressModeU: 'clamp-to-edge',
			addressModeV: 'clamp-to-edge',
			maxAnisotropy: 16,
		});
		const on: OnDevice = {
			gpu: { ...gpu, picture },
			adjust,
			sampler,
			texture: null,
			drawing: null,
			slots: new WeakMap(),
		};
		this.#on = on;
		this.#writeView();
		this.#writeAdjust();
		for (const layer of this.#layers) layer.ready?.(on.gpu);
		const source = this.#source;
		if (source?.kind === 'still') void this.#upload(source, this.#seq);
		else if (source?.kind === 'video') source.ready();
		else if (source?.kind === 'frames') source.events.ready();
	}

	#lost(): void {
		this.#on = null;
		for (const layer of this.#layers) layer.lost?.();
		const source = this.#source;
		if (source?.kind === 'frames') {
			source.shown = null;
			source.events.lost();
		}
	}

	/**
	 * Show the picture `bytes`, loaded as `img`, as the picture: its size read from `img`, checked, decoded from `bytes`
	 * at the size it is drawn at, uploaded and mipmapped. `current` is the holder's word on whether this load is still
	 * its latest: a load the holder overtook (a page turned while this one was in flight) commits no texture, even when
	 * the load that overtook it has not reached the stage yet.
	 * Resolves once its texture is made, on the device there is or the first one that comes; the frame that shows it is
	 * the caller's (`draw`). An overtaken load resolves without drawing anything.
	 */
	showStill(img: Still, bytes: Blob, current: () => boolean): Promise<void> {
		return new Promise<void>((uploaded, failed) => {
			const source: Source = { kind: 'still', img, bytes, current, uploaded, failed };
			const seq = this.#replace(source);
			if (this.#on) void this.#upload(source, seq);
		});
	}

	async #upload(source: Extract<Source, { kind: 'still' }>, seq: number): Promise<void> {
		const on = this.#on;
		if (!on) return;
		const { img, bytes } = source;
		const { root, device } = on.gpu;
		const { width, height } = stillSize(img);
		const drawn = drawnSize(width, height, device.limits.maxTextureDimension2D, pictureBound);
		const smaller = drawn.width !== width || drawn.height !== height;
		// Overtaken: another source shown here, or the holder's load overtaken before its next one reached the stage.
		const overtaken = (): boolean => seq !== this.#seq || !source.current();
		// Still worth finishing: not overtaken, and the device it began on still the stage's (a loss's restore uploads again).
		const live = (): boolean => !overtaken() && this.#on === on;
		const stop = (): void => {
			if (seq === this.#seq && overtaken()) settle(source);
		};
		let bitmap: ImageBitmap;
		try {
			const began = perfWorkBegan();
			const options: ImageBitmapOptions = smaller
				? {
						resizeWidth: drawn.width,
						resizeHeight: drawn.height,
						resizeQuality: 'high',
						premultiplyAlpha: 'none',
					}
				: { premultiplyAlpha: 'none' };
			// A raster is decoded from its bytes in the decoder's worker. Chromium decodes no SVG from a Blob, so an SVG is
			// rasterized from the `<img>` on the main thread (a vector picture: its cost is its drawing, not its size).
			bitmap =
				bytes.type === 'image/svg+xml'
					? await createImageBitmap(img, options)
					: await this.#decoder.decode({ bytes, options }, live);
			perfWorked('imageDecodes', began);
		} catch (error) {
			if (error instanceof DecodeDropped || !live()) stop();
			else {
				source.uploaded = null;
				source.failed(
					new Error(
						`the picture (${width} × ${height}) could not be decoded at ${drawn.width} × ${drawn.height}: ${String(error)}`,
						{ cause: error },
					),
				);
			}
			return;
		}
		const levels = mipLevels(drawn.width, drawn.height);
		const texture = pictureTexture(root, drawn.width, drawn.height, levels);
		const drop = (): void => {
			bitmap.close();
			texture.destroy();
			stop();
		};
		// In bands of rows, each its own task: one copy of a whole page held the main thread for as long as the copy took
		// (measured 2026-12-10 on the GB10, headless Chromium 159: 144 ms for 10000 × 14000), and a band of `BAND_BYTES`
		// took at most 13.2 ms (16384 rows wide) and 6.1 ms (10000 wide).
		const rows = Math.max(1, Math.floor(BAND_BYTES / (drawn.width * 4)));
		for (let y = 0; y < drawn.height; y += rows) {
			if (!live()) return drop();
			const band: [number, number] = [drawn.width, Math.min(rows, drawn.height - y)];
			this.#surface.uploading(() =>
				texture.write(bitmap, {
					sourceOrigin: [0, y],
					sourceSize: band,
					origin: [0, y],
					size: band,
				}),
			);
			await nextTask();
		}
		bitmap.close();
		if (!live()) return drop();
		if (levels > 1) this.#surface.uploading(() => texture.generateMipmaps());
		// Drawn once the GPU has made it: a frame drawn before then waits, on the main thread, for the copy and the
		// mipmaps to finish in the GPU process (measured 2026-12-10 on the GB10: 416 ms for a 10000 × 14000 page and 606
		// ms for one drawn at 16384 × 11468), while until then the picture before it stays on screen.
		await device.queue.onSubmittedWorkDone();
		if (!live()) {
			texture.destroy();
			stop();
			return;
		}
		this.#holdTexture(on, texture, {
			width,
			height,
			drawnWidth: drawn.width,
			drawnHeight: drawn.height,
		});
		const resolve = source.uploaded;
		source.uploaded = null;
		// A first upload is the load's, which draws it; one after a loss is drawn here.
		if (resolve) resolve();
		else this.#surface.requestFrame();
	}

	/** Make `next` the source, and answer its number: a still it replaces whose load is still waiting resolves without
	 *  being drawn, and its upload, wherever it is, finds itself overtaken. */
	#replace(next: Source | null): number {
		const was = this.#source;
		if (was?.kind === 'still') settle(was);
		this.#source = next;
		return ++this.#seq;
	}

	/** Make `texture` the picture's, releasing the one it replaces, and say the sizes when they changed. */
	#holdTexture(on: OnDevice, texture: PictureTexture | null, size: PictureSize | null): void {
		on.texture?.destroy();
		on.texture = texture;
		on.drawing = texture
			? pipelinesOf(on.gpu, program).with(
					on.gpu.root.createBindGroup(pictureLayout, {
						view: on.gpu.view,
						pv: on.gpu.picture,
						adj: on.adjust,
						tex: texture.createView(d.texture2d(d.f32)),
						smp: on.sampler,
					}),
				)
			: null;
		const was = this.#sized;
		this.#sized = size;
		if (
			size &&
			(was === null ||
				was.width !== size.width ||
				was.height !== size.height ||
				was.drawnWidth !== size.drawnWidth ||
				was.drawnHeight !== size.drawnHeight)
		)
			this.onSized?.(size);
	}

	/** Show `video`'s frames as the picture: each is copied into the stage's texture by `copyVideoFrame`. A device that
	 *  comes later (the first, or one after a loss) holds none of them: `ready` tells the holder, which shows the one the
	 *  element stands at. */
	attachVideo(video: HTMLVideoElement, ready: () => void): void {
		this.#replace({ kind: 'video', video, ready });
		if (this.#on) this.#holdTexture(this.#on, null, null);
	}

	/**
	 * Copy the video's current frame into the picture's texture (made, or made again at a new frame size, here): its
	 * size, or null when there is nothing to copy (no device, no video, or no frame of a size yet), and the frame shown
	 * last stays. Called by the frame that draws it, so the copy is that frame's upload.
	 *
	 * An element can say it has a frame before the browser can hand it over (`readyState` moves on the page's thread, the
	 * frame comes on the decoder's), and the copy is then refused. That is no frame yet: the element presents it a moment
	 * later (`requestVideoFrameCallback`), which copies it.
	 */
	copyVideoFrame(): { width: number; height: number } | null {
		const on = this.#on;
		const source = this.#source;
		if (!on || source?.kind !== 'video' || !hasFrame(source.video)) return null;
		const { video } = source;
		const width = video.videoWidth;
		const height = video.videoHeight;
		const limit = on.gpu.device.limits.maxTextureDimension2D;
		if (width > limit || height > limit) {
			this.onFailed?.(
				`the video's frames are ${width} × ${height}, larger than this GPU's ${limit} a side`,
			);
			return null;
		}
		const fits = this.#sized?.drawnWidth === width && this.#sized.drawnHeight === height;
		const held = fits ? on.texture : null;
		const texture = held ?? pictureTexture(on.gpu.root, width, height, 1);
		try {
			texture.write(video);
		} catch (err) {
			if (!held) texture.destroy();
			if (err instanceof DOMException && err.name === 'OperationError') return null;
			throw err;
		}
		if (!held)
			this.#holdTexture(on, texture, { width, height, drawnWidth: width, drawnHeight: height });
		return { width, height };
	}

	/** Show a film's decoded frames as the picture, each `width` × `height`: drawn from the slots its holder makes
	 *  (`frameSlot`) and shows (`showFrameSlot`), the holder told of the device by `events`. Nothing is drawn until a
	 *  slot is shown. The function returned lets the film go: no frame of it is drawn after. */
	attachFrames(width: number, height: number, events: FrameEvents): () => void {
		const source: Source = { kind: 'frames', width, height, shown: null, events };
		this.#replace(source);
		const size = { width, height, drawnWidth: width, drawnHeight: height };
		if (this.#on) {
			this.#holdTexture(this.#on, null, size);
			events.ready();
		} else {
			this.#sized = size;
			this.onSized?.(size);
		}
		return () => {
			if (this.#source !== source) return;
			source.shown = null;
			if (this.#on) this.#on.drawing = null;
		};
	}

	/** The longest side a frame's texture may have on the stage's device, or null while there is none: a film whose
	 *  frames are larger is refused by its holder before anything is decoded. */
	frameLimit(): number | null {
		return this.#on?.gpu.device.limits.maxTextureDimension2D ?? null;
	}

	/** A new slot for one of the film's frames on the stage's device, or null while there is none. Its holder has
	 *  checked the frames' size against `frameLimit`. */
	frameSlot(): FrameSlot | null {
		const on = this.#on;
		const source = this.#source;
		if (!on || source?.kind !== 'frames') return null;
		return { texture: pictureTexture(on.gpu.root, source.width, source.height, 1) };
	}

	/** Let `slot` go: its texture. */
	freeFrameSlot(slot: FrameSlot): void {
		slot.texture.destroy();
	}

	/** Copy a decoded frame into `slot`, the one copy each frame is given (`copyExternalImageToTexture`, which converts
	 *  it to RGBA); the caller closes the frame once it returns. */
	writeFrameSlot(slot: FrameSlot, frame: VideoFrame): void {
		// A `VideoFrame` copies as its display size, the size the file declares; TypeGPU's write takes a frame's size
		// from its coded size, which a decoder may pad (measured: Chromium 159's VP9 decoder codes a 320 × 180 WebM at
		// 384 × 180, visible and displayed at 320 × 180). The copy names the display size.
		this.#surface.uploading(() =>
			slot.texture.write(frame, { sourceSize: [frame.displayWidth, frame.displayHeight] }),
		);
	}

	/** Draw `slot` as the picture from the next frame on: a bind group the first time a slot is shown, a lookup after.
	 *  A slot made on a device since lost draws nothing. */
	showFrameSlot(slot: FrameSlot): void {
		const on = this.#on;
		const source = this.#source;
		if (!on || source?.kind !== 'frames') return;
		let drawing = on.slots.get(slot);
		if (!drawing) {
			drawing = pipelinesOf(on.gpu, program).with(
				on.gpu.root.createBindGroup(pictureLayout, {
					view: on.gpu.view,
					pv: on.gpu.picture,
					adj: on.adjust,
					tex: slot.texture.createView(d.texture2d(d.f32)),
					smp: on.sampler,
				}),
			);
			on.slots.set(slot, drawing);
		}
		source.shown = slot;
		on.drawing = drawing;
	}

	/** Take the picture away: nothing is drawn under the layers until another is shown. */
	clear(): void {
		this.#replace(null);
		if (this.#on) this.#holdTexture(this.#on, null, null);
	}

	/** Where the picture is: image units to the canvas's CSS pixels (`PictureView`), and its size in image units. */
	setView(
		axisX: [number, number],
		axisY: [number, number],
		origin: [number, number],
		size: [number, number],
	): void {
		this.#view = { axisX, axisY, origin, size };
		this.#writeView();
	}

	#writeView(): void {
		const v = this.#view;
		this.#on?.gpu.picture.write({
			axisX: d.vec2f(v.axisX[0] ?? 1, v.axisX[1] ?? 0),
			axisY: d.vec2f(v.axisY[0] ?? 0, v.axisY[1] ?? 1),
			origin: d.vec2f(v.origin[0] ?? 0, v.origin[1] ?? 0),
			size: d.vec2f(v.size[0] ?? 1, v.size[1] ?? 1),
		});
	}

	/** The sliders, each 1 for the picture as it is: one uniform written. */
	setAdjust(brightness: number, contrast: number, saturation: number): void {
		this.#adjust = { brightness, contrast, saturation };
		this.#writeAdjust();
	}

	#writeAdjust(): void {
		this.#on?.adjust.write(this.#adjust);
	}

	/** The canvas's size in CSS pixels, set before the next draw; drawn at its own window's ratio (`Surface.ratio`). */
	resize(width: number, height: number): void {
		this.#size = { width, height };
	}

	/** Ask for the app's device again after a refusal (`Surface.retry`): the stage is set up on the one that comes. */
	retry(): void {
		this.#surface.retry();
	}

	/** The canvas's size in CSS pixels, as `resize` last set it. */
	get viewSize(): { readonly width: number; readonly height: number } {
		return this.#size;
	}

	/** Add `layer` over the picture and every layer added before it; the function returned takes it off. */
	addLayer(layer: StageLayer): () => void {
		this.#layers.push(layer);
		if (this.#on) layer.ready?.(this.#on.gpu);
		return () => {
			const at = this.#layers.indexOf(layer);
			if (at >= 0) this.#layers.splice(at, 1);
		};
	}

	/** Draw at the next animation frame (a layer that changed alone). */
	requestDraw(): void {
		if (this.#drawingAfter) return;
		this.#surface.requestFrame();
	}

	/** Whether `drawAfter`'s work is running: a frame it asks for is the one drawn when it returns. */
	#drawingAfter = false;

	/** Run `work` (a layer brought to a video frame's time), then draw: ONE frame holds the picture and everything `work`
	 *  changed, a frame `work` asked for being this one rather than another at the next animation frame. */
	drawAfter(work: () => void): void {
		this.#drawingAfter = true;
		try {
			work();
		} finally {
			this.#drawingAfter = false;
		}
		this.draw();
	}

	/** One frame: the canvas cleared, the picture and every layer's `record` in one pass, submitted. The frame the caller
	 *  began is ended here. */
	draw(): void {
		const on = this.#on;
		const meter = this.#meter;
		if (on) {
			const { width, height } = this.#size;
			this.#surface.resize(width, height, this.#surface.ratio);
			const drawing = on.drawing;
			meter?.count('picture', drawing ? 1 : 0);
			this.#surface.render(CLEAR, (pass) => {
				if (drawing) drawing.with(pass).draw(6);
				for (const layer of this.#layers) layer.record?.(pass);
			});
		}
		// The frame its caller began ends here when there was nothing to draw it on.
		meter?.settle();
	}

	/** Give the canvas back, with the picture's texture and uniforms; the device stays the app's. */
	close(): void {
		this.#replace(null);
		const on = this.#on;
		this.#on = null;
		if (on) {
			on.texture?.destroy();
			on.adjust.buffer.destroy();
			on.gpu.picture.buffer.destroy();
		}
		this.#layers.length = 0;
		this.#decoder.close();
		this.#surface.close();
	}
}
