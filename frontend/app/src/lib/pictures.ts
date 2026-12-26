import { decodeImage } from './preprocessing';

/**
 * The pages' pictures in a worker. Decoding one takes a moment, and the next message may ask for it already:
 * `of` waits for it.
 */
export class Pictures {
	readonly #decode: (picture: Blob) => Promise<ImageData>;
	#decoded = new Map<string, Promise<ImageData>>();

	constructor(decode = decodeImage) {
		this.#decode = decode;
	}

	/** A picture that cannot be decoded is told to whoever asks for it. */
	add(imageId: string, picture: Blob) {
		const decoded = this.#decode(picture);
		decoded.catch(() => {});
		this.#decoded.set(imageId, decoded);
	}

	async of(imageId: string): Promise<ImageData> {
		const decoded = this.#decoded.get(imageId);
		if (!decoded) throw new Error(`No image data for ${imageId}`);
		return decoded;
	}

	remove(imageId: string) {
		this.#decoded.delete(imageId);
	}
}
