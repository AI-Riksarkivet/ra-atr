/**
 * What the transcription worker needs from a tokenizer: the ids that steer the greedy loop, and ids to text.
 */
export interface LineTokenizer {
	/** The token the decoder starts from. */
	readonly startTokenId: number;
	readonly eosTokenId: number;
	readonly padTokenId: number;
	/**
	 * No run of this many tokens is written twice in a line (0: no such rule). A rule for word-piece models
	 * only: a character model repeats three characters in almost every line ("och ... och").
	 */
	readonly noRepeatNgramSize: number;
	/** Decode a sequence of token IDs to text. */
	decode(ids: number[]): string;
}

/** The tokenizer a model's tokenizer.json describes. */
export function createTokenizer(tokenizerJson: string): LineTokenizer {
	const data = JSON.parse(tokenizerJson);
	return data.type === 'byt5' ? new ByT5Tokenizer(data) : new BpeTokenizer(data);
}

/** The parts of a Hugging Face tokenizer.json that the BPE tokenizer reads. */
interface BpeTokenizerFile {
	model?: { vocab?: Record<string, number> };
	added_tokens?: Array<{ id: number; content: string }>;
}

/** The tokenizer.json that tools/export-trocr writes for a character model. */
interface ByT5TokenizerFile {
	type: 'byt5';
	/** id = byte + offset, for the ids that are not in added_tokens. */
	offset: number;
	bytes: number;
	/** Single tokens with a text of their own, by id (the special tokens, and Å Ä Ö å ä ö). */
	added_tokens: Record<string, string>;
	/** Ids that are never shown. */
	special_ids: number[];
	decoder_start_token_id: number;
	eos_token_id: number;
	pad_token_id: number;
}

/**
 * The character tokenizer of the Swedish Lion models (Hugging Face's ByT5Tokenizer): an id is one byte of the
 * text's UTF-8, shifted by `offset`, except for a few added tokens that stand for a whole character.
 *
 * Decoding follows the Python tokenizer: each run of byte tokens is decoded as UTF-8 on its own, bytes that do
 * not form a character are dropped, and an added token ends the run.
 */
export class ByT5Tokenizer implements LineTokenizer {
	readonly startTokenId: number;
	readonly eosTokenId: number;
	readonly padTokenId: number;
	readonly noRepeatNgramSize = 0;
	private offset: number;
	private bytes: number;
	private added: Map<number, string>;
	private special: Set<number>;
	private utf8 = new TextDecoder('utf-8', { ignoreBOM: true });

	constructor(data: ByT5TokenizerFile) {
		this.offset = data.offset;
		this.bytes = data.bytes;
		this.added = new Map(Object.entries(data.added_tokens).map(([id, text]) => [Number(id), text]));
		this.special = new Set(data.special_ids);
		this.startTokenId = data.decoder_start_token_id;
		this.eosTokenId = data.eos_token_id;
		this.padTokenId = data.pad_token_id;
	}

	decode(ids: number[]): string {
		let text = '';
		let run: number[] = [];
		const flush = () => {
			text += this.decodeBytes(run);
			run = [];
		};
		for (const id of ids) {
			if (this.special.has(id)) continue;
			const added = this.added.get(id);
			if (added !== undefined) {
				flush();
				text += added;
			} else if (id >= this.offset && id < this.offset + this.bytes) {
				run.push(id - this.offset);
			}
		}
		flush();
		return text;
	}

	/**
	 * UTF-8 to text, dropping bytes that form no character (Python's errors="ignore"). TextDecoder writes
	 * U+FFFD for such bytes, so a U+FFFD that the bytes do spell (EF BF BD) is taken out first and kept.
	 */
	private decodeBytes(bytes: number[]): string {
		let text = '';
		let start = 0;
		const part = (end: number) =>
			this.utf8.decode(new Uint8Array(bytes.slice(start, end))).replaceAll('\uFFFD', '');
		for (let i = 0; i + 2 < bytes.length; i++) {
			if (bytes[i] === 0xef && bytes[i + 1] === 0xbf && bytes[i + 2] === 0xbd) {
				text += part(i) + '\uFFFD';
				start = i + 3;
				i += 2;
			}
		}
		return text + part(bytes.length);
	}
}

/**
 * Byte-level BPE writes each byte of the text as one character: the inverse of GPT-2's bytes_to_unicode().
 * Printable bytes stand for themselves, the others are moved to U+0100 and up.
 */
function byteLevelDecoder(): Map<string, number> {
	const bs: number[] = [];
	for (let i = 0x21; i <= 0x7e; i++) bs.push(i); // ! to ~
	for (let i = 0xa1; i <= 0xac; i++) bs.push(i); // ¡ to ¬
	for (let i = 0xae; i <= 0xff; i++) bs.push(i); // ® to ÿ
	const cs = [...bs];
	let n = 0;
	for (let b = 0; b < 256; b++) {
		if (!bs.includes(b)) {
			bs.push(b);
			cs.push(256 + n);
			n++;
		}
	}
	const decoder = new Map<string, number>();
	for (let i = 0; i < bs.length; i++) decoder.set(String.fromCodePoint(cs[i]), bs[i]);
	return decoder;
}

