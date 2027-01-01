import type { FrameMeter } from '#lib/gpu/frame.ts';
import type { FlatPicture } from '#lib/viewer/flat-picture.ts';
import { Motion } from '#lib/viewer/motion.ts';
import { isWithin, movedOn, settled, zoomedAt, type Stage, type View } from '#lib/viewer/view.ts';
import type { FrameEvents, PictureStage as GpuPicture } from './picture.ts';
import { bytesIn, stillOf, stillSize, type Still } from './still.ts';

/** The picture this view places: the GPU's, or the 2D stand-in where there is no WebGPU. */
type PictureStage = GpuPicture | FlatPicture;

/** The nearest and the farthest zoom: a picture that is fitted smaller than that can be made half as large still. */
const NEAREST = 50;
const FARTHEST = 0.05;
/** How much nearer a turn of the wheel by one brings the picture: a notch of a mouse is 100 to 120. */
const WHEEL = 0.0015;
/** More than that at once is a notch, or a wheel that is spun, and is eased; a trackpad is followed as it is. */
const NOTCH = 40;
const MOST_NOTCH = 150;
/** What a pointer did in the last so many milliseconds is how fast it is, and one that rested as long throws nothing. */
const THROW_MS = 90;
const REST_MS = 40;
/** The slowest throw, in CSS pixels a millisecond. */
const SLOWEST = 0.15;

/** The part of the picture the view shows, in image pixels. */
export interface ViewportBounds {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** The picture's bytes at `url`. A refusal is said in the server's own words (its status and `detail`), and a
 *  request that never got an answer says so plainly rather than inventing a cause. */
async function fetchPicture(url: string): Promise<Blob> {
	if (url.startsWith('data:')) return bytesIn(url);
	let res: Response;
	try {
		res = await fetch(url);
	} catch {
		throw new Error(`Failed to load image: ${url}`);
	}
	if (!res.ok) {
		const body = (await res.json().catch(() => null)) as { detail?: unknown } | null;
		const detail = typeof body?.detail === 'string' ? body.detail : res.statusText;
		throw new Error(`${res.status} ${detail} — ${url}`);
	}
	return res.blob();
}

/**
 * The image stage's view and its gestures: the picture (`picture.ts`, the workbench's own renderer on the app's device)
 * loaded, fitted to the view, zoomed and panned; and the plain element over it that takes the pointer (`pointerTarget`).
 * It knows nothing of what is drawn over the picture; a layer that
 * draws in image space reads the view through `onViewportChange`, and draws in the picture stage's one pass
 * (`PictureStage.draw`).
 */
export class ImageView {
	readonly #target: HTMLElement;
	readonly picture: PictureStage;
	private dragging = false;
	private lastX = 0;
	private lastY = 0;
	/** Pointer id captured for the active pan drag, or null when not panning */
	private panPointerId: number | null = null;
	/** The touch points down on the canvas, for a two-finger pinch. */
	private touches = new Map<number, { x: number; y: number }>();
	/** How far the two touch points were from each other at the pinch's last step, and the middle between them. */
	private pinch: { spread: number; x: number; y: number } | null = null;
	/** Where the pointer that pans was last, and when: how fast it is when it lets go. */
	private moves: { time: number; x: number; y: number }[] = [];
	readonly #motion = new Motion(this);
	/** The last press caught a page that was rolling out: it is no click on what lies under it. */
	hasCaught = false;
	/** Whether a picture or a video's frame is shown. */
	private shown = false;

	zoom = 1;
	panX = 0;
	panY = 0;
	imageWidth = 0;
	imageHeight = 0;
	/** The loaded still image (null for video-frame backdrops) — the pixel source the
	 *  magnetic tool reads for corner detection. */
	private _imageElement: Still | null = null;

