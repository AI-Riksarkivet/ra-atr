/**
 * People, places and dates that a small model finds in the text of a page. It says of each word whether a name of some
 * kind begins with it or goes on; here its text is made ready for it, and what it says becomes tags of whole words.
 */

const REPO = 'Gabriel/bert-base-cased-swe-historical-ner-onnx';
const REVISION = 'a25c9036ef03a0209a46f77138167555fbee2074';
const at = (file: string): string => `https://huggingface.co/${REPO}/resolve/${REVISION}/${file}`;

/** Where the model and its vocabulary are published. They belong together, and to `KINDS`. */
export const TAGGER_FILES = { model: at('tagger.onnx'), vocabulary: at('vocab.txt') } as const;
/** What they weigh together, in megabytes. */
export const TAGGER_SIZE = 136;

/** The kinds that the model knows, in the order of what it says. Only the first three are asked for. */
const KINDS = ['person', 'place', 'date', 'occupation', 'organisation', 'money'] as const;
export type SuggestedKind = 'person' | 'place' | 'date';

/** Words of a line that the model takes for a name, by their places among its words; `to` is the one after the last. */
export interface Suggestion {
	/** The place of the line among those that were given. */
	readonly line: number;
	readonly kind: SuggestedKind;
	readonly from: number;
	readonly to: number;
}

/** The words that the model reads at a time: it has learned from pieces of this length. */
const WORDS = 120;
/** The most pieces of words that it can take, without the signs for beginning and end. */
const PIECES = 510;

/** A digit ends its piece. */
const PARTS = /[^\p{Nd}]*\p{Nd}|[^\p{Nd}]+/gu;
const SIGN = /[\p{P}$+<=>^`|~]/u;
/** A sign stands alone. */
const SIGNS = /[\p{P}$+<=>^`|~]|[^\p{P}$+<=>^`|~]+/gu;
const LONGEST = 100;

interface Cut {
	readonly ids: readonly number[];
	/** Which of them speaks for the word: its first letters, not the bracket before them. */
	readonly speaks: number;
}

/** Cuts words as the model's vocabulary has them (WordPiece). `vocabulary`: a piece on each line. */
export class WordCutter {
	#known = new Map<string, Cut>();
	#vocabulary: ReadonlyMap<string, number>;

	constructor(vocabulary: string) {
		this.#vocabulary = new Map(vocabulary.split('\n').map((piece, id) => [piece, id]));
	}

	id(piece: string): number {
		const id = this.#vocabulary.get(piece);
		if (id === undefined) throw new Error(`The vocabulary has no ${piece}`);
		return id;
	}

	cut(word: string): Cut {
		const known = this.#known.get(word);
		if (known) return known;
		const parts = (word.normalize('NFKC').match(PARTS) ?? [])
			.flatMap((part) => part.match(SIGNS) ?? [])
			.flatMap((part) => part.match(/\S+/g) ?? []);
		const pieces = parts.map((part) => this.#greedy(part));
		const first = parts.findIndex((part) => !SIGN.test(part));
		const cut = {
			ids: pieces.flat(),
			speaks: pieces.slice(0, Math.max(0, first)).flat().length,
		};
		this.#known.set(word, cut);
		return cut;
	}

	#greedy(part: string): number[] {
		const letters = [...part];
		const unknown = [this.id('[UNK]')];
		if (letters.length > LONGEST) return unknown;
		const ids: number[] = [];
		for (let from = 0; from < letters.length;) {
			let to = letters.length;
			let id: number | undefined;
			for (; to > from; to--) {
				id = this.#vocabulary.get((from > 0 ? '##' : '') + letters.slice(from, to).join(''));
				if (id !== undefined) break;
			}
			if (id === undefined) return unknown;
			ids.push(id);
			from = to;
		}
		return ids;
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

/** What the model is given at a time. */
export interface TaggerPiece {
	readonly ids: readonly number[];
	/** By word: which of the ids speaks for it. */
	readonly speaks: readonly number[];
	readonly words: readonly Word[];
}

/** The text of a page in the pieces that the model reads, each ended after a sentence where there is one. */
export function taggerPieces(lines: readonly string[], cutter: WordCutter): TaggerPiece[] {
	const words = wordsOf(lines);
	const [begin, end] = [cutter.id('[CLS]'), cutter.id('[SEP]')];
	const pieces: TaggerPiece[] = [];
	for (let from = 0; from < words.length;) {
		let to = from;
		for (let room = PIECES; to < Math.min(words.length, from + WORDS); to++) {
			room -= cutter.cut(words[to]!.text).ids.length;
			if (room < 0 && to > from) break;
		}
		if (to < words.length)
			for (let stop = to; stop > from + (to - from) / 2; stop--)
				if (/[.;!?]$/.test(words[stop - 1]!.text)) {
					to = stop;
					break;
				}
		const own = words.slice(from, to);
		const ids = [begin];
		const speaks = own.map(({ text }) => {
			const cut = cutter.cut(text);
			const at = ids.length + cut.speaks;
			ids.push(...cut.ids);
			return Math.min(at, PIECES);
		});
		pieces.push({ ids: [...ids.slice(0, PIECES + 1), end], speaks, words: own });
		from = to;
	}
	return pieces;
}

interface Name {
	readonly kind: SuggestedKind;
	readonly from: number;
	readonly to: number;
}

/** The names of a kind, by the places of their words. For each word the model says: none, begins, goes on. */
function namesOf(says: ArrayLike<number>, { speaks }: TaggerPiece, kind: SuggestedKind): Name[] {
	const names: Name[] = [];
	let from = -1;
	const close = (to: number): void => {
		if (from >= 0) names.push({ kind, from, to });
		from = -1;
	};
	for (const [word, id] of speaks.entries()) {
		const at = (id * KINDS.length + KINDS.indexOf(kind)) * 3;
		const none = says[at]!;
		const begins = says[at + 1]!;
		const goesOn = says[at + 2]!;
		if (none >= begins && none >= goesOn) close(word);
		else {
			if (begins > goesOn) close(word);
			if (from < 0) from = word;
		}
	}
	close(speaks.length);
	return names;
}

/**
 * A word has one tag at most, but the model has "Erich Larsson from Näs" as a person and Näs as a place in it. Where a
 * place or a date ends the person's name, the name stops before it; elsewhere the person has the words.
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
	for (const other of others)
		if (!names.some(({ from, to }) => from < other.to && other.from < to)) names.push(other);
	return names.sort((a, b) => a.from - b.from);
}

/** The names in a piece of text, from what the model says of it: three numbers for each kind, for each of its ids. */
export function suggestionsIn(says: ArrayLike<number>, piece: TaggerPiece): Suggestion[] {
	const people = namesOf(says, piece, 'person');
	const others = [...namesOf(says, piece, 'place'), ...namesOf(says, piece, 'date')];
	return apart(people, others, piece.words).flatMap(({ kind, from, to }) => {
		const parts: { line: number; kind: SuggestedKind; from: number; to: number }[] = [];
		for (const { line, word } of piece.words.slice(from, to).flatMap(({ at }) => at)) {
			const last = parts.at(-1);
			if (last?.line === line) last.to = word + 1;
			else parts.push({ line, kind, from: word, to: word + 1 });
		}
		return parts;
	});
}
