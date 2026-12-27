/**
 * ra-atr's own: a model's weights as the runtime takes them, without a whole file of them in memory. The runtime asks
 * for one after the other, by the name of the file and the place in it, and copies each onto the graphics card before
 * it asks for the next. It cannot wait for an answer. So what it is given for a file looks like the file's bytes, and
 * reads a part of them at the moment that it is asked for.
 *
 * A weight that is stored in half precision and computed with in single precision would be widened by the runtime, in
 * memory of its own that never shrinks again. The graphs of this site ask for such a weight as it is computed with, in
 * a file that is called like its own with WIDE after it (tools/reader-decoder/add_outputs.py). There is no such file:
 * its values are widened here.
 */
import type { Download } from './download';
import { halveBfloat16, singlesOfBfloat16, widen } from './half';

const WIDE = '.wide';

export interface WeightsFile extends Pick<Download, 'size' | 'readNow'> {
	/** What the graph calls it. */
	path: string;
	/** Its values in half precision are bfloat16, which the runtime does not know: it is given float16. */
	isBfloat16?: boolean | undefined;
}

export const asExternalData = (files: readonly WeightsFile[]): { path: string; data: Uint8Array }[] =>
	files.flatMap(({ path, size, readNow, isBfloat16 = false }) => [
		{
			path,
			data: readWhenAsked(size, (from, to) => {
				if (!isBfloat16) return readNow(from, to);
				// It may be the part of a file that is in memory, which stays as it is.
				const halves = readNow(from, to).slice();
				halveBfloat16(halves);
				return halves;
			}),
		},
		{
			path: `${path}${WIDE}`,
			data: readWhenAsked(2 * size, (from, to) => {
				const halves = valuesOf(readNow(from / 2, to / 2));
				if (isBfloat16) return new Uint8Array(singlesOfBfloat16(halves).buffer);
				const singles = new Float32Array(halves.length);
				widen(halves, singles);
				return new Uint8Array(singles.buffer);
			}),
		},
	]);

/** Two bytes each. */
export function valuesOf(bytes: Uint8Array): Uint16Array {
	const aligned = bytes.byteOffset % 2 === 0 ? bytes : bytes.slice();
	return new Uint16Array(aligned.buffer, aligned.byteOffset, aligned.byteLength / 2);
}

/** What the runtime uses of an array of bytes: how many there are, and a part of them. */
const readWhenAsked = (size: number, read: (from: number, to: number) => Uint8Array): Uint8Array =>
	Object.defineProperties(new Uint8Array(0), {
		byteLength: { value: size },
		subarray: { value: read },
	});
