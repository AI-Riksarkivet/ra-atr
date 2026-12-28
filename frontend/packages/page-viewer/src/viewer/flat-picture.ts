/**
 * The page's picture on a 2D canvas, for a browser that has no WebGPU: what `picture.ts` is on the GPU, as far as a
 * still page needs it. The line models run without a graphics card, so the page must show without one too. The stage's
 * gestures, zoom controls and fitting (`ImageView.ts`, `ImageStage.svelte`) drive either.
 *
 * Two canvases: the picture's, which the sliders filter as a whole, and one over it for what is drawn over the picture,
 * which keeps its colours.
 */
import { Halves } from '#lib/media/image/halves.ts';
import type { PictureSize } from '#lib/media/image/picture.ts';
import { stillSize, type Still } from '#lib/media/image/still.ts';
import type { View } from './view.ts';

/** Draws over the picture: the context is in CSS pixels, the page placed on it by `view`. */
export type Painter = (context: CanvasRenderingContext2D, view: View) => void;

const STILLS_ONLY = 'only still pictures are drawn without WebGPU';

/** As the GPU's stage (`surface.ts` `MAX_CANVAS_RATIO`): past it a page costs more to draw and looks the same. */
const MAX_RATIO = 1.5;

/** How many pixels a canvas has for one of the page's, each way. */
const pixelRatio = (): number => Math.min(MAX_RATIO, window.devicePixelRatio || 1);

/** How a picture is shown. */
export interface Adjust {
	brightness: number;
	contrast: number;
	saturation: number;
}

/** The picture's sliders, 1 for the picture as it is. */
export const AS_IT_IS: Readonly<Adjust> = { brightness: 1, contrast: 1, saturation: 1 };

/** The CSS filter that shows a picture so; '' for as it is. */
export const cssFilter = ({ brightness, contrast, saturation }: Adjust): string =>
	brightness === 1 && contrast === 1 && saturation === 1
		? ''
		: `brightness(${brightness}) contrast(${contrast}) saturate(${saturation})`;

export class FlatPicture {
	onSized?: (size: PictureSize) => void;
	/** Never called: a still that does not load is `ImageView`'s to say. */
	onFailed?: (message: string) => void;
	readonly #canvas: HTMLCanvasElement;
	readonly #over: HTMLCanvasElement;
	readonly #painters: Painter[] = [];
	#image: { size: { width: number; height: number }; halves: Halves } | null = null;
	#size = { width: 1, height: 1 };
	#view: View = { zoom: 1, panX: 0, panY: 0 };
	#frame = 0;
	readonly #closed = new AbortController();

	constructor(canvas: HTMLCanvasElement) {
		this.#canvas = canvas;
		this.#over = canvas.cloneNode() as HTMLCanvasElement;
		this.#over.removeAttribute('data-testid');
		canvas.after(this.#over);
		// A browser whose graphics process ends empties its canvases, and says when they can be drawn on again.
		const { signal } = this.#closed;
		for (const each of [this.#canvas, this.#over])
			each.addEventListener('contextrestored', () => this.requestDraw(), { signal });
	}

	get viewSize(): { readonly width: number; readonly height: number } {
		return this.#size;
	}

	resize(width: number, height: number): void {
		this.#size = { width, height };
	}

	async showStill(img: Still, _bytes: Blob, current: () => boolean): Promise<void> {
		if ('decode' in img) await img.decode();
		if (!current()) return;
		const size = stillSize(img);
		this.#image = { size, halves: new Halves(img, size) };
		const { width, height } = size;
		this.onSized?.({ width, height, drawnWidth: width, drawnHeight: height });
	}

	setView(
		axisX: [number, number],
		_axisY: [number, number],
		origin: [number, number],
		_size: [number, number],
	): void {
		this.#view = { zoom: axisX[0], panX: origin[0], panY: origin[1] };
	}

	setAdjust(brightness: number, contrast: number, saturation: number): void {
		this.#canvas.style.filter = cssFilter({ brightness, contrast, saturation });
	}

	/** Draw `painter` over the picture from now on; returns its remover. */
	addPainter(painter: Painter): () => void {
		this.#painters.push(painter);
		this.requestDraw();
		return () => {
			const at = this.#painters.indexOf(painter);
			if (at >= 0) this.#painters.splice(at, 1);
			this.requestDraw();
		};
	}

	requestDraw(): void {
		this.#frame ||= requestAnimationFrame(() => {
			this.#frame = 0;
			this.draw();
		});
	}

	draw(): void {
		const picture = this.#begin(this.#canvas);
		const { zoom, panX, panY } = this.#view;
		if (picture && this.#image) {
			picture.imageSmoothingQuality = 'high';
			const { size, halves } = this.#image;
			const { width, height } = size;
			const from = halves.at(zoom * pixelRatio());
			picture.drawImage(from, panX, panY, width * zoom, height * zoom);
		}
		const over = this.#begin(this.#over);
		if (over) for (const painter of this.#painters) painter(over, this.#view);
	}

	/** `canvas` emptied, at the stage's size, drawn on in CSS pixels. */
	#begin(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
		const ratio = pixelRatio();
		const width = Math.round(this.#size.width * ratio);
		const height = Math.round(this.#size.height * ratio);
		if (canvas.width !== width) canvas.width = width;
		if (canvas.height !== height) canvas.height = height;
		const context = canvas.getContext('2d');
		context?.setTransform(ratio, 0, 0, ratio, 0, 0);
		context?.clearRect(0, 0, this.#size.width, this.#size.height);
		return context;
	}

	drawAfter(work: () => void): void {
		work();
		this.draw();
	}

	/** There is no device to ask for again. */
	retry(): void {}

	attachVideo(_video: HTMLVideoElement): void {
		throw new Error(STILLS_ONLY);
	}

	copyVideoFrame(): null {
		return null;
	}

	attachFrames(_width: number, _height: number, _events: unknown): () => void {
		throw new Error(STILLS_ONLY);
	}

	close(): void {
		this.#closed.abort();
		cancelAnimationFrame(this.#frame);
		this.#painters.length = 0;
		this.#over.remove();
	}
}
