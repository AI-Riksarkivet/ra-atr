/**
 * Names that a small model finds in the text of a page. It is asked for kinds by their names, so it can look for what a
 * person has a kind of their own for, too. Here the question is made ready, and what the model says becomes tags of
 * whole words.
 */

const REPO = 'Gabriel/gliner2.5-swe-historical-ner-onnx';
const REVISION = '7326311d44e7591612da4739a56a23e06230d839';
const at = (file: string): string => `https://huggingface.co/${REPO}/resolve/${REVISION}/${file}`;

/** Where the model and its vocabulary are published. They belong together. */
export const TAGGER_FILES = {
	model: at('model_q4.onnx'),
	vocabulary: at('vocabulary.json'),
} as const;
/** What they weigh together, in megabytes. */
export const TAGGER_SIZE = 126;

/** A kind of name to look for. */
export interface Wanted {
	readonly kind: string;
	/** What it is, in a few words, where its name does not say enough. */
	readonly what?: string;
	/** How sure the model has to be, of 1. */
	readonly from: number;
}

/**
 * The kinds that the model has learned from texts that people had tagged: what they are, in the words that it learned
 * them by, and how sure it has to be.
 */
const LEARNED: Readonly<Record<string, Omit<Wanted, 'kind'>>> = {
	person: { what: 'Names of people, with their title or trade', from: 0.3 },
	place: { what: 'Names of countries, towns, parishes, farms, streets and waters', from: 0.4 },
	date: { what: 'Dates, days, months and years', from: 0.4 },
	occupation: { what: 'Trades, titles and offices', from: 0.75 },
	organisation: { what: 'Companies, authorities, schools and societies', from: 0.55 },
	money: { what: 'Sums of money and prices', from: 0.8 },
};
export const LEARNED_KINDS: readonly string[] = Object.keys(LEARNED);

/** How to ask for a kind: one that a person has made is asked for by its name alone. */
export const wantedOf = (kind: string): Wanted => ({ kind, ...(LEARNED[kind] ?? { from: 0.5 }) });

/** Words of a line that the model takes for a name, by their places among its words; `to` is the one after the last. */
export interface Suggestion {
	/** The place of the line among those that were given. */
	readonly line: number;
	readonly kind: string;
	readonly from: number;
	readonly to: number;
}

/** The words that the model reads at a time. */
const WORDS = 120;
/** The most parts that a name can have. */
const LONGEST_NAME = 24;
/**
 * The places where a name may begin, and those where one may end, that are looked at in a piece: the likeliest. The model
 * has learned to judge what lies between such places alone. Asked of any words, it takes half a sentence for a person.
 */
const PLACES = 32;
/** The kinds that are asked for at a time. */
export const TAGGER_KINDS = 16;
/**
 * What a piece never goes over, by the names that the model has for its sizes: `s` ids, `l` parts of the text, `q` kinds
 * and `c` spans. A graphics card is always given as much, filled up with nothing: it then knows all sizes beforehand,
 * and takes a third of the time (0.6 s in place of 1.7 s for a page of 410 words, NVIDIA Blackwell, 29 December 2026).
 */
export const TAGGER_SIZES = { s: 448, l: 192, q: TAGGER_KINDS, c: 192 * LONGEST_NAME } as const;

/** Marks the beginning of a word in the vocabulary. */
const BEGINS = '▁';
/** Added to the least likely piece, for letters that are in none. */
const UNKNOWN = -10;

/** The vocabulary, as it is published: each piece, in the order of its id, with how likely it is. */
export interface Vocabulary {
	readonly unk_id: number;
	readonly vocab: readonly (readonly [piece: string, likely: number])[];
}

/** Cuts words into the pieces that are the likeliest together (Unigram). */
export class WordCutter {
	#known = new Map<string, readonly number[]>();
	#pieces: ReadonlyMap<string, { readonly id: number; readonly likely: number }>;
	#unknown: { readonly id: number; readonly likely: number };
	#longest = 0;