	onViewportChange?: (bounds: ViewportBounds) => void;
	/** The performance readout's meter (`#lib/gpu/frame.ts`): a redraw of the stage is timed from its top. Null while the
	 *  readout is off, which adds nothing. */
	meter: FrameMeter | null = null;
	/** Called with the canvas's size each time the picture is fitted to it. */
	onFit?: (width: number, height: number) => void;
	canPan?: () => boolean;

	constructor(target: HTMLElement, picture: PictureStage) {
		this.#target = target;
		this.picture = picture;
		this.setupEvents();
	}

	/** Counts the loads begun: a load that a later one overtook while its picture was in flight is dropped. */
	private loadSeq = 0;

	/** Load the picture at `url` and show it, fitted: resolves once it is drawn. Its size is read from the loaded `<img>`
	 *  before any texture is made (`PictureStage.showStill`). */
	async load(url: string): Promise<void> {
		const seq = ++this.loadSeq;
		// The bytes are fetched, not handed to an `<img>` by URL: the picture's texture is decoded from them by
		// `createImageBitmap` off the main thread (`picture.ts`), and the `<img>` (its size, and the magnetic tool's
		// pixel source) reads the same bytes, so the picture is downloaded once.
		const bytes = await fetchPicture(url);
		if (seq !== this.loadSeq) return;
		const img = await stillOf(bytes);
		// The server answered, so a failure here is the decode: the bytes are not a picture the browser reads.
		// Naming the content type makes that actionable (an HTML error page and a truncated TIFF both fail
		// here, and they need different fixes).
		// An address that holds the picture itself is not said: it is as long as the picture.
		if (!img)
			throw new Error(
				`image could not be decoded (server sent ${bytes.type || 'no content-type'}): ${url.replace(/^(data:[^,]*),.*$/s, '$1')}`,
			);
		if (seq !== this.loadSeq) return;
		this.stopVideo();
		await this.picture.showStill(img, bytes, () => seq === this.loadSeq);
		if (seq !== this.loadSeq) return;
		this.shown = true;
		const { width, height } = stillSize(img);
		this.imageWidth = width;
		this.imageHeight = height;
		this._imageElement = img;
		this.fitToViewport();
	}

	/** Stop following a video's own events (`attachVideo`). */
	private stopVideo(): void {
		this.stopFrameEvents?.();
		this.stopFrameEvents = null;
		this.video = null;
	}

	/** The loaded still image, or null when the backdrop is a video frame. */
	get imageElement(): Still | null {
		return this._imageElement;
	}

	/** The video drawn as the picture, when the stage shows one. */
	private video: HTMLVideoElement | null = null;

	/** Stops the element's events that show its first frame (`attachVideo`). */
	private stopFrameEvents: (() => void) | null = null;

	/**
	 * Show a video as the picture: each frame it presents is copied into the picture's texture
	 * (`PictureStage.copyVideoFrame`), so zoom, pan, the sliders and every layer over the stage work on the frame as on a
	 * still. The element is the holder's and outlives this stage (a new link to the same video, a stage mounted again):
	 * nothing here pauses or empties it. The stage draws on demand: the holder calls `showVideoFrame` for each frame it
	 * presents (`requestVideoFrameCallback`) and after each seek. Resolves once the element's metadata is read.
	 *
	 * Nothing is drawn until the element has a frame of its own size: an element with no current frame (metadata only,
	 * between sources, or no video track) is a copy the GPU refuses. Its first frame is shown from the holder's call,
	 * from the element's own `loadeddata` and `resize`, or once there is a GPU device to show it on.
	 */
	async attachVideo(video: HTMLVideoElement): Promise<void> {
		const seq = ++this.loadSeq;
		if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
			await new Promise<void>((resolve, reject) => {
				const done = () => {
					video.removeEventListener('loadedmetadata', done);
					video.removeEventListener('error', fail);
					resolve();
				};
				const fail = () => {
					video.removeEventListener('loadedmetadata', done);
					video.removeEventListener('error', fail);
					reject(
						new Error(
							`the video could not be read (${video.error?.message || `code ${video.error?.code ?? '?'}`})`,
						),
					);
				};
				video.addEventListener('loadedmetadata', done);
				video.addEventListener('error', fail);
			});
		}
		if (seq !== this.loadSeq) return;
		const show = (): void => this.showVideoFrame();
		this.stopVideo();
		this.picture.attachVideo(video, show);
		this.shown = false;
		this.video = video;
		this.imageWidth = video.videoWidth;
		this.imageHeight = video.videoHeight;
		this._imageElement = null; // a video frame: the corner tools' still-image source does not apply
		video.addEventListener('loadeddata', show);
		video.addEventListener('resize', show);
		this.stopFrameEvents = () => {
			video.removeEventListener('loadeddata', show);
			video.removeEventListener('resize', show);
		};
		this.showVideoFrame();
	}

