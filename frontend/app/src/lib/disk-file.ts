/**
 * Files of which nothing is in memory until somebody asks for it. A browser's own are so by themselves. The desktop app is
 * given paths by the computer, and a `File` that a page makes has all of it in memory: a folder may hold more than there
 * is.
 */

/**
 * Reads what stands in a file from one byte up to another, in pieces, and fails where the file ends before that. All of it as
 * it is by now where neither is said.
 */
export type Read = (from?: number, to?: number) => AsyncIterable<Uint8Array<ArrayBuffer>>;

interface About {
	name: string;
	/** As a browser has it: `image/jpeg`; '' for none that is known. */
	type: string;
	/** In bytes. */
	size: number;
}

export class DiskFile {
	readonly name: string;
	readonly type: string;
	readonly size: number;
	readonly #read: Read;
	#whole: Promise<File> | null = null;

	constructor({ name, type, size }: About, read: Read) {
		this.name = name;
		this.type = type;
		this.size = size;
		this.#read = read;
	}

	/** A part of it, as a `Blob` gives one. */
	slice(from: number, to: number): DiskFile {
		const start = Math.min(from, this.size);
		const size = Math.max(0, Math.min(to, this.size) - start);
		const read: Read = (a = 0, b = size) => this.#read(start + a, start + b);
		return new DiskFile({ name: this.name, type: '', size }, read);
	}

	/** The same with a name of its own. */
	named(name: string, type: string): DiskFile {
		return new DiskFile({ name, type, size: this.size }, this.#read);
	}

	async arrayBuffer(): Promise<ArrayBuffer> {
		const pieces = await Array.fromAsync(this.#read());
		const all = new Uint8Array(pieces.reduce((sum, { length }) => sum + length, 0));
		let at = 0;
		for (const piece of pieces) {
			all.set(piece, at);
			at += piece.length;
		}
		return all.buffer;
	}

	async text(): Promise<string> {
		return new TextDecoder().decode(await this.arrayBuffer());
	}

	/** All of it, in memory for as long as somebody holds it. Who asks while it is being read is given the same. */
	whole(): Promise<File> {
		return (this.#whole ??= this.#load().finally(() => (this.#whole = null)));
	}

	async #load(): Promise<File> {
		// The browser takes each piece as it comes, and keeps it outside of the page's own memory.
		const pieces = await Array.fromAsync(this.#read(), (piece) => new Blob([piece]));
		return new File(pieces, this.name, { type: this.type });
	}
}

/** It is there, and what is in it is not what it says of itself. */
export class DamagedError extends Error {}

/** A file that a person gives to the app. */
export type AnyFile = File | DiskFile;
/** A file from wherever the app has it. Its parts are read in the same way. */
export type AnyBlob = Blob | DiskFile;

/** The file as a browser takes it: to draw it, to keep it, to hand it to a worker. */
export const asBlob = async (file: AnyBlob): Promise<Blob> =>
	file instanceof DiskFile ? file.whole() : file;

/** So much is read at a time of a part, in bytes. */
const PIECE = 2 ** 22;

/**
 * A part of a file as a file of its own, such as one that is in a ZIP. It is given to the browser with its own bytes: of a
 * `File` that is a part of another one, WebKit keeps all of that other one in its database.
 */
export function asFile(part: AnyBlob, name: string, type: string): DiskFile {
	if (part instanceof DiskFile) return part.named(name, type);
	async function* read(from = 0, to = part.size): AsyncGenerator<Uint8Array<ArrayBuffer>> {
		for (let at = from; at < to; at += PIECE)
			yield new Uint8Array(await part.slice(at, Math.min(to, at + PIECE)).arrayBuffer());
	}
	return new DiskFile({ name, type, size: part.size }, read);
}

/** Whether it is still there to be read. */
export const isReadable = (file: AnyBlob): Promise<boolean> =>
	file
		.slice(0, 1)
		.arrayBuffer()
		.then(
			() => true,
			() => false,
		);
