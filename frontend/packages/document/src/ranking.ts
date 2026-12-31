/**
 * Which pages of many fit a question best, by its words: BM25 over short passages. What is counted is not whole words but
 * parts of them, four letters long, as their spelling is evened out for comparing (`spelling.ts`): "Wexiö" is "Växjö" then,
 * and a word in which the model misread a letter still has most of its parts.
 *
 * There is no index. The parts are counted in the text itself at every search: a million words are gone through in a
 * tenth of a second, and take 73 MB with all that belongs to them, where an index took 335 MB.
 */
import type { Page } from './page.ts';
import { fromNear, inLines, runOf, type FoundLine, type Range } from './search.ts';
import { spelled } from './spelling.ts';

/** A passage ends with the line in which it has come to so many words. */
const PASSAGE = 60;
const PART = 4;
const WORDS = /[\p{L}\p{N}]+/gu;

/** The usual ones of BM25: how soon a word that is there again counts for less, and how much a long passage does. */
const SOON = 1.2;
const LONG = 0.75;

const evened = (text: string): string[] => spelled(text.toLocaleLowerCase()).match(WORDS) ?? [];

function partsOf(word: string): string[] {
	const whole = ` ${word} `;
	if (whole.length <= PART) return [whole];
	return Array.from({ length: whole.length - PART + 1 }, (_, i) => whole.slice(i, i + PART));
}

/** How many those are. */
const partsIn = (word: string): number => Math.max(1, word.length + 3 - PART);

interface Passage {
	/** Its lines, by their ids. */
	readonly lines: readonly number[];
	/** Where it begins in the text of its page. */
	readonly from: number;
	/** How many parts its words have. */
	readonly length: number;
}

/** A page made ready to be searched with others: once, for as long as its text stays. */
export interface ReadyPage {
	readonly text: string;
	readonly passages: readonly Passage[];
}

/** A stretch of a page's text that is searched as one: some sixty words of one region, in whole lines. */
export interface PassageText {
	/** Its lines, by their ids. */
	readonly lines: readonly number[];
	readonly text: string;
}

/** The text of a page in passages, in its order. A word that is broken between two lines is one word in them. */
export function passagesOf({ lines, groups }: Pick<Page, 'lines' | 'groups'>): PassageText[] {
	const byId = new Map(lines.map((line) => [line.id, line]));
	const passages: PassageText[] = [];
	for (const group of groups) {
		const own = group.lineIds.flatMap((id) => byId.get(id) ?? []);
		const { stretches } = runOf(own.map(({ text }) => text));
		// The run has small letters, and here the text's own are wanted.
		let run = '';
		for (const { at, line, from, length } of stretches)
			run = run.padEnd(at) + own[line]!.text.slice(from, from + length);
		let [from, words, begun] = [0, 0, 0];
		const close = (to: number, last: number): void => {
			passages.push({
				lines: own.slice(begun, last).map(({ id }) => id),
				text: run.slice(from, to).trimEnd(),
			});
			[from, words, begun] = [to, 0, last];
		};
		for (const [i, { at, line, length }] of stretches.entries()) {
			words += run.slice(at, at + length).split(' ').length;
			const next = stretches[i + 1];
			if (!next) close(run.length, own.length);
			// Not in the middle of a word that goes on in the next line.
			else if (words >= PASSAGE && next.line !== line && next.at > at + length)
				close(next.at, next.line);
		}
	}
	return passages;
}

export function readyPage(page: Pick<Page, 'lines' | 'groups'>): ReadyPage {
	const passages: Passage[] = [];
	let text = '';
	for (const { lines, text: run } of passagesOf(page)) {
		const inIt = evened(run);
		if (inIt.length === 0) continue;
		const length = inIt.reduce((sum, word) => sum + partsIn(word), 0);
		passages.push({ lines, from: text.length, length });
		text += ` ${inIt.join(' ')} \n`;
	}
	return { text, passages };
}

/** What a person asks, in words and their parts. */
export interface Question {
	readonly words: readonly { readonly word: string; readonly parts: readonly string[] }[];
}

export const questionOf = (query: string): Question => ({
	words: [...new Set(evened(query))].map((word) => ({ word, parts: partsOf(word) })),
});

/**
 * Whether a word of the question stands on the page, by itself or in a longer one. Where none does, the page was found
 * for words that share some of their letters: one that was misread, or another one. By its letters nobody can tell which.
 */
export const hasWordOf = ({ text }: ReadyPage, { words }: Question): boolean =>
	words.some(({ word }) => text.includes(word));

/** A page that fits, by its place among those that were searched. */
export interface Fit {
	readonly page: number;
	/** Of its best passage. */
	readonly lines: readonly number[];
	readonly score: number;
}

/** Less than this share of the best one's score is hardly about the same. */
const WORTH = 0.4;

/** Finds a part in a page: `onfind` hears of each place, by the number of the passage that it is in. */
function look(
	{ text, passages }: ReadyPage,
	part: string,
	onfind: (passage: number) => void,
): void {
	let k = 0;
	for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1)) {
		while (k + 1 < passages.length && passages[k + 1]!.from <= at) k++;
		onfind(k);
	}
}