	/**
	 * Show a film's decoded frames as the picture, each `width` × `height` (`PictureStage.attachFrames`), the holder told
	 * of the device by `events`: it draws each one through `showFrame` once it has chosen its slot
	 * (`picture.showFrameSlot`). The function returned lets the film go.
	 */
	attachFrames(width: number, height: number, events: FrameEvents): () => void {
		++this.loadSeq;
		this.stopVideo();
		const detach = this.picture.attachFrames(width, height, events);
		this.shown = true;
		this.imageWidth = width;
		this.imageHeight = height;
		this._imageElement = null;
		if (!this.viewMoved) this.fit();
		this.placeView();
		return detach;
	}

	/**
	 * Draw the stage with the film's frame its holder chose, `over` (the shapes at that frame's time) run first, so ONE
	 * frame of the stage holds the frame and everything `over` changed (as `showVideoFrame`).
	 */
	showFrame(over?: () => void): void {
		this.meter?.begin();
		this.placeView();
		this.picture.drawAfter(() => over?.());
	}

	/**
	 * Copy the video's current frame into the picture's texture and draw the stage; nothing while the element has no
	 * frame, and the frame shown last stays.
	 *
	 * `over` is what the holder draws over the frame at that frame's time (a labeling layer's shapes at the playhead).
	 * It runs after the copy and before the stage is drawn, so ONE frame of the stage holds the frame and everything it
	 * changed: a frame a layer asks for while it runs is that one (`PictureStage.drawAfter`).
	 */
	showVideoFrame(over?: () => void): void {
		const meter = this.meter;
		meter?.begin();
		const copied = this.video ? this.picture.copyVideoFrame() : null;
		if (!copied) {
			meter?.abandon();
			over?.();
			return;
		}
		if (copied.width !== this.imageWidth || copied.height !== this.imageHeight || !this.shown) {
			this.imageWidth = copied.width;
			this.imageHeight = copied.height;
			this.shown = true;
			if (!this.viewMoved) this.fit();
		}
		this.placeView();
		this.picture.drawAfter(() => over?.());
	}

	/** True once the person zoomed or panned away from the fit: a resize then keeps their view instead of refitting. */
	viewMoved = false;

	/** The margin, in CSS pixels, a fitted picture keeps from each edge of the view. */
	fitPadding = 0;
	/** So much more is kept from the lower edge, for the buttons that float there. */
	foot = 0;

	/** The stage as it is now, the picture on it, and what that keeps clear of when it is fitted. */
	get stage(): Stage {
		const { width, height } = this.picture.viewSize;
		return {
			width,
			height,
			page: { width: this.imageWidth, height: this.imageHeight },
			pad: Math.min(this.fitPadding, width / 4, height / 4),
			foot: Math.min(this.foot, height / 4),
		};
	}

	fitToViewport(): void {
		if (!this.shown) return;
		this.fit();
		this.applyTransform();
	}

