/**
 * Where a server's model looked on the page for each token that it wrote, from the plug-in `reader_word_positions` that
 * the page reader's authors publish (`serving/README.md` on the model's repository, "Word positions").
 *
 * vLLM's answers have no field for it. The plug-in uses the one that names the experts of a mixture-of-experts model,
 * and says there, for each token, the one cell of the page that the model looked at most: a NumPy file in base64. vLLM
 * fills that field in answers that come whole, not in streamed ones.
 */
import { fromBase64, type Size } from '@ra-atr/document';
import { gridOf, resizeTarget } from './preprocess.ts';
import type { Tokens } from './words.ts';

/** What the ask for such an answer has besides. */
export const askForLooks = () => ({
	body: {
		stream: false,
		// Else a server that knows the picture from before does not look at it again.
		cache_salt: `${Date.now()}-${Math.random()}`,
	},
	/** The text as it was written, or its tokens do not fit it: what is there twice, `splitBlocks` leaves out. */
	headers: { 'x-drop-repeated-blocks': '0' },
});

/** The cells of a file that has one for each token of the ask and the answer; undefined for any other file. */
function cellsIn(file: string): Uint16Array<ArrayBuffer> | undefined {
	try {
		const bytes = fromBase64(file);
		// "\x93NUMPY", the version 1.0, and the length of the header, a Python dict that says what follows it.
		const start = 10 + new DataView(bytes.buffer).getUint16(8, true);
		const header = new TextDecoder().decode(bytes.subarray(10, start));
		const [, layers] = /'<u2'.*'shape': \(\d+, (\d+), 1\)/.exec(header) ?? [];
		if (!layers) return undefined;
		const all = new Uint16Array(bytes.slice(start).buffer);
		const isCell = (_: number, i: number) => i % Number(layers) === 0;
		// vLLM 0.34 leaves room for each layer of the model. One that has experts names them in every layer.
		if (all.some((named, i) => named > 0 && !isCell(named, i))) return undefined;
		return all.filter(isCell);
	} catch {
		return undefined;
	}
}

/**
 * Where the model looked for each of the `written` tokens of an answer, on a picture of the size `given` that was sent
 * at the size `sent`; undefined when the server does not say it.
 */
export function looksIn(
	file: string | null | undefined,
	written: number,
	given: Size,
	sent: Size,
): Tokens['looks'] {
	// The cells of the ask come first.
	const cells = cellsIn(file ?? '')?.slice(-written);
	const { rows, cols: patches } = gridOf(sent.width, sent.height);
	// Four patches side by side are one cell.
	const cols = patches / 4;
	const [height, width] = resizeTarget(sent.height, sent.width);
	if (cells?.length !== written || cells.some((cell) => cell >= rows * cols)) return undefined;
	return {
		of: Array.from(cells, (cell) => [[cell, 1]] as const),
		geometry: {
			content: [width, height],
			cols,
			scale: [given.width / width, given.height / height],
		},
	};
}
