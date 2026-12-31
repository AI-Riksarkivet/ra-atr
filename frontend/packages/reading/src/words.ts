/**
 * The words of a reading: how sure the model was of each, and about where it stands.
 *
 * The place comes from the reader's own attention: where the model looked on the picture while it wrote the word. It is
 * the first half of `serving/word_boxes.py` ported, with its numbers (words.test.ts compares them): a file of the model's
 * repository (Gabriel/diffu-nemotron-parse-htr at 2a74cdf, OpenMDW-1.1).
 *
 * The decoder says for each token which image cells it looked at (`Look`; how it is computed is said in
 * tools/reader-decoder/add_outputs.py). Cell k is row k // C, column k % C of a grid of 16 x 64 pixel cells on the
 * model's canvas. A word's tokens are those whose characters overlap it, and the cell that a token looked at most marks
 * where its letters begin.
 *
 * Upstream goes on to move each box's sides over the ink beside it. Here that is left to `word-places/`,
 * which lays a whole line's words on its ink at once: a word looked for in the wrong place then finds its own.
 */
import type { Looked } from '@ra-atr/document';
import { type About, blocksIn } from './answer.ts';
import type { Span } from './cleaning.ts';

type Quad = [number, number, number, number];

/** A word of the reading. */
export interface ReaderWord {
	text: string;
	/** Its block among the answer's; one that the model did not close is the last. */
	block: number;
	/** Its line among those of the block. */
	line: number;
	/** The probability the model gave the whole of it, 0 to 1. */
	certainty: number;
	/**
	 * About where it stands, from where the model looked while it wrote it: [x0, y0, x1, y1] in pixels of the picture that
	 * was read. Where to look for its ink, and nothing to show or export as it is. Unset when the model does not say.
	 */
	box?: Quad;
	/** Where the model looked while it wrote it, in the same pixels; unset with `box`. */
	looked?: Looked;
	/** What else it may be, the likeliest first; unset where the model was sure of it, or does not say. */
	others?: readonly string[];
}

/**
 * Where the model looked while it wrote a token: cells of the picture with their shares of its attention, the largest
 * first.
 */
export type Look = readonly (readonly [cell: number, share: number])[];

/** What else the tokens `from` up to `to` of an answer may be: other words, the likeliest first. */
export interface Others {
	readonly from: number;
	readonly to: number;
	readonly words: readonly string[];
}

const CELL_HEIGHT = 16;
export const CELL_WIDTH = 64;
/** A token's letters reach this far past the left edge of its cell, in cells: the middle of many known words. */
const PAST_CELL = 0.85;
/** A line to write on, which is no word. */
const LEADER = /^_+$/;

/** What a token stands for: a byte-level piece, or an added token's own text. */
export interface Pieces {
	token: (id: number) => string | undefined;
	added: ReadonlySet<string>;
	/** The byte-level alphabet: a character of a piece -> its byte. */
	bytes: Readonly<Record<string, number>>;
}

/** Tokens that `answerOf` takes out of the answer. */
const DROPPED = new Set(['</s>', '<s>', '<pad>']);

/**
 * The answer that `ids` decode to, and each token's range in it. A character whose bytes are spread over several
 * tokens belongs to the one with its first byte.
 */