	/** The stage has another size: a picture that has room on it is fitted anew, and any other keeps its zoom. */
	resized(): void {
		const to = this.goal;
		this.#motion.stop();
		if (!this.viewMoved || isWithin(to, this.stage)) return this.fitToViewport();
		this.place(settled(to, this.stage));
	}

	/** The view of the picture whole, in the middle. */
	private get fitted(): View {
		const { width: vw, height: vh, pad, foot = 0 } = this.stage;
		const width = vw - 2 * pad;
		const height = vh - 2 * pad - foot;
		const zoom = Math.min(width / this.imageWidth, height / this.imageHeight);
		return {
			zoom,
			panX: pad + (width - this.imageWidth * zoom) / 2,
			panY: pad + (height - this.imageHeight * zoom) / 2,
		};
	}

	/** Fit the picture to the view, drawing nothing: the caller draws. */
	private fit(): void {
		this.#motion.stop();
		this.viewMoved = false;
		Object.assign(this, this.fitted);
		this.onFit?.(this.stage.width, this.stage.height);
	}

	get now(): View {
		return { zoom: this.zoom, panX: this.panX, panY: this.panY };
	}

	/** Where the view is going, and where it is when it goes nowhere. */
	get goal(): View {
		return this.#motion.goal;
	}

	/** Put the view there, and draw it. */
	place(view: View): void {
		Object.assign(this, view);
		this.applyTransform();
	}

	/** Show another part of the picture: it is flown to. */
	flyTo(view: View): void {
		this.viewMoved = true;
		this.#motion.fly(view);
	}

	/** A step that a person makes: it is eased. */
	private stepTo(view: View): void {
		this.viewMoved = true;
		this.#motion.ease(view);
	}

	/** A person moves it from afar, by a small picture of it. */
	steer(view: View): void {
		this.viewMoved = true;
		this.#motion.steer(view);
	}

	/** What a person holds in their hand is where the hand is. */
	private hold(view: View): void {
		this.viewMoved = true;
		this.#motion.stop();
		this.place(view);
	}

	getViewportBounds(): ViewportBounds {
		const vw = this.picture.viewSize.width;
		const vh = this.picture.viewSize.height;
		return {
			x: -this.panX / this.zoom,
			y: -this.panY / this.zoom,
			width: vw / this.zoom,
			height: vh / this.zoom,
		};
	}

	destroy(): void {
		this.#motion.stop();
		this.removeEvents();
		this.stopVideo();
	}

	/** Put the view on the picture, and tell the layers. */
	private placeView(): void {
		this.picture.setView(
			[this.zoom, 0],
			[0, this.zoom],
			[this.panX, this.panY],
			[Math.max(1, this.imageWidth), Math.max(1, this.imageHeight)],
		);
		this.onViewportChange?.(this.getViewportBounds());
	}

	/** Draw the stage at the view as it is now: one frame, the picture and its layers in one pass. */
	private applyTransform(): void {
		this.meter?.begin();
		this.placeView();
		this.picture.draw();
	}

	/** Draw the stage again with no change to the view (its canvas resized, or the view set by hand). */
	redraw(): void {
		this.applyTransform();
	}

	/** The element that takes the pointer over the stage: the gestures here, and a layer's tools (`ToolView`). */
	get pointerTarget(): HTMLElement {
		return this.#target;
	}

	private setupEvents(): void {
		this.#target.addEventListener('wheel', this.onWheel, { passive: false });
		this.#target.addEventListener('pointerdown', this.onPointerDown);
		this.#target.addEventListener('pointermove', this.onPointerMove);
		this.#target.addEventListener('pointerup', this.onPointerUp);
		this.#target.addEventListener('pointercancel', this.onPointerUp);
		// The pinch and the pan are the canvas's own: the browser does not scroll or zoom the page under them.
		this.#target.style.touchAction = 'none';
		// No pointerleave→up shortcut: pointer capture keeps the pan alive
		// even when the cursor leaves the canvas mid-gesture.
		this.#target.addEventListener('dblclick', this.onDoubleClick);
	}

