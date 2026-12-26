/**
 * What a MiniCPM-OCR browser pack is, and the arithmetic around its three parts that needs no session:
 * the prompt, and the token table that a page looks rows up in itself.
 *
 * A pack is a folder written by tools/export-minicpm:
 *   config.json                               this file's PackConfig
 *   vision_encoder.onnx (+ .onnx_data)        a line's patches -> the rows that stand for it in the prompt
 *   decoder_model_merged.onnx (+ .onnx_data)  the language model, one call for the prompt, one a token
 *   embed_tokens.bin                          the token table [vocab, hidden] in float16
 *   tokenizer.json                            the model's own tokenizer file (ids to text)
 */

export interface PackConfig {
	/** Bumped when a page that knows an older layout could not read the pack. */
	format: 1;
	/** Where the weights come from, for the record. */
	model: string;
	hidden: number;
	vocab: number;
	image_token_id: number;
	/** Any of these ends a reading. */
	eos_token_ids: number[];
	/** The chat prompt around the image tokens: "read this line". */
	prompt: { head: number[]; tail: number[] };
	max_new_tokens: number;
	files: {
		/** A graph, and the file its weights are in (named in the graph). */
		vision: { graph: string; data: string };
		decoder: { graph: string; data: string };
		embed: string;
		tokenizer: string;
	};
	/**
	 * Decoder nodes to keep on the CPU (onnxruntime-web's `forceCpuNodeNames`): the bodies of the per-token
	 * loops of the linear-attention layers. On the GPU every iteration moves the loop's state between CPU and
	 * GPU, which made the prompt's call take 40 s instead of 2 s.
	 */
	cpu_nodes: string[];
}

/** The prompt's token ids for a line that takes `imageTokens` image tokens. */
export function promptIds(config: PackConfig, imageTokens: number): number[] {
	return [
		...config.prompt.head,
		...Array.from({ length: imageTokens }, () => config.image_token_id),
		...config.prompt.tail,
	];
}

/** One IEEE 754 half-precision number, given as its 16 bits. */
export function halfToFloat(bits: number): number {
	const sign = bits & 0x8000 ? -1 : 1;
	const exponent = (bits >> 10) & 0x1f;
	const fraction = bits & 0x3ff;
	if (exponent === 0) return sign * fraction * 2 ** -24;
	if (exponent === 31) return fraction ? NaN : sign * Infinity;
	return sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}

/**
 * The prompt as the decoder takes it, [ids.length, hidden]: each id's row of the token table, with the image
 * tokens' rows replaced by the line's image features, in order.
 */
export function promptEmbeddings(
	config: PackConfig,
	table: Uint16Array,
	ids: number[],
	imageFeatures: Float32Array,
): Float32Array {
	const { hidden, image_token_id } = config;
	const out = new Float32Array(ids.length * hidden);
	let image = 0;
	for (let i = 0; i < ids.length; i++) {
		if (ids[i] === image_token_id) {
			out.set(imageFeatures.subarray(image * hidden, (image + 1) * hidden), i * hidden);
			image++;
		} else {
			writeRow(table, ids[i], hidden, out, i * hidden);
		}
	}
	if (image * hidden !== imageFeatures.length) {
		throw new Error(
			`The prompt has ${image} image tokens and the line has ${imageFeatures.length / hidden} image features.`,
		);
	}
	return out;
}

/** One token's row of the table, [hidden]. */
export function tokenEmbedding(config: PackConfig, table: Uint16Array, id: number): Float32Array {
	const out = new Float32Array(config.hidden);
	writeRow(table, id, config.hidden, out, 0);
	return out;
}

function writeRow(table: Uint16Array, id: number, hidden: number, out: Float32Array, at: number) {
	const from = id * hidden;
	for (let j = 0; j < hidden; j++) out[at + j] = halfToFloat(table[from + j]);
}

/** The highest of the first `vocab` scores. */
export function pick(scores: Float32Array, vocab: number): number {
	let best = 0;
	let bestScore = -Infinity;
	for (let v = 0; v < vocab; v++) {
		if (scores[v] > bestScore) {
			bestScore = scores[v];
			best = v;
		}
	}
	return best;
}
