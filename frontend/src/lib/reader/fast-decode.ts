/**
 * The tokenizer's decode (special tokens kept, no clean-up) without its cost (14 Dec). @huggingface/tokenizers
 * 0.2.0's byte-level decoder looks every token up in the list of added tokens one by one
 * (`this.added_tokens.find((x) => x.content === token)` in ByteLevel's decode_chain); the reader's tokenizer has
 * 22,528 added tokens (the box coordinates and classes), so a decode costs about 0.14 ms an id on the server's CPU:
 * 82 ms for a 593-token page, and the text streamed while reading decoded about 0.9 s of ids on that page (several
 * times that on a laptop's CPU). Here the same steps with a Set: ids to tokens (the vocabulary), runs of ordinary
 * tokens to bytes (the decoder's own byte table) and UTF-8 (a non-fatal TextDecoder, as the library's), added tokens
 * as they are. Only for a byte-level decoder and a vocabulary where every id has one token; else undefined (the
 * caller keeps the library's decode). test/fast-decode.test.ts compares the two on real reads and random ids.
 */
import { ByteLevelDecoder, type Tokenizer } from '@huggingface/tokenizers';

export function fastDecoder(tokenizer: Tokenizer): ((ids: readonly number[]) => string) | undefined {
	const decoder = tokenizer.decoder;
	if (!(decoder instanceof ByteLevelDecoder) || decoder.end_of_word_suffix) return undefined;
	const tokens: string[] = [];
	const vocab = tokenizer.get_vocab(true);
	for (const [token, id] of vocab) tokens[id] = token;
	// A token twice in the vocabulary leaves a hole (the Map keeps one id): then the library's decode.
	for (let id = 0; id < tokens.length; id++) if (tokens[id] === undefined) return undefined;
	const added = new Set<string>();
	for (const token of tokenizer.get_added_tokens_decoder().values()) added.add(token.content);
	const bytes = decoder.byte_decoder;
	const utf8 = new TextDecoder('utf-8', { fatal: false, ignoreBOM: true });
	const slow = (ids: readonly number[]) =>
		tokenizer.decode([...ids], { skip_special_tokens: false, clean_up_tokenization_spaces: false });
	return (ids) => {
		if (ids.length === 0) return slow(ids); // the library refuses an empty list: the same error
		let text = '';
		let run: number[] = [];
		for (const id of ids) {
			const token = tokens[id];
			// An id outside the vocabulary (the library gives its unknown token): the library's decode.
			if (token === undefined) return slow(ids);
			if (added.has(token)) {
				if (run.length) text += utf8.decode(new Uint8Array(run));
				run = [];
				text += token;
			} else for (const c of token) run.push(bytes[c]!);
		}
		if (run.length) text += utf8.decode(new Uint8Array(run));
		return text;
	};
}
