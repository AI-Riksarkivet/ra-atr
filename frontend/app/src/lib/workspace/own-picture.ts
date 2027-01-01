/** A picture that a person brings to find others like it. */

/** The model sees no more of a picture than this, and a server is sent no more. */
const SIDE = 640;

/** As the pictures of a volume are given to the model: small, and upright. Null where the file is no picture. */
export async function toLookFor(file: File): Promise<File | null> {
	const bitmap = await createImageBitmap(file).catch(() => null);
	if (!bitmap) return null;
	const scale = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height));
	const size = (side: number): number => Math.max(1, Math.round(side * scale));
	const canvas = new OffscreenCanvas(size(bitmap.width), size(bitmap.height));
	const context = canvas.getContext('2d')!;
	// Where it lets something through it would be black as a JPEG.
	context.fillStyle = '#fff';
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.imageSmoothingQuality = 'high';
	context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	bitmap.close();
	const small = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
	return new File([small], file.name, { type: small.type, lastModified: file.lastModified });
}