	constructor({ unk_id, vocab }: Vocabulary) {
		let least = 0;
		for (const [piece, likely] of vocab) {
			this.#longest = Math.max(this.#longest, piece.length);
			least = Math.min(least, likely);
		}
		this.#pieces = new Map(vocab.map(([piece, likely], id) => [piece, { id, likely }]));
		this.#unknown = { id: unk_id, likely: least + UNKNOWN };
	}

	/** A sign of the model's own, such as `[E]`. */
	id(piece: string): number {
		const known = this.#pieces.get(piece);
		if (!known) throw new Error(`The vocabulary has no ${piece}`);
		return known.id;
	}

	cut(word: string): readonly number[] {
		let ids = this.#known.get(word);
		if (!ids) this.#known.set(word, (ids = this.#likeliest(BEGINS + word.normalize('NFC'))));
		return ids;
	}

	#likeliest(text: string): number[] {
		/** The best way to each place in the text. */
		const best: ({ sum: number; from: number; id: number } | undefined)[] = [
			{ sum: 0, from: 0, id: -1 },
		];
		for (let from = 0; from < text.length; from++) {
			const here = best[from];
			if (!here) continue;
			const reach = (to: number, { id, likely }: { id: number; likely: number }): void => {
				const sum = here.sum + likely;
				if (sum > (best[to]?.sum ?? -Infinity)) best[to] = { sum, from, id };
			};
			const letter = text.codePointAt(from)! > 0xffff ? 2 : 1;
			for (let to = from + 1; to <= Math.min(text.length, from + this.#longest); to++) {
				const piece = this.#pieces.get(text.slice(from, to));
				if (piece) reach(to, piece);
				else if (to === from + letter) reach(to, this.#unknown);
			}
		}
		const ids: number[] = [];
		for (let to = text.length; to > 0; to = best[to]!.from) {
			const { id } = best[to]!;
			if (id !== this.#unknown.id || ids.at(-1) !== id) ids.push(id);
		}
		return ids.reverse();
	}
}

/** A word as the model reads it, with the places in the lines that it stands on: two where a line's end divides it. */
interface Word {
	readonly text: string;
	readonly at: readonly { readonly line: number; readonly word: number }[];
}

function wordsOf(lines: readonly string[]): Word[] {
	const words: Word[] = [];
	for (const [line, text] of lines.entries())
		for (const [word, own] of (text.match(/\S+/g) ?? []).entries()) {
			const before = words.at(-1);
			const isDivided =
				word === 0 &&
				before?.at.at(-1)!.line === line - 1 &&
				/\p{L}[-=¬]$/u.test(before.text) &&
				/^\p{Ll}/u.test(own);
			if (isDivided)
				words[words.length - 1] = {
					text: before.text.slice(0, -1) + own,
					at: [...before.at, { line, word }],
				};
			else words.push({ text: own, at: [{ line, word }] });
		}
	return words;
}

const LETTER = String.raw`[\p{L}\p{N}\p{M}_\u200c\u200d]`;
/** What the model takes for a word: an address, letters and digits also over a hyphen, or a sign alone. */
const PARTS = new RegExp(
	String.raw`https?://\S+|www\.\S+|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|@[a-z0-9_]+|${LETTER}+(?:[-_]${LETTER}+)*|\S`,
	'giu',
);

/** What the model is given at a time. */
export interface TaggerPiece {
	readonly ids: readonly number[];
	/** Where in `ids` each kind stands. */
	readonly kinds: readonly number[];
	/** Where in `ids` each part of the text begins. */
	readonly starts: readonly number[];
	/** The parts that may be a name together, from and to, one pair after the other. */
	readonly spans: readonly number[];
	readonly parts: readonly string[];
	/** The word that each part is of. */
	readonly wordOf: readonly number[];
	readonly words: readonly Word[];
}

/** What comes before the text: the kinds, with what they are. */
function question(wanted: readonly Wanted[], cutter: WordCutter) {
	const cut = (text: string): number[] =>
		(text.match(/\S+/g) ?? []).flatMap((word) => cutter.cut(word));
	const ids = [...cut('('), cutter.id('[P]'), ...cut('entities')];
	for (const { kind, what } of wanted)
		if (what) ids.push(cutter.id('[DESCRIPTION]'), ...cut(`${kind}: ${what}`));
	ids.push(...cut('('));
	const kinds = wanted.map(({ kind }) => {
		ids.push(cutter.id('[E]'), ...cut(kind));
		return ids.lastIndexOf(cutter.id('[E]'));
	});
	ids.push(...cut(')'), ...cut(')'), cutter.id('[SEP_TEXT]'));
	return { ids, kinds };
}

/** The text of a page in the pieces that the model reads, each ended after a sentence where there is one. */
export function taggerPieces(
	lines: readonly string[],
	wanted: readonly Wanted[],
	cutter: WordCutter,
): TaggerPiece[] {
	const all = wordsOf(lines);
	if (wanted.length === 0 || all.length === 0) return [];
	const asked = question(wanted, cutter);
	const pieces: TaggerPiece[] = [];
	const sizes = all.map(({ text }) => {
		const parts = text.match(PARTS) ?? [];
		return { parts: parts.length, ids: parts.flatMap((part) => cutter.cut(part)).length };
	});
	// One place is for the full stop that is added where the text has none.
	const [mostIds, mostParts] = [TAGGER_SIZES.s - asked.ids.length - 2, TAGGER_SIZES.l - 1];
	for (let from = 0; from < all.length;) {
		let to = from;
		for (let ids = 0, parts = 0; to < Math.min(all.length, from + WORDS); to++) {
			ids += sizes[to]!.ids;
			parts += sizes[to]!.parts;
			if (ids > mostIds || parts > mostParts) break;
		}
		if (to === from) {
			// A single word that is longer than all that the model reads at a time: no name.
			from++;
			continue;
		}
		if (to < all.length)
			for (let stop = to; stop > from + (to - from) / 2; stop--)
				if (/[.;!?]$/.test(all[stop - 1]!.text)) {
					to = stop;
					break;
				}
		pieces.push(pieceOf(all.slice(from, to), asked, cutter));
		from = to;
	}
	return pieces;
}

function pieceOf(
	words: readonly Word[],
	asked: ReturnType<typeof question>,
	cutter: WordCutter,
): TaggerPiece {
	const parts: string[] = [];
	const wordOf: number[] = [];
	for (const [word, { text }] of words.entries())
		for (const part of text.match(PARTS) ?? []) {
			parts.push(part);
			wordOf.push(word);
		}
	// It has learned from texts that end so.
	if (!/[.!?]$/.test(parts.at(-1)!)) {
		parts.push('.');
		wordOf.push(words.length - 1);
	}
	const ids = [...asked.ids];
	const starts = parts.map((part) => {
		const start = ids.length;
		ids.push(...cutter.cut(part));
		return start;
	});
	const spans: number[] = [];
	for (let from = 0; from < parts.length; from++)
		for (let to = from + 1; to <= Math.min(parts.length, from + LONGEST_NAME); to++)
			spans.push(from, to);
	return { ids, kinds: asked.kinds, starts, spans, parts, wordOf, words };
}

/** What the model is given for a piece, by the names of its inputs: the numbers, and their sizes. */
export function taggerInputs(
	{ ids, starts, kinds, spans }: TaggerPiece,
	isFilledUp: boolean,
): Record<string, { readonly numbers: readonly number[]; readonly dims: readonly number[] }> {
	const { s, l, q, c } = TAGGER_SIZES;
	const upTo = (size: number, numbers: readonly number[]): readonly number[] =>
		isFilledUp ? [...numbers, ...Array<number>(size - numbers.length).fill(0)] : numbers;
	const row = (numbers: readonly number[]) => ({ numbers, dims: [numbers.length] });
	const whole = (numbers: readonly number[]) => ({ numbers, dims: [1, numbers.length] });
	const areReal = (numbers: readonly number[]) => numbers.map(() => 1);
	// Those that fill up are of the first part alone. Nobody reads what the model says of them.
	const pairs = isFilledUp
		? [...spans, ...Array.from({ length: 2 * c - spans.length }, (_, i) => i % 2)]
		: spans;
	return {
		ids: whole(upTo(s, ids)),
		ids_mask: whole(upTo(s, areReal(ids))),
		words: row(upTo(l, starts)),
		words_mask: row(upTo(l, areReal(starts))),
		kinds: row(upTo(q, kinds)),
		kinds_mask: row(upTo(q, areReal(kinds))),
		spans: { numbers: pairs, dims: [pairs.length / 2, 2] },
	};
}

interface Name {
	readonly kind: string;
	/** By the places of its words. */
	readonly from: number;
	readonly to: number;
	/** What the model says of it: the more, the surer. */
	readonly says: number;
}

const meet = (a: Name, b: Name): boolean => a.from < b.to && b.from < a.to;

/** The surest names, none over another. */
function surest(names: readonly Name[], taken: readonly Name[] = []): Name[] {
	const kept = [...taken];
	for (const name of names.toSorted((a, b) => b.says - a.says))
		if (!kept.some((other) => meet(name, other))) kept.push(name);
	return kept;
}

/**
 * A word has one tag at most, but the model has "Erich Larsson from Näs" as a person and Näs as a place in it. Where
 * another name ends the person's, that one stops before it; elsewhere the person has the words.
 */
function apart(people: readonly Name[], others: readonly Name[], words: readonly Word[]): Name[] {
	const names = people.map((person): Name => {
		const inside = others.find(
			({ from, to }) => from > person.from && from < person.to && to >= person.to,
		);
		if (!inside) return person;
		let to = inside.from;
		// What leads to the place, such as "from" or "in", is of neither.
		while (to > person.from + 1 && /^\p{Ll}/u.test(words[to - 1]!.text)) to--;
		return { ...person, to };
	});
	return surest(others, names).sort((a, b) => a.from - b.from);
}

/** What the model says of a piece, by the names of its outputs: numbers for each kind, and for each that filled them up. */
export interface TaggerAnswers {
	/** Of each span. */
	readonly out: ArrayLike<number>;
	/** Of each place between two parts, and before the first and after the last: that a name begins there, or ends. */
	readonly begins: ArrayLike<number>;
	readonly ends: ArrayLike<number>;
}

/** The likeliest of the places, whatever kind it is that begins or ends there. */
function likeliest(says: ArrayLike<number>, places: number, kinds: number, each: number) {
	const best = Array.from({ length: places }, (_, place) =>
		Math.max(...Array.from({ length: kinds }, (_, k) => says[place * each + k]!)),
	);
	const order = best.map((_, place) => place).sort((a, b) => best[b]! - best[a]!);
	return new Set(order.slice(0, PLACES));
}

/** The names in a piece of text, from what the model says of it. */
export function suggestionsIn(
	{ out, begins, ends }: TaggerAnswers,
	{ spans, parts, wordOf, words }: TaggerPiece,
	wanted: readonly Wanted[],
	isFilledUp = false,
): Suggestion[] {
	const each = isFilledUp ? TAGGER_SIZES.q : wanted.length;
	const places = parts.length + 1;
	const mayBegin = likeliest(begins, places, wanted.length, each);
	const mayEnd = likeliest(ends, places, wanted.length, each);
	const names = wanted.flatMap(({ kind, from }, k) => {
		const enough = Math.log(from / (1 - from));
		const all: Name[] = [];
		for (let i = 0; i < spans.length / 2; i++) {
			const sure = out[i * each + k]!;
			if (sure < enough) continue;
			const [first, end] = [spans[2 * i]!, spans[2 * i + 1]!];
			if (!mayBegin.has(first) || !mayEnd.has(end)) continue;
			all.push({ kind, from: wordOf[first]!, to: wordOf[end - 1]! + 1, says: sure });
		}
		return surest(all);
	});
	const isPerson = ({ kind }: Name): boolean => kind === 'person';
	const others = names.filter((name) => !isPerson(name));
	return apart(names.filter(isPerson), others, words).flatMap(({ kind, from, to }) => {
		const parts: { line: number; kind: string; from: number; to: number }[] = [];
		for (const { line, word } of words.slice(from, to).flatMap(({ at }) => at)) {
			const last = parts.at(-1);
			if (last?.line === line) last.to = word + 1;
			else parts.push({ line, kind, from: word, to: word + 1 });
		}
		return parts;
	});
}
