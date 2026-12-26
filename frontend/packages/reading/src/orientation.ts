/** Which way up a photo is: a camera may leave its pixels as they fell, and only note how it was held. */

/** How far into a file its camera's notes can stand: the segments before them are short, and they are one at most. */
const NOTES_END = 2 ** 17;
const ORIENTATION = 0x0112;

/**
 * How a camera says that its JPEG is to be turned or mirrored to be seen upright, as the EXIF standard numbers it: 1 for
 * a picture that is upright, and for one that does not say.
 */
export function orientationOf(file: ArrayBuffer): number {
	const view = new DataView(file);
	try {
		if (view.getUint16(0) !== 0xffd8) return 1;
		let at = 2;
		// The segments of the file, until the one with the notes: "Exif", two zeros, and a small TIFF file.
		while (view.getUint16(at) !== 0xffe1 || view.getUint32(at + 4) !== 0x45786966) {
			if (view.getUint8(at) !== 0xff || view.getUint16(at) === 0xffda) return 1;
			at += 2 + view.getUint16(at + 2);
		}
		const tiff = at + 10;
		const little = view.getUint16(tiff) === 0x4949;
		const list = tiff + view.getUint32(tiff + 4, little);
		for (let i = 0; i < view.getUint16(list, little); i++) {
			const entry = list + 2 + 12 * i;
			if (view.getUint16(entry, little) === ORIENTATION) return view.getUint16(entry + 8, little);
		}
		return 1;
	} catch (error) {
		// It ends before the notes do.
		if (error instanceof RangeError) return 1;
		throw error;
	}
}

/** Whether the picture's pixels stand as it is to be seen. */
export async function isUpright(picture: Blob): Promise<boolean> {
	return orientationOf(await picture.slice(0, NOTES_END).arrayBuffer()) === 1;
}