	private removeEvents(): void {
		this.#target.removeEventListener('wheel', this.onWheel);
		this.#target.removeEventListener('pointerdown', this.onPointerDown);
		this.#target.removeEventListener('pointermove', this.onPointerMove);
		this.#target.removeEventListener('pointerup', this.onPointerUp);
		this.#target.removeEventListener('pointercancel', this.onPointerUp);
		this.#target.removeEventListener('dblclick', this.onDoubleClick);
	}

	/** The view `factor` times as near, as far as that goes, with what lies at `x`, `y` of the stage staying there. */
	private nearer(from: View, x: number, y: number, factor: number): View {
		const farthest = Math.min(FARTHEST, this.fitted.zoom / 2);
		return zoomedAt(from, Math.max(farthest, Math.min(NEAREST, from.zoom * factor)), { x, y });
	}

	/** A zoom by button or key goes to the middle of the stage. */
	private nearerInTheMiddle(factor: number): View {
		const { width, height } = this.stage;
		return this.nearer(this.goal, width / 2, height / 2, factor);
	}

	private onWheel = (e: WheelEvent): void => {
		e.preventDefault();
		this.meter?.request(e.timeStamp);

		const rect = this.#target.getBoundingClientRect();
		const mx = e.clientX - rect.left;
		const my = e.clientY - rect.top;
		// In pixels in every browser, as long as nothing here asks for `deltaMode`: Firefox then gives lines.
		const { deltaX, deltaY } = e;
		const isNotch = Math.max(Math.abs(deltaX), Math.abs(deltaY)) >= NOTCH;

		const to = (from: View): View => {
			// Two fingers on a trackpad that move across, or a wheel with the shift key held.
			if (!e.ctrlKey && Math.abs(deltaX) > Math.abs(deltaY) * 0.5)
				return movedOn(from, { x: -deltaX, y: -deltaY });
			// Two fingers that spread: browsers give them as a wheel with this key, and as much of it as follows them.
			if (e.ctrlKey && !isNotch) return this.nearer(from, mx, my, Math.exp(-deltaY / 100));
			const turned = Math.max(-MOST_NOTCH, Math.min(MOST_NOTCH, deltaY));
			return this.nearer(from, mx, my, Math.exp(-turned * WHEEL));
		};
		if (isNotch) this.stepTo(to(this.goal));
		else this.hold(to(this.now));
	};

	private onPointerDown = (e: PointerEvent): void => {
		this.hasCaught = this.#motion.isRolling;
		this.#motion.stop();
		if (this.canPan && !this.canPan()) return;
		if (e.pointerType === 'touch') {
			this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
			if (this.touches.size === 2) {
				this.pinch = this.touched();
				return;
			}
		}
		this.dragging = true;
		this.moves = [];
		this.lastX = e.clientX;
		this.lastY = e.clientY;
		this.#target.style.cursor = 'grabbing';
		// Capture so the pan survives the cursor leaving the canvas mid-drag
		this.panPointerId = e.pointerId;
		this.#target.setPointerCapture(e.pointerId);
	};

	private onPointerMove = (e: PointerEvent): void => {
		if (this.touches.has(e.pointerId)) {
			this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
			const now = this.touched();
			if (now) {
				const was = this.pinch;
				if (was && was.spread > 0 && now.spread > 0) {
					const nearer = this.nearer(this.now, was.x, was.y, now.spread / was.spread);
					// The page goes along with the fingers, too.
					this.hold(movedOn(nearer, { x: now.x - was.x, y: now.y - was.y }));
				}
				this.pinch = now;
				return;
			}
		}
		if (!this.dragging) return;

		this.meter?.request(e.timeStamp);
		const by = { x: e.clientX - this.lastX, y: e.clientY - this.lastY };
		this.lastX = e.clientX;
		this.lastY = e.clientY;
		this.moves = this.moves.filter(({ time }) => e.timeStamp - time < THROW_MS);
		this.moves.push({ time: e.timeStamp, x: e.clientX, y: e.clientY });
		this.hold(movedOn(this.now, by));
	};

