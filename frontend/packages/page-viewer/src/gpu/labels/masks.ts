/**
 * What the shape layer (`#lib/gpu/draw/shape-layer.ts`) asks of brush masks, for an app that has none.
 *
 * The workbench draws brush masks from an atlas its own `masks.ts` paints, reading Arrow label tables. No reader here
 * gives a mask, so this file holds the types the layer names and the one frame it is handed: no masks.
 */

/** Words a mask's record takes (`shapes.pipeline.ts` `MaskRecord`). */
export const MASK_WORDS = 8;

/** A rectangle of texels to upload into a page of the atlas. */
export interface MaskUpload {
	page: number;
	x: number;
	y: number;
	width: number;
	height: number;
	pixels: Uint8Array<ArrayBuffer>;
}

/** What a frame draws of the masks. */
export interface MaskFrame {
	/** The layers the atlas holds. */
	layers: number;
	/** The texels painted since the frame before, to upload before the masks are drawn. */
	uploads: MaskUpload[];
	/** `MASK_WORDS` words a mask, for its first `count`. */
	records: Uint32Array;
	count: number;
	/** The words `[from, to)` of `records` written since the frame before. */
	from: number;
	to: number;
}

export const NO_MASKS: MaskFrame = {
	layers: 0,
	uploads: [],
	records: new Uint32Array(0),
	count: 0,
	from: 0,
	to: 0,
};