export function tokenSpans(
	ids: readonly number[],
	pieces: Pieces,
): { text: string; spans: Span[] } {
	const utf8 = new TextDecoder('utf-8', { fatal: false, ignoreBOM: true });
	const spans: Span[] = [];
	let text = '';
	let run: number[] = [];
	let runLengths: number[] = [];
	const closeRun = () => {
		const start = text.length;
		text += utf8.decode(new Uint8Array(run));
		let at = start;
		for (const length of runLengths) {
			// Bytes that are no UTF-8 decode to another number of characters: kept inside the run.
			const end = Math.min(at + length, text.length);
			spans.push([at, end]);
			at = end;
		}
		run = [];
		runLengths = [];
	};
	for (const id of ids) {
		const token = pieces.token(id) ?? '';
		if (pieces.added.has(token)) {
			closeRun();
			const own = DROPPED.has(token) ? '' : token;
			spans.push([text.length, text.length + own.length]);
			text += own;
			continue;
		}
		let length = 0;
		for (const c of token) {
			const byte = pieces.bytes[c]!;
			run.push(byte);
			// A first byte starts a character; one of four bytes is two UTF-16 units.
			if ((byte & 0xc0) !== 0x80) length += byte >= 0xf0 ? 2 : 1;
		}
		runLengths.push(length);
	}
	closeRun();
	return { text, spans };
}

/** A token that is a mark of the model's own. */
const SPECIAL = /^<[^\s<>]+>$/;

/**
 * The range of each token in `text`, from the tokens' own texts, as a server gives them; undefined when they are not
 * what the text is made of. A character spread over several tokens is the last one's there, and the others' texts are
 * empty: it is theirs together here. One that the model did not finish is no token's there, only a mark in the text. A
 * token's text may lack the space it begins with, the first one's may have one that the text has not, and the one that
 * ends an answer may be no part of its text.
 */
export function spansIn(text: string, tokens: readonly string[]): Span[] | undefined {
	const spans: Span[] = [];
	let at = 0;
	/** The first of the tokens that wait for the one that has their character. */
	let waiting = 0;
	for (const [i, given] of tokens.entries()) {
		const token = at === 0 && !text.startsWith(given) ? given.trimStart() : given;
		if (token === '' || token.includes('\ufffd')) continue;
		let start = at;
		let unfinished: number | undefined;
		while (!text.startsWith(token, start) && /[\s\ufffd]/.test(text[start] ?? '')) {
			if (text[start] === '\ufffd') unfinished ??= start;
			start++;
		}
		if (!text.startsWith(token, start)) {
			if (SPECIAL.test(token)) continue;
			return undefined;
		}
		at = start + token.length;
		while (waiting < i) spans[waiting++] = [unfinished ?? start, at];
		spans[waiting++] = [start, at];
	}
	while (waiting < tokens.length) spans[waiting++] = [at, text.length];
	return /^[\s\ufffd]*$/.test(text.slice(at)) ? spans : undefined;
}

interface Word {
	text: string;
	/** Its block among the answer's, one that was not closed being the last. */
	block: number;
	/** Its line among the block's. */
	line: number;
	/** Where each of its characters stands in the raw answer. */
	at: number[];
}

/** The words of the answer, as they stand on the page. */
export const layout = (raw: string, about?: About): Word[] =>
	blocksIn(raw, about).flatMap(({ lines }, block) =>
		lines.flatMap(({ text: shown, at }, line) =>
			[...shown.matchAll(/\S+/g)]
				.filter(({ 0: word }) => !LEADER.test(word))
				.map(({ 0: word, index }) => ({
					text: word,
					block,
					line,
					at: at.slice(index, index + word.length),
				})),
		),
	);

/** Each word's tokens: those that one of its characters came from. Both lists are in the answer's order. */
export function wordMembers(
	spans: readonly Span[],
	words: readonly { at: readonly number[] }[],
): number[][] {
	let first = 0;
	return words.map(({ at }) => {
		const members: number[] = [];
		for (const place of at) {
			while (first < spans.length && spans[first]![1] <= place) first++;
			for (
				let j = Math.max(first, (members.at(-1) ?? -1) + 1);
				j < spans.length && spans[j]![0] <= place;
				j++
			)
				if (spans[j]![1] > place) members.push(j);
		}
		return members;
	});
}

/** The canvas the cells lie on, and how it maps to the picture. */
export interface Geometry {
	/** The picture on the canvas before padding: [width, height]. */
	content: [number, number];
	/** Cells in a row. */
	cols: number;
	/** Picture pixels a canvas pixel, along x and y. */
	scale: [number, number];
}

