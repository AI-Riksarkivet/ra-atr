import type { Size } from '@ra-atr/document';

/** What a canvas is given to have a picture of that size upright, by the number that TIFF has for how it is stored. */
export function uprightFrom(
	orientation: number,
	{ width: w, height: h }: Size,
): [a: number, b: number, c: number, d: number, e: number, f: number] {
	switch (orientation) {
		case 2:
			return [-1, 0, 0, 1, w, 0];
		case 3:
			return [-1, 0, 0, -1, w, h];
		case 4:
			return [1, 0, 0, -1, 0, h];
		case 5:
			return [0, 1, 1, 0, 0, 0];
		case 6:
			return [0, 1, -1, 0, h, 0];
		case 7:
			return [0, -1, -1, 0, h, w];
		case 8:
			return [0, -1, 1, 0, 0, w];
		default:
			return [1, 0, 0, 1, 0, 0];
	}
}

/** The size that the picture has when it is upright. */
export function uprightSize({ width, height, orientation }: Size & { orientation: number }): Size {
	// What is stored as a row is seen as a column.
	const isOnItsSide = orientation >= 5 && orientation <= 8;
	return isOnItsSide ? { width: height, height: width } : { width, height };
}