	private onPointerUp = (e: PointerEvent): void => {
		this.touches.delete(e.pointerId);
		if (this.touches.size < 2) this.pinch = null;
		const left = [...this.touches.values()][0];
		if (left && this.touches.size === 1) {
			// The finger still down carries the pan on from where it is, not from where the pinch began.
			this.lastX = left.x;
			this.lastY = left.y;
			this.moves = [];
			return;
		}
		if (this.dragging) {
			this.dragging = false;
			// The pan was the person's to make when it began, so the hand that offers it again is shown.
			this.#target.style.cursor = 'grab';
			if (e.type === 'pointerup') this.letRoll(e.timeStamp);
		}
		if (this.panPointerId !== null) {
			this.#target.releasePointerCapture(this.panPointerId);
			this.panPointerId = null;
		}
	};

	/** A page that was moving when it was let go of goes on, slower and slower. */
	private letRoll(time: number): void {
		const [first, last] = [this.moves[0], this.moves.at(-1)];
		if (!first || !last || time - last.time > REST_MS) return;
		const takes = last.time - first.time;
		if (takes <= 0) return;
		const speed = { x: (last.x - first.x) / takes, y: (last.y - first.y) / takes };
		if (Math.hypot(speed.x, speed.y) >= SLOWEST) this.#motion.roll(speed);
	}

	/** The two touch points: how far they are from each other, and the middle between them on the stage. */
	private touched(): { spread: number; x: number; y: number } | null {
		const [a, b] = [...this.touches.values()];
		if (!a || !b) return null;
		const { left, top } = this.#target.getBoundingClientRect();
		return {
			spread: Math.hypot(a.x - b.x, a.y - b.y),
			x: (a.x + b.x) / 2 - left,
			y: (a.y + b.y) / 2 - top,
		};
	}

	private onDoubleClick = (): void => {
		// Double-click intentionally does nothing — use the zoom controls to reset view
	};

	/** The sliders, each 1 for the picture as it is: one uniform written and the stage's pass drawn. */
	setImageAdjustments(brightness: number, contrast: number, saturation: number): void {
		this.picture.setAdjust(brightness, contrast, saturation);
		this.meter?.begin();
		this.picture.draw();
	}

	/** Whether the picture is larger than the view, so there is somewhere to pan to. */
	get overflows(): boolean {
		return (
			this.imageWidth * this.zoom > this.picture.viewSize.width + 1 ||
			this.imageHeight * this.zoom > this.picture.viewSize.height + 1
		);
	}

	/** Image pixels per CSS pixel: 1 shows the picture at its own size. */
	get scale(): number {
		return this.zoom;
	}

	/** Show the picture at its own size (one image pixel per CSS pixel), centred on the view's middle. */
	actualSize(): void {
		if (this.shown && this.zoom > 0) this.flyTo(this.nearerInTheMiddle(1 / this.goal.zoom));
	}

	/** Programmatic reset — callable from UI regardless of tool */
	resetView(): void {
		if (!this.shown) return;
		this.viewMoved = false;
		this.onFit?.(this.stage.width, this.stage.height);
		this.#motion.fly(this.fitted);
	}

	/** Zoom in by a fixed step, centered on canvas */
	zoomIn(): void {
		this.stepTo(this.nearerInTheMiddle(1.25));
	}

	/** Zoom out by a fixed step, centered on canvas */
	zoomOut(): void {
		this.stepTo(this.nearerInTheMiddle(0.8));
	}

	/** Move the view by `dx`, `dy` screen pixels: the pan tool's keyboard step. */
	panBy(dx: number, dy: number): void {
		this.stepTo(movedOn(this.goal, { x: dx, y: dy }));
	}
}