/** About where a word stands, in picture pixels, from its tokens' cells (at least one) in their order. */
export function wordGeometry(cells: readonly number[], geo: Geometry): Quad {
	const [width, height] = geo.content;
	const [sx, sy] = geo.scale;
	const [first, last] = [cells[0]!, cells.at(-1)!].map((k) => k % geo.cols) as [number, number];
	const rows = cells.map((k) => Math.floor(k / geo.cols));
	const y = (rows.reduce((a, b) => a + b, 0) / rows.length + 0.5) * CELL_HEIGHT;
	return [
		first * CELL_WIDTH * sx,
		Math.max(y - CELL_HEIGHT, 0) * sy,
		Math.min((Math.max(first, last) + PAST_CELL) * CELL_WIDTH, width) * sx,
		Math.min(y + CELL_HEIGHT, height) * sy,
	];
}

/** Every spot that the model looked at while it wrote these tokens, each with the most that one of them gave it. */
export function lookedAt(looks: readonly Look[], { cols, scale: [sx, sy] }: Geometry): Looked {
	const shares = new Map<number, number>();
	for (const [cell, share] of looks.flat())
		shares.set(cell, Math.max(share, shares.get(cell) ?? 0));
	const spot: [number, number] = [CELL_WIDTH * sx, CELL_HEIGHT * sy];
	const at = Float32Array.from(
		[...shares].flatMap(([cell, share]) => [
			((cell % cols) + 0.5) * spot[0],
			(Math.floor(cell / cols) + 0.5) * spot[1],
			share,
		]),
	);
	return { spot, at };
}

/** An answer token by token, each with its range in the text they make. */
export interface Tokens {
	text: string;
	spans: readonly Span[];
	/** The logarithm of the probability the model gave each. */
	logProbs: readonly number[];
	/** Where the model looked for each, and how the image cells lie on the picture. */
	looks?: { of: readonly Look[]; geometry: Geometry } | undefined;
	/** What else some of its words may be. */
	others?: readonly Others[] | undefined;
}

/**
 * The words of a reading, or undefined when its tokens and its answer do not fit together: no words are better than
 * wrong ones. `about`: what its blocks were made with (`splitBlocks`).
 */
export function readerWords(
	raw: string,
	{ text, spans, logProbs, looks, others = [] }: Tokens,
	about?: About,
): ReaderWord[] | undefined {
	const counted = [spans, logProbs, ...(looks ? [looks.of] : [])];
	if (text !== raw || counted.some((list) => list.length !== spans.length)) return undefined;
	const words = layout(text, about);
	const members = wordMembers(spans, words);
	// Every character came from a token, so this holds unless the text has broken bytes in it.
	if (members.some((own) => own.length === 0)) return undefined;
	/** They are of this word alone: with a sign of the answer's own beside it in the same tokens, they are of both. */
	const othersOf = (word: string, own: readonly number[]) =>
		others.find(
			({ from, to }) =>
				from <= own[0]! &&
				own.at(-1)! < to &&
				text.slice(spans[from]![0], spans[to - 1]![1]).trim() === word,
		)?.words;
	const tenth = (v: number) => Math.round(v * 10) / 10;
	return words.map(({ text: word, block, line }, i) => {
		const own = members[i]!;
		const others = othersOf(word, own);
		const about = {
			text: word,
			block,
			line,
			certainty: Math.exp(own.reduce((sum, j) => sum + logProbs[j]!, 0)),
			...(others && { others }),
		};
		if (!looks) return about;
		const { of, geometry } = looks;
		const most = own.map((j) => of[j]![0]![0]);
		return {
			...about,
			box: wordGeometry(most, geometry).map(tenth) as Quad,
			looked: lookedAt(
				own.map((j) => of[j]!),
				geometry,
			),
		};
	});
}
