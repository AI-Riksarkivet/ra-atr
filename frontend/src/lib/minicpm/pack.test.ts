import { describe, expect, it } from 'vitest';
import {
	halfToFloat,
	pick,
	promptEmbeddings,
	promptIds,
	tokenEmbedding,
	type PackConfig,
} from './pack';

const config: PackConfig = {
	format: 1,
	model: 'test',
	hidden: 2,
	vocab: 4,
	image_token_id: 3,
	eos_token_ids: [2],
	prompt: { head: [0], tail: [1, 2] },
	max_new_tokens: 8,
	files: {
		vision: { graph: '', data: '' },
		decoder: { graph: '', data: '' },
		embed: '',
		tokenizer: '',
	},
	cpu_nodes: [],
};

/** float16 bits of 1, -2, 0.5, 0, 3, 4, 100, -0.25: a [4, 2] table. */
const table = Uint16Array.from([0x3c00, 0xc000, 0x3800, 0x0000, 0x4200, 0x4400, 0x5640, 0xb400]);

describe('halfToFloat', () => {
	it('reads ordinary, tiny and special values', () => {
		expect(halfToFloat(0x3c00)).toBe(1);
		expect(halfToFloat(0xc000)).toBe(-2);
		expect(halfToFloat(0x3555)).toBeCloseTo(1 / 3, 3);
		expect(halfToFloat(0x0001)).toBe(2 ** -24);
		expect(halfToFloat(0x7bff)).toBe(65504);
		expect(halfToFloat(0x7c00)).toBe(Infinity);
		expect(halfToFloat(0xfc00)).toBe(-Infinity);
		expect(halfToFloat(0x7e00)).toBeNaN();
		expect(Object.is(halfToFloat(0x8000), -0)).toBe(true);
	});
});

describe('the prompt', () => {
	it('puts the image tokens between the head and the tail', () => {
		expect(promptIds(config, 3)).toEqual([0, 3, 3, 3, 1, 2]);
	});

	it('takes table rows for text tokens and the image features for image tokens', () => {
		const features = Float32Array.from([7, 8, 9, 10]);
		const embeds = promptEmbeddings(config, table, promptIds(config, 2), features);
		expect(Array.from(embeds)).toEqual([1, -2, 7, 8, 9, 10, 0.5, 0, 3, 4]);
	});

	it('refuses features that do not match the image tokens', () => {
		expect(() =>
			promptEmbeddings(config, table, promptIds(config, 2), new Float32Array(2)),
		).toThrow(/2 image tokens/);
	});

	it('looks one token up', () => {
		expect(Array.from(tokenEmbedding(config, table, 3))).toEqual([100, -0.25]);
	});
});

describe('pick', () => {
	it('takes the highest score among the vocabulary, the first of equals', () => {
		expect(pick(Float32Array.from([0.1, 2, 2, -1, 99]), 4)).toBe(1);
	});
});
