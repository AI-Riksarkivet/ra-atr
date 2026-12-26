/** For tests: small pictures whose colours are known. */
type Colour = readonly [red: number, green: number, blue: number];

export const RED: Colour = [220, 20, 20];
export const BLUE: Colour = [20, 20, 220];
export const GREEN: Colour = [20, 180, 20];

/** A picture in which every pixel has the colour that is said, as a BMP. */
export function pictureOf(
	width: number,
	height: number,
	colourAt: (x: number, y: number) => Colour,
): Blob {
	const row = Math.ceil((width * 3) / 4) * 4;
	const file = new Uint8Array(54 + row * height);
	const head = new DataView(file.buffer);
	head.setUint16(0, 0x424d);
	head.setUint32(2, file.length, true);
	head.setUint32(10, 54, true);
	head.setUint32(14, 40, true);
	head.setInt32(18, width, true);
	head.setInt32(22, height, true);
	head.setUint16(26, 1, true);
	head.setUint16(28, 24, true);
	// Such a file begins with the lowest row, and has blue before red.
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++)
			file.set(colourAt(x, y).toReversed(), 54 + (height - 1 - y) * row + x * 3);
	return new Blob([file], { type: 'image/bmp' });
}

/** The same as a JPEG, which a camera held so that it has to be turned: EXIF's number of the turn. */
export async function photoOf(picture: Blob, orientation: number): Promise<Blob> {
	const jpeg = await new Bun.Image(await picture.arrayBuffer()).jpeg({ quality: 95 }).bytes();
	const tiff = [
		0x49,
		0x49,
		42,
		0,
		8,
		0,
		0,
		0,
		1,
		0,
		0x12,
		1,
		3,
		0,
		1,
		0,
		0,
		0,
		orientation,
		0,
		0,
		0,
	];
	const notes = [...'Exif'].map((letter) => letter.charCodeAt(0)).concat(0, 0, tiff, 0, 0, 0, 0);
	const segment = Uint8Array.of(0xff, 0xe1, 0, notes.length + 2, ...notes);
	return new Blob([jpeg.slice(0, 2), segment, jpeg.slice(2)], { type: 'image/jpeg' });
}
