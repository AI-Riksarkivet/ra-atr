/**
 * float16 to float32 in JavaScript (13 Dec): the float16-stored table of fast32w16d is widened once into the
 * decoder's float32 GPU buffer. A table of all 65,536 bit patterns (IEEE 754 half: subnormals, infinities, NaN),
 * so the result does not depend on the browser having Float16Array.
 */
let halfTable: Float32Array | undefined;

export function halfToFloat(): Float32Array {
	if (halfTable) return halfTable;
	halfTable = new Float32Array(65536);
	for (let h = 0; h < 65536; h++) {
		const sign = h & 0x8000 ? -1 : 1;
		const exponent = (h >> 10) & 0x1f;
		const fraction = h & 0x3ff;
		halfTable[h] =
			exponent === 0
				? sign * 2 ** -14 * (fraction / 1024)
				: exponent === 31
					? fraction
						? Number.NaN
						: sign * Number.POSITIVE_INFINITY
					: sign * 2 ** (exponent - 15) * (1 + fraction / 1024);
	}
	return halfTable;
}

/** float16 values (as bits) widened to float32 into `out` from `at`. */
export function widen(half: Uint16Array, out: Float32Array, at = 0): void {
	const table = halfToFloat();
	for (let i = 0; i < half.length; i++) out[at + i] = table[half[i]!]!;
}

let halves: Uint16Array | undefined;

/** The float16 value nearest to each bfloat16 value, a tie to the even one, by their bits. */
function halfOfBfloat16(): Uint16Array {
	return Uint16Array.from({ length: 0x10000 }, (_, bits) => {
		const sign = bits & 0x8000;
		const exponent = ((bits >> 7) & 0xff) - 112;
		const fraction = (bits & 0x7f) << 3;
		if (exponent > 30) return sign | 0x7c00 | (exponent === 143 && fraction ? 0x200 : 0);
		if (exponent > 0) return sign | (exponent << 10) | fraction;
		// Smaller than the smallest normal number: its bits move down, and those that fall off are rounded.
		const down = 1 - exponent;
		if (down > 11) return sign;
		const whole = (0x400 | fraction) >> down;
		const rest = (0x400 | fraction) & ((1 << down) - 1);
		const half = 1 << (down - 1);
		return sign | (whole + (rest > half || (rest === half && whole & 1) ? 1 : 0));
	});
}

/** ra-atr: bfloat16 values, which are the upper halves of the same in single precision. */
export function singlesOfBfloat16(values: Uint16Array): Float32Array<ArrayBuffer> {
	const bits = new Uint32Array(values.length);
	for (let i = 0; i < values.length; i++) bits[i] = values[i]! << 16;
	return new Float32Array(bits.buffer);
}

/** ra-atr: turn bfloat16 values into float16 where they stand. A byte that is not a value's is changed as well. */
export function halveBfloat16(bytes: Uint8Array): void {
	const table = (halves ??= halfOfBfloat16());
	const values = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
	for (let i = 0; i < values.length; i++) values[i] = table[values[i]!]!;
}
