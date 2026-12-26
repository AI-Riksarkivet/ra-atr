/** How often a picture is halved at most: a stage that is not on the screen draws it at no size at all. */
const MOST = 6;

/**
 * What a picture is drawn from when it is drawn much smaller than it is. No imports: the workers of the app use it, too.
 *
 * Most browsers go by all pixels then. WebKit on Linux, and so the desktop app there, skips most of them at every
 * `imageSmoothingQuality`, and the thin strokes of a pen come out in pieces. At half its size it takes each pixel in, so
 * a picture is halved there as often as it can be, and drawn from the last of the halves.
 */
export class Halves {
	/** The picture, its half, its quarter and so on, as far as they were needed. */
	readonly #halves: [Halved, ...Halved[]];

	constructor(picture: CanvasImageSource, { width, height }: { width: number; height: number }) {
		this.#halves = [{ picture, width, height }];
	}

	/** What to draw the picture from at `scale` times its size. It covers the same, with as many pixels or fewer. */
	at(scale: number): CanvasImageSource {
		const fits = Math.min(MOST, Math.floor(Math.log2(1 / scale)));
		const times = fits > 0 && skipsPixels() ? fits : 0;
		while (this.#halves.length <= times) this.#halves.push(half(this.#halves.at(-1)!));
		return this.#halves[times]!.picture;
	}
}

interface Halved {
	picture: CanvasImageSource;
	width: number;
	height: number;
}

function half({ picture, width, height }: Halved): Halved {
	const canvas = new OffscreenCanvas(Math.ceil(width / 2), Math.ceil(height / 2));
	canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
	return { picture: canvas, width: canvas.width, height: canvas.height };
}

let skips: boolean | undefined;

/** Whether this browser does. A white picture with a small black middle is drawn as one pixel to find out. */
function skipsPixels(): boolean {
	skips ??= (() => {
		const picture = new OffscreenCanvas(16, 16).getContext('2d')!;
		picture.fillStyle = '#fff';
		picture.fillRect(0, 0, 16, 16);
		picture.fillStyle = '#000';
		picture.fillRect(5, 5, 6, 6);
		const pixel = new OffscreenCanvas(1, 1).getContext('2d')!;
		pixel.imageSmoothingQuality = 'high';
		pixel.drawImage(picture.canvas, 0, 0, 1, 1);
		return pixel.getImageData(0, 0, 1, 1).data[0]! < 128;
	})();
	return skips;
}
