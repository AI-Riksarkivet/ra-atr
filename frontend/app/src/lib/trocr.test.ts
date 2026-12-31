// @vitest-environment node
import * as ort from 'onnxruntime-web/wasm';
import { Certainty } from '@ra-atr/reading';
import { describe, expect, it } from 'vitest';
import { readLine, shownOf, type LineModel } from './trocr.ts';

const [START, PAD, END] = [0, 1, 2];
/** What the tokens of these models say; the first three are no text. */
const PIECES = ['', '', '', 'och ', 'han ', 'kom', ' ', '.'];

const line = { data: new Uint8ClampedArray(4 * 4), width: 2, height: 2 };

/** A model that writes these tokens, and what its two halves were asked. */
function modelOf(
	tokens: number[],
	{
		sees = ['encoder_hidden_states'],
		asks = ['input_ids', 'encoder_hidden_states'],
		noRepeatNgramSize = 0,
		second = -5,
	} = {},
) {
	const pictures: ort.Tensor[] = [];
	const calls: { given: Record<string, ort.Tensor>; outputs: readonly string[] }[] = [];
	const encoder = {
		inputNames: ['picture'],
		outputNames: sees,
		run: async ({ picture }: Record<string, ort.Tensor>) => {
			pictures.push(picture);
			return Object.fromEntries(sees.map((name) => [name, `seen: ${name}`]));
		},
	};
	const decoder = {
		inputNames: asks,
		run: async (given: Record<string, ort.Tensor>, outputs: readonly string[]) => {
			calls.push({ given, outputs });
			const [, rows] = given.input_ids.dims;
			// The likeliest token is the wanted one; what comes second is the full stop.
			const scores = new Float32Array(rows * PIECES.length).fill(-50);
			const last = (rows - 1) * PIECES.length;
			scores[last + PIECES.length - 1] = second;
			scores[last + (tokens[calls.length - 1] ?? END)] = 0;
			const made: Record<string, unknown> = {
				logits: new ort.Tensor('float32', scores, [1, rows, PIECES.length]),
			};
			for (const name of outputs) made[name] ??= `${name} of call ${calls.length}`;
			return made;
		},
	};
	const tokenizer = {
		startTokenId: START,
		eosTokenId: END,
		padTokenId: PAD,
		noRepeatNgramSize,
		decode: (ids: number[]) => ids.map((id) => PIECES[id]).join(''),
	};
	const model = { encoder, decoder, tokenizer, lineImage: { width: 8, height: 4 } };
	return { model: model as unknown as LineModel, pictures, calls };
}

async function textsOf(model: LineModel, sure = new Certainty()): Promise<string[]> {
	const texts: string[] = [];
	for await (const text of readLine(model, line, sure)) texts.push(text);
	return texts;
}

const tokensIn = ({ given }: { given: Record<string, ort.Tensor> }) =>
	Array.from(given.input_ids.data as BigInt64Array, Number);

it('gives the text as it grows, until the model ends the line', async () => {
	const { model, pictures } = modelOf([3, 4, 5]);
	expect(await textsOf(model)).toEqual(['och', 'och han', 'och han kom']);
	expect(pictures.map(({ dims }) => dims)).toEqual([[1, 3, 4, 8]]);
});

describe('what the decoder is given', () => {
	it('the last token, what it knows of the others, and how it looks at the picture', async () => {
		const states = ['past.0.key', 'past.0.value'];
		const cross = ['cross.0.key', 'cross.0.value'];
		const { model, calls } = modelOf([3, 4], {
			sees: cross,
			asks: ['input_ids', ...states, ...cross],
		});
		await textsOf(model);
		expect(calls.map(tokensIn)).toEqual([[START], [3], [4]]);
		const [first, , third] = calls;
		expect(first.given['past.0.key'].dims).toEqual([1, 1, 0, 1]);
		expect(third.given).toMatchObject({
			'past.0.key': 'present.0.key of call 2',
			'past.0.value': 'present.0.value of call 2',
			'cross.0.key': 'seen: cross.0.key',
			'cross.0.value': 'seen: cross.0.value',
		});
		expect(Object.keys(third.given).toSorted()).toEqual([...cross, 'input_ids', ...states]);
	});

	it('the picture as the encoder left it, whatever the encoder calls it', async () => {
		const { model, calls } = modelOf([3], { sees: ['last_hidden_state'] });
		await textsOf(model);
		expect(calls[1].given.encoder_hidden_states).toBe('seen: last_hidden_state');
	});

	it('all of the line where it keeps nothing of it', async () => {
		const { model, calls } = modelOf([3, 4], {
			asks: ['input_ids', 'attention_mask', 'encoder_hidden_states'],
		});
		expect(await textsOf(model)).toEqual(['och', 'och han']);
		expect(calls.map(tokensIn)).toEqual([[START], [START, 3], [START, 3, 4]]);
		expect(calls[2].given.attention_mask.data).toEqual(BigInt64Array.of(1n, 1n, 1n));
	});

	it('is asked for nothing that is not used', async () => {
		const { model, calls } = modelOf([3]);
		await textsOf(model);
		expect(calls[0].outputs).toEqual(['logits']);
	});
});

describe('what may not come next', () => {
	it('is the padding', async () => {
		const { model } = modelOf([3, PAD]);
		expect((await textsOf(model)).slice(0, 2)).toEqual(['och', 'och .']);
	});

	it('is what would say three tokens a second time, where the tokenizer has that rule', async () => {
		const twice = [3, 4, 5, 3, 4, 5];
		const free = modelOf(twice);
		expect((await textsOf(free.model)).at(-1)).toBe('och han komoch han kom');
		const { model } = modelOf(twice, { noRepeatNgramSize: 3 });
		expect((await textsOf(model)).at(-1)).toBe('och han komoch han .');
		const again = modelOf([3, 3, 3, 3], { noRepeatNgramSize: 3 });
		expect((await textsOf(again.model)).at(-1)).toBe('och och och .');
	});
});

it('tells how sure the model was of each word', async () => {
	const sure = new Certainty();
	// The full stop is as likely as each of these. The start token, which is no text, does not count.
	const { model } = modelOf([START, 3, 5, START, 5], { second: 0 });
	await textsOf(model, sure);
	expect(sure.words.map((word) => word.toFixed(2))).toEqual(['0.50', '0.25']);
});

describe('a line that does not end', () => {
	it('is cut where it begins to say the same again', async () => {
		const sure = new Certainty();
		const { model, calls } = modelOf([5, 6, ...Array(300).fill(3)]);
		expect((await textsOf(model, sure)).at(-1)).toBe('kom och');
		expect(sure.words).toHaveLength(2);
		expect(calls.length).toBeLessThan(20);
	});

	it('has at most 256 tokens', async () => {
		// Never the same run over and over.
		const long = Array.from({ length: 300 }, (_, i) => 3 + Math.floor(5 * Math.sin(i) ** 2));
		const { model, calls } = modelOf(long);
		await textsOf(model);
		expect(calls).toHaveLength(256);
	});
});

it('is shown a line without what stands above and below it, if that was measured to help', () => {
	const box = { x: 10, y: 100, w: 500, h: 50 };
	const size = { width: 384, height: 384 };
	expect(shownOf(box, { ...size, trim: 0.1 })).toEqual({ x: 10, y: 105, w: 500, h: 40 });
	expect(shownOf(box, size)).toEqual(box);
});
