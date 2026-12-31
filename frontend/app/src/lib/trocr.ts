import * as ort from 'onnxruntime-web/wasm';
import { hasRunAway, keptOf, type Certainty } from '@ra-atr/reading';
import { preprocessTrOCR } from './preprocessing';
import type { LineImage } from './model-config';
import type { LineTokenizer } from './tokenizer';
import type { Rect } from './types';

/**
 * A model of the TrOCR kind, which reads one line of writing: the encoder looks at the line's picture once, and the
 * decoder writes the text a token at a time. docs/development/adding-a-model.md says what its files must be.
 */
export interface LineModel {
	encoder: ort.InferenceSession;
	decoder: ort.InferenceSession;
	tokenizer: LineTokenizer;
	/** A line is stretched to its size. */
	lineImage: LineImage;
}

type Tensors = Record<string, ort.Tensor>;

/** A line has at most so many tokens. */
const MOST = 256;

/**
 * The text of a line as it grows, always with the likeliest token next. `sure` is told how likely each was. The last
 * text that comes is the line's.
 */
export async function* readLine(
	{ encoder, decoder, tokenizer, lineImage }: LineModel,
	line: Pick<ImageData, 'data' | 'width' | 'height'>,
	sure: Certainty,
): AsyncGenerator<string, void> {
	const { width, height } = lineImage;
	const pixels = preprocessTrOCR(line, width, height);
	const seen = await encoder.run({
		[encoder.inputNames[0]]: new ort.Tensor('float32', pixels, [1, 3, height, width]),
	});
	const picture = askedOf(seen, seen[encoder.outputNames[0]], decoder);
	const states = decoder.inputNames.filter((name) => name.startsWith('past.'));
	const outputs = ['logits', ...states.map(asOutput)];
	let past: Tensors = Object.fromEntries(states.map((name) => [name, nothing()]));

	const tokens = [tokenizer.startTokenId];
	let text = '';
	while (tokens.length <= MOST) {
		// A decoder that keeps no state is given the whole line each time.
		const next = numbers(states.length ? tokens.slice(-1) : tokens);
		const given: Tensors = { input_ids: next, ...picture, ...past };
		if (decoder.inputNames.includes('attention_mask'))
			given.attention_mask = numbers(tokens.map(() => 1));
		const made = await decoder.run(given, outputs);
		past = Object.fromEntries(states.map((name) => [name, made[asOutput(name)]]));

		const scores = lastRow(made.logits);
		for (const barred of notNext(tokens, tokenizer)) scores[barred] = -Infinity;
		const token = highest(scores);
		if (token === tokenizer.eosTokenId) return;
		tokens.push(token);
		// All of it anew: a letter such as å can be two tokens.
		text = tokenizer.decode(tokens.slice(1));
		// The word-piece models write their start token twice before the text, which says nothing about the text.
		if (token !== tokenizer.startTokenId) sure.add(text, token, scores);
		yield text.trim();
		if (hasRunAway(text)) break;
	}
	const kept = text.slice(0, keptOf(text));
	sure.cut(kept.length);
	yield kept.trim();
}

/**
 * What the decoder asks of the picture. In files that tools/export-trocr made, that is how each of its layers looks at
 * the picture, worked out once by the encoder. Others ask for what the encoder made of the picture, and work out the
 * rest anew with every token, which takes them up to ten times as long.
 */
function askedOf(seen: Tensors, first: ort.Tensor, decoder: ort.InferenceSession): Tensors {
	const asked: Tensors = {};
	for (const name of decoder.inputNames)
		if (seen[name]) asked[name] = seen[name];
		else if (name === 'encoder_hidden_states') asked[name] = first;
	return asked;
}

const asOutput = (state: string) => state.replace('past', 'present');

/** A state before the first token. */
const nothing = () => new ort.Tensor('float32', new Float32Array(0), [1, 1, 0, 1]);

const numbers = (values: number[]) =>
	new ort.Tensor('int64', BigInt64Array.from(values, BigInt), [1, values.length]);

/** The scores of what comes after the last token. */
function lastRow({ data, dims }: ort.Tensor): Float32Array {
	const vocabulary = dims[2];
	return (data as Float32Array).subarray((dims[1] - 1) * vocabulary, dims[1] * vocabulary);
}

/** The tokens that may not come next: the padding, and those that would make the line say a run of tokens twice. */
function* notNext(
	tokens: number[],
	{ padTokenId, noRepeatNgramSize: run }: LineTokenizer,
): Generator<number> {
	yield padTokenId;
	if (run === 0) return;
	const end = tokens.slice(tokens.length - (run - 1));
	for (let from = 0; from + run <= tokens.length; from++)
		if (end.every((token, i) => tokens[from + i] === token)) yield tokens[from + run - 1];
}

function highest(scores: Float32Array): number {
	let best = 0;
	for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
	return best;
}

/** The part of a line's box that the model is shown. */
export function shownOf({ x, y, w, h }: Rect, { trim = 0 }: LineImage): Rect {
	return { x, y: y + h * trim, w, h: h * (1 - 2 * trim) };
}
