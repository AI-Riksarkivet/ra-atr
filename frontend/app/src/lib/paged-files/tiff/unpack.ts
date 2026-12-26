/**
 * What the pieces of a TIFF are packed with, but for the JPEGs, which a browser reads itself, and the fax codes (fax.ts).
 * What comes after a damaged place is left empty: the rest of the page is worth seeing.
 */

/** Runs of one byte, and bytes as they are, each with how many there are before them. */
export function unpackBits(data: Uint8Array, size: number): Uint8Array {
	const out = new Uint8Array(size);
	for (let at = 0, to = 0; at < data.length && to < size;) {
		const count = data[at++];
		if (count < 128) {
			out.set(data.subarray(at, at + Math.min(count + 1, size - to)), to);
			at += count + 1;
			to += count + 1;
		} else if (count > 128) {
			out.fill(data[at++], to, to + 257 - count);
			to += 257 - count;
		}
	}
	return out;
}

const CLEAR = 256;
const END = 257;
const LONGEST = 12;

/** LZW as TIFF has it: the highest bit first, and the codes one bit longer one code before they have to be. */
export function unpackLzw(data: Uint8Array, size: number): Uint8Array {
	// As the first programs wrote it: the lowest bit first.
	if (data[0] === 0 && (data[1] & 1) === 1) throw new Error('A TIFF of another kind: old LZW');
	const out = new Uint8Array(size);
	// What a code stands for has been written already: from where, and how many bytes of it.
	const starts = new Uint32Array(1 << LONGEST);
	const lengths = new Uint32Array(1 << LONGEST);
	const last = data.length * 8;
	let free = END + 1;
	let bits = 9;
	/** Where what was written last begins, which the next code adds a byte to; -1 where there is none. */
	let before = -1;
	for (let at = 0, to = 0; to < size && at + bits <= last;) {
		const i = at >> 3;
		const three = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
		const code = (three >> (24 - bits - (at & 7))) & ((1 << bits) - 1);
		at += bits;
		if (code === END) break;
		if (code === CLEAR) {
			free = END + 1;
			bits = 9;
			before = -1;
			continue;
		}
		if (before >= 0 && free < 1 << LONGEST) {
			starts[free] = before;
			lengths[free] = to - before + 1;
			free++;
			if (free === (1 << bits) - 1 && bits < LONGEST) bits++;
		}
		before = to;
		if (code < CLEAR) {
			out[to++] = code;
			continue;
		}
		if (code >= free) break;
		// Byte by byte: the last one may be the first that is written here.
		const end = to + lengths[code];
		for (let from = starts[code]; to < end;) out[to++] = out[from++];
	}
	return out;
}

export async function inflate(data: Uint8Array<ArrayBuffer>, size: number): Promise<Uint8Array> {
	const out = new Uint8Array(size);
	const pieces = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
	let to = 0;
	for (const reader = pieces.getReader(); to < size;) {
		const { value } = await reader.read().catch((error: unknown) => {
			// Where not even its beginning can be read, it is something else.
			if (to === 0 && data.length > 0) throw error;
			return { value: undefined };
		});
		if (!value) break;
		out.set(value.subarray(0, size - to), to);
		to += value.length;
	}
	return out;
}

/** Undo that each number stands as what it is more than the one before it: `apart` numbers back, in rows of `width`. */
export function sumUp(numbers: Uint8Array | Uint16Array, width: number, apart: number): void {
	for (let start = 0; start < numbers.length; start += width)
		for (let i = start + apart; i < start + width; i++) numbers[i] += numbers[i - apart];
}
