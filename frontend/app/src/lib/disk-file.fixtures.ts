/** Files on a disk that is a stand-in. */
import { DiskFile } from './disk-file.ts';

export interface Disk {
	file: DiskFile;
	/** From where to where it was read, one after the other. */
	reads: [from: number, to: number][];
	/** It was moved, or its disk is not there any more. */
	isGone: boolean;
	/** It is slow: what is read of it comes only once this is done. */
	until?: () => Promise<void>;
}

/** A file with these bytes, or this text, that comes in pieces of so many bytes. */
export function onDisk(
	name: string,
	content: string | Uint8Array<ArrayBuffer>,
	{ type = '', piece = Infinity }: { type?: string; piece?: number } = {},
): Disk {
	const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
	const size = bytes.length;
	async function* read(from = 0, to = size): AsyncGenerator<Uint8Array<ArrayBuffer>> {
		// As the desktop app's plugin says it: not as an error.
		if (disk.isGone) throw `failed to open file at path: /media/${name} with error: No such file`;
		disk.reads.push([from, to]);
		await disk.until?.();
		for (let at = from; at < to; at += piece) yield bytes.slice(at, Math.min(to, at + piece));
	}
	const disk: Disk = { file: new DiskFile({ name, type, size }, read), reads: [], isGone: false };
	return disk;
}
