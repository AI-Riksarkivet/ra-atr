/**
 * Where a model looked at a page, as a soft picture to lay over it.
 *
 * A model looks at whole cells of the page, wider than a letter and a line high. Drawn as they are they would hide the
 * writing behind a pattern of bricks, so each is a bell of its size, and the bells of one word are added up: cells side
 * by side make one stroke. Each word is drawn at its own full strength where the model looked at it most, or a word that
 * it took in with one glance could not be compared with one that it went over letter by letter.
 */
import type { Looked, Size } from '@ra-atr/document';

/** Down the page. A model that was given the page whole looks at 128 cells down it at most, four of these each. */
const ROWS = 512;
/** A bell goes this many of its half widths out, where less than 5 % of it is left. */
const REACH = 2.5;

/** The part of a bell that lies on one axis of the picture: its first texel, and its height at each. */
function bell(middle: number, half: number, texels: number): { from: number; at: number[] } {
	const from = Math.max(0, Math.ceil(middle - REACH * half));
	const to = Math.min(texels - 1, Math.floor(middle + REACH * half));
	const at = Array.from({ length: Math.max(0, to - from + 1) }, (_, i) =>
		Math.exp(-0.5 * ((from + i - middle) / half) ** 2),
	);
	return { from, at };
}

export class Glow {
	readonly columns: number;
	readonly rows = ROWS;
	/** Row by row, 0 where the model did not look to 255. */
	readonly texels: Uint8Array<ArrayBuffer>;
	/** Counts the changes: whoever shows it takes it again when this is another. */
	version = 0;
	readonly #scale: number;
	readonly #word: Float32Array;
	#picture: { canvas: OffscreenCanvas; colour: number; version: number } | null = null;

	constructor({ width, height }: Size) {
		this.#scale = ROWS / height;
		this.columns = Math.max(1, Math.round(width * this.#scale));
		this.texels = new Uint8Array(this.columns * ROWS);
		this.#word = new Float32Array(this.columns * ROWS);
	}

	/** Show where the model looked for these words, each as `looks` gives it, and nothing else. */
	show(looks: readonly Looked[]): void {
		this.texels.fill(0);
		this.version += 1;
		for (const look of looks) this.add(look);
	}

	/** Leave this share of what glows. */
	fade(share: number): void {
		for (let i = 0; i < this.texels.length; i++) this.texels[i]! *= share;
		this.version += 1;
	}

	/** It as a picture in `colour`, for a canvas without WebGPU. */
	picture(colour: number): OffscreenCanvas {
		const { columns, rows, version } = this;
		if (this.#picture?.colour === colour && this.#picture.version === version)
			return this.#picture.canvas;
		const image = new ImageData(columns, rows);
		// Red, green, blue and alpha, from the lowest byte on.
		const rgb = ((colour & 0xff) << 16) | (colour & 0xff00) | (colour >> 16);
		const pixels = new Uint32Array(image.data.buffer);
		this.texels.forEach((height, i) => (pixels[i] = rgb | (height << 24)));
		const canvas = this.#picture?.canvas ?? new OffscreenCanvas(columns, rows);
		canvas.getContext('2d')!.putImageData(image, 0, 0);
		this.#picture = { canvas, colour, version };
		return canvas;
	}

	/** Show where the model looked for one word more. */
	add({ spot, at }: Looked): void {
		const [halfWidth, halfHeight] = spot.map((side) => Math.max(1, (side * this.#scale) / 2));
		const bells = Array.from({ length: at.length / 3 }, (_, i) => ({
			across: bell(at[3 * i]! * this.#scale - 0.5, halfWidth!, this.columns),
			down: bell(at[3 * i + 1]! * this.#scale - 0.5, halfHeight!, ROWS),
			share: at[3 * i + 2]!,
		}));
		const each = (visit: (texel: number, height: number) => void): void => {
			for (const { across, down, share } of bells)
				down.at.forEach((y, j) => {
					const row = (down.from + j) * this.columns + across.from;
					for (let i = 0; i < across.at.length; i++) visit(row + i, share * y * across.at[i]!);
				});
		};
		let most = 0;
		each((texel, height) => (most = Math.max(most, (this.#word[texel]! += height))));
		each((texel) => {
			const height = Math.round((255 * this.#word[texel]!) / most);
			if (height > this.texels[texel]!) this.texels[texel] = height;
		});
		each((texel) => (this.#word[texel] = 0));
		this.version += 1;
	}
}
