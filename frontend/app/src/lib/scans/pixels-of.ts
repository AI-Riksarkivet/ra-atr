/** The pixels of a picture that is a file, in a worker. */
export async function pixelsOf(picture: Blob): Promise<ImageData> {
	const bitmap = await createImageBitmap(picture);
	const { width, height } = bitmap;
	const context = new OffscreenCanvas(width, height).getContext('2d', {
		willReadFrequently: true,
	})!;
	context.drawImage(bitmap, 0, 0);
	bitmap.close();
	return context.getImageData(0, 0, width, height);
}
