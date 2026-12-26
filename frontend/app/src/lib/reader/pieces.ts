/** ra-atr's own: the pieces of the reader's tokenizer, which tell where in the answer each token stands (`tokenSpans`). */
import { ByteLevelDecoder, type Tokenizer } from '@huggingface/tokenizers';
import type { Pieces } from '@ra-atr/reading';

/** Undefined for a tokenizer that is no byte-level one. */
export function piecesOf(tokenizer: Tokenizer): Pieces | undefined {
	const decoder = tokenizer.decoder;
	if (!(decoder instanceof ByteLevelDecoder)) return undefined;
	const tokens: string[] = [];
	for (const [token, id] of tokenizer.get_vocab(true)) tokens[id] = token;
	const added = new Set<string>();
	for (const token of tokenizer.get_added_tokens_decoder().values()) added.add(token.content);
	return { token: (id) => tokens[id], added, bytes: decoder.byte_decoder };
}
