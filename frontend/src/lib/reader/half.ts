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
