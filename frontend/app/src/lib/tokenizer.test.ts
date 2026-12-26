import { describe, expect, it } from 'vitest';
import { ByT5Tokenizer, ByteLevelDecoder, createTokenizer } from './tokenizer';
// Token ids and the text Hugging Face's ByT5Tokenizer decodes them to: lines the model read, random ids
// (bytes that form no character, special tokens) and encoded text. Written by tools/export-trocr.
import fixture from './tokenizer.byt5.fixture.json';
// Token ids and the text MiniCPM-OCR's Python tokenizer decodes them to (skip_special_tokens), with the
// vocabulary entries those ids use. Written by tools/export-minicpm.
import byteLevel from './tokenizer.bytelevel.fixture.json';

describe('ByT5Tokenizer', () => {
	const tokenizer = createTokenizer(JSON.stringify(fixture.tokenizer));

	it('is chosen for a tokenizer.json of type byt5', () => {
		expect(tokenizer).toBeInstanceOf(ByT5Tokenizer);
	});

	it('takes the ids that steer decoding from the file', () => {
		expect(tokenizer.startTokenId).toBe(fixture.tokenizer.decoder_start_token_id);
		expect(tokenizer.eosTokenId).toBe(fixture.tokenizer.eos_token_id);
		expect(tokenizer.padTokenId).toBe(fixture.tokenizer.pad_token_id);
	});

	it('has no no-repeat rule, since a line repeats runs of characters', () => {
		expect(tokenizer.noRepeatNgramSize).toBe(0);
	});

	it('decodes every case as the Python tokenizer does', () => {
		expect(fixture.cases.length).toBeGreaterThan(40);
		for (const { ids, text } of fixture.cases) {
			expect(tokenizer.decode(ids), `ids ${ids.join(' ')}`).toBe(text);
		}
	});
});

describe('createTokenizer', () => {
	it('reads a Hugging Face BPE tokenizer.json as before', () => {
		const tokenizer = createTokenizer(
			JSON.stringify({
				model: { vocab: { '<s>': 0, '<pad>': 1, '</s>': 2, och: 3, Ġh: 4, 'Ã¤r': 5 } },
				added_tokens: [
					{ id: 0, content: '<s>' },
					{ id: 1, content: '<pad>' },
					{ id: 2, content: '</s>' },
				],
			}),
		);
		expect(tokenizer.startTokenId).toBe(0);
		expect(tokenizer.padTokenId).toBe(1);
		expect(tokenizer.eosTokenId).toBe(2);
		expect(tokenizer.noRepeatNgramSize).toBe(3);
		expect(tokenizer.decode([0, 3, 4, 5, 2])).toBe('och här');
	});
});

describe('ByteLevelDecoder', () => {
	const decoder = new ByteLevelDecoder(byteLevel.tokenizer);

	it('decodes ids as the Python tokenizer does', () => {
		expect(byteLevel.cases.length).toBeGreaterThan(5);
		for (const { ids, text } of byteLevel.cases) expect(decoder.decode(ids)).toBe(text);
	});

	it('leaves the special tokens that end a reading out', () => {
		const ended = byteLevel.cases.find((c) => c.ids.includes(248046));
		expect(ended?.text).toBe('och then 3. Junij');
	});

	it('writes U+FFFD for half a character', () => {
		expect(byteLevel.cases.some((c) => c.text === '\uFFFD')).toBe(true);
	});
});