/** The parts of a Hugging Face tokenizer.json that ByteLevelDecoder reads. */
interface ByteLevelTokenizerFile {
	model: { vocab: Record<string, number> };
	added_tokens?: Array<{ id: number; content: string; special?: boolean }>;
}

/**
 * Token ids to text for a byte-level BPE tokenizer as a language model has it (Qwen's, in MiniCPM-OCR), read
 * from the model's own tokenizer.json. The model writes the text; nothing is encoded here.
 *
 * As the Python tokenizer with skip_special_tokens: special tokens are left out, the other tokens' bytes are
 * joined and decoded as UTF-8, and bytes that form no character become U+FFFD.
 */
export class ByteLevelDecoder {
	private tokens = new Map<number, Uint8Array>();
	private special = new Set<number>();
	private utf8 = new TextDecoder('utf-8', { ignoreBOM: true });

	constructor(data: ByteLevelTokenizerFile) {
		const byteOf = byteLevelDecoder();
		const encoder = new TextEncoder();
		for (const [token, id] of Object.entries(data.model.vocab)) {
			const bytes: number[] = [];
			for (const ch of token) {
				const b = byteOf.get(ch);
				if (b !== undefined) bytes.push(b);
			}
			this.tokens.set(id, Uint8Array.from(bytes));
		}
		for (const added of data.added_tokens ?? []) {
			if (added.special) this.special.add(added.id);
			// An added token is its text as written, not byte-level characters.
			else this.tokens.set(added.id, encoder.encode(added.content));
		}
	}

	decode(ids: number[]): string {
		const parts: Uint8Array[] = [];
		let length = 0;
		for (const id of ids) {
			if (this.special.has(id)) continue;
			const bytes = this.tokens.get(id);
			if (!bytes) continue;
			parts.push(bytes);
			length += bytes.length;
		}
		const all = new Uint8Array(length);
		let at = 0;
		for (const bytes of parts) {
			all.set(bytes, at);
			at += bytes.length;
		}
		return this.utf8.decode(all);
	}
}

/**
 * Minimal BPE tokenizer for TrOCR decoding.
 * Parses HuggingFace tokenizer.json format.
 * Handles RoBERTa byte-level BPE: tokens are sequences of Unicode codepoints
 * that map to raw bytes, which must be reassembled into UTF-8.
 */
export class BpeTokenizer implements LineTokenizer {
	private vocab: Map<number, string>;
	private byteDecoder: Map<string, number>;
	readonly eosTokenId: number;
	readonly bosTokenId: number;
	readonly padTokenId: number;
	readonly noRepeatNgramSize = 3;

	get startTokenId(): number {
		return this.bosTokenId;
	}

	constructor(data: BpeTokenizerFile) {
		this.vocab = new Map();

		// Build id->token map from the vocab object
		const vocabObj: Record<string, number> = data.model?.vocab ?? {};
		for (const [token, id] of Object.entries(vocabObj)) {
			this.vocab.set(id, token);
		}

		// Also include added_tokens
		const addedTokens: Array<{ id: number; content: string }> = data.added_tokens ?? [];
		for (const t of addedTokens) {
			this.vocab.set(t.id, t.content);
		}

		// RoBERTa special token IDs
		this.bosTokenId = 0;
		this.padTokenId = 1;
		this.eosTokenId = 2;

		this.byteDecoder = byteLevelDecoder();
	}

	/** Decode a single token ID to its raw BPE string (for streaming display). */
	decodeToken(id: number): string | null {
		if (id === this.bosTokenId || id === this.eosTokenId || id === this.padTokenId) {
			return null;
		}
		const token = this.vocab.get(id);
		if (!token) return null;
		// Convert byte-level BPE token to actual bytes, then to UTF-8 string
		return this.bytesToString(token);
	}

	/** Decode a sequence of token IDs to text. */
	decode(ids: number[]): string {
		// Collect all raw BPE characters, then convert to bytes in one pass
		// This handles multi-byte UTF-8 chars that may span token boundaries
		let raw = '';
		for (const id of ids) {
			if (id === this.bosTokenId || id === this.eosTokenId || id === this.padTokenId) continue;
			const token = this.vocab.get(id);
			if (token) raw += token;
		}
		return this.bytesToString(raw);
	}

	/** Convert a BPE token string (using RoBERTa's byte mapping) to a UTF-8 string. */
	private bytesToString(bpeStr: string): string {
		const bytes: number[] = [];
		for (const ch of bpeStr) {
			const b = this.byteDecoder.get(ch);
			if (b !== undefined) {
				bytes.push(b);
			}
		}
		return new TextDecoder().decode(new Uint8Array(bytes));
	}
}