/** Goes through pages one by one, so that whoever has thousands can do other things in between, and ranks them at last. */
export class Ranking {
	readonly #parts: readonly string[];
	/** By part: the passages that it is in, and how often. */
	readonly #hits: { passage: number; times: number }[][];
	readonly #passages: { page: number; length: number; lines: readonly number[] }[] = [];
	#length = 0;
	#pages = 0;
	/** How many passages say how rare a part is, and by part how many of these have it. */
	#known = 0;
	readonly #having: number[];

	constructor({ words }: Question) {
		this.#parts = [...new Set(words.flatMap(({ parts }) => parts))];
		this.#hits = this.#parts.map(() => []);
		this.#having = this.#parts.map(() => 0);
	}

	/**
	 * Have a page say how rare each word is, without being searched. Where only a few of all pages are searched, each of all
	 * is given here first: a word that is everywhere can be on few of them, and says as little there.
	 */
	know(page: ReadyPage): void {
		this.#known += page.passages.length;
		for (const [i, part] of this.#parts.entries()) {
			let last = -1;
			look(page, part, (passage) => {
				if (passage !== last) this.#having[i]!++;
				last = passage;
			});
		}
	}

	add(page: ReadyPage): void {
		const [number, first] = [this.#pages++, this.#passages.length];
		for (const { length, lines } of page.passages) {
			this.#passages.push({ page: number, length, lines });
			this.#length += length;
		}
		for (const [i, part] of this.#parts.entries()) {
			const hits = this.#hits[i]!;
			look(page, part, (passage) => {
				const last = hits.at(-1);
				if (last?.passage === first + passage) last.times++;
				else hits.push({ passage: first + passage, times: 1 });
			});
		}
	}

	/** How much it says that this part is in a passage: the fewer have it, the more. */
	#weight(part: number): number {
		const [all, having] =
			this.#known > 0
				? [this.#known, this.#having[part]!]
				: [this.#passages.length, this.#hits[part]!.length];
		return Math.log(1 + (all - having + 0.5) / (having + 0.5));
	}

	/** The pages that fit, the best first. */
	fits(): Fit[] {
		const mean = this.#length / Math.max(1, this.#passages.length);
		const scores = new Float64Array(this.#passages.length);
		for (const [i, hits] of this.#hits.entries()) {
			const weight = this.#weight(i);
			for (const { passage, times } of hits) {
				const long = 1 - LONG + (LONG * this.#passages[passage]!.length) / mean;
				scores[passage]! += (weight * times * (SOON + 1)) / (times + SOON * long);
			}
		}
		const best = new Map<number, Fit>();
		for (const [i, score] of scores.entries()) {
			const { page, lines } = this.#passages[i]!;
			if (score > (best.get(page)?.score ?? 0)) best.set(page, { page, lines, score });
		}
		const fits = [...best.values()].toSorted((a, b) => b.score - a.score || a.page - b.page);
		return fits.filter(({ score }) => score >= WORTH * fits[0]!.score);
	}

	/** The words of the question that say something: beside "Anna", an "och" does not. */
	telling({ words }: Question): Question {
		const weights = words.map(
			({ parts }) =>
				parts.reduce((sum, part) => sum + this.#weight(this.#parts.indexOf(part)), 0) /
				parts.length,
		);
		const least = Math.max(...weights) / 3;
		return { words: words.filter((_, i) => weights[i]! >= least) };
	}
}

/** So much of a word's parts another has that is taken for it, or for one that is made of it. */
const SAME = 0.5;

type Asked = Question['words'];

/** By question: what each word of the texts is of it. The same words come again on every page. */
const askedBy = new WeakMap<Question, Map<string, Asked>>();

function askedIn(word: string, question: Question): Asked {
	let known = askedBy.get(question);
	if (!known) askedBy.set(question, (known = new Map()));
	let asked = known.get(word);
	if (!asked) {
		const parts = new Set(evened(word).flatMap(partsOf));
		asked = question.words.filter(
			(one) => one.parts.filter((part) => parts.has(part)).length >= SAME * one.parts.length,
		);
		known.set(word, asked);
	}
	return asked;
}

/** So many letters of a line are shown before the first word that was found: a page that is found has a row's room. */
const AHEAD = 40;

/** The lines among these that have words of the question in them, and where; the ones with the most of them first. */
export function linesThatFit(
	{ lines }: Pick<Page, 'lines'>,
	ids: readonly number[],
	question: Question,
): FoundLine[] {
	const own = ids.flatMap((id) => lines.find((line) => line.id === id) ?? []);
	const run = runOf(own.map(({ text }) => text));
	const found = new Map<number, { ranges: Range[]; asked: Set<string> }>();
	for (const { 0: word, index } of run.text.matchAll(WORDS)) {
		const asked = askedIn(word, question);
		if (asked.length === 0) continue;
		for (const [i, range] of inLines(run, [index, index + word.length])) {
			const line = found.get(i) ?? { ranges: [], asked: new Set() };
			line.ranges.push(range);
			for (const { word } of asked) line.asked.add(word);
			found.set(i, line);
		}
	}
	return [...found]
		.toSorted(([a, one], [b, other]) => other.asked.size - one.asked.size || a - b)
		.map(([i, { ranges }]) => {
			const { id, text } = own[i]!;
			return { id, ...fromNear(text, ranges, AHEAD), places: [] };
		});
}
