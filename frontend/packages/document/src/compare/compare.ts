/**
 * Two texts of the same page beside each other: which words the one has otherwise than the other, and how much that comes
 * to. They can be from two models, or one from a person, so that neither their lines nor the order of their blocks need be
 * the same. The words are compared in the order that they are read in, whatever line they stand in; a line that one text
 * has in another place than the other is found there.
 */
import type { Range } from '../search.ts';
import { align, type Step, type Word } from './align.ts';
import { distance, lettersApart, textDistance } from './distance.ts';

/** A word that the other text has otherwise, or not at all. */
export interface Apart {
	/** Where it stands in its line. */
	range: Range;
	/** The letters of it that are others there. */
	letters: Range[];
}

export interface ComparedLine {
	/** Which of the text's lines it is; null for what only the other text has. */
	line: number | null;
	apart: Apart[];
	/** What the other text has for it, '' where that has nothing; and in which of its lines that stands. */
	other: { text: string; apart: Apart[]; lines: number[] };
	/** The other text has the same. */
	isSame: boolean;
	/** The other text has it in another place. */
	isMoved: boolean;
}

/** An amount of text. */
export interface Amount {
	letters: number;
	words: number;
}

export interface Comparison {
	/** The lines of the text, with what only the other one has between them. */
	lines: ComparedLine[];
	/**
	 * How far the two are apart: the fewest letters to put in, take out or exchange to make the one the other, with a blank
	 * between two words, and the same for whole words. That a line stands in another place does not count.
	 */
	apart: Amount;
	/** How long each of them is. */
	text: Amount;
	other: Amount;
}

/** What says that a word goes on in the next line. Every transcription has a sign of its own for it. */
const HYPHEN = /(?<=.)[-¬=⸗‐‑\u00ad]$/;

/** The words of these lines, as they are compared. */
export function wordsOf(lines: readonly string[]): Word[] {
	return lines.flatMap((text, line) => {
		const words = Array.from(text.matchAll(/\S+/g), ({ 0: word, index }): Word => ({
			text: word.normalize('NFC'),
			line,
			range: [index, index + word.length],
		}));
		const last = words.at(-1);
		if (last) last.text = last.text.replace(HYPHEN, '-');
		return words;
	});
}

const joined = (words: readonly Word[]): string => words.map(({ text }) => text).join(' ');

/** Lines of which so much is not found in the other text may stand in another place there. */
const LOST = 0.6;
/** Two lines are the same one where at least so much of them is. */
const ALIKE = 0.6;
/** Many lines of a few letters are alike. */
const LEAST = 6;

/** The lines that the two texts have in different places, with their numbers in each. */
function linesMoved(steps: readonly Step[], a: readonly Word[], b: readonly Word[]): Range[] {
	const [ofA, ofB] = [lostLines(steps, a, 'a'), lostLines(steps, b, 'b')];
	const alike = ofA.flatMap(([one, text]) =>
		ofB.flatMap(([other, its]) => {
			const [shorter, longer] = [text.length, its.length].sort((x, y) => x - y) as [number, number];
			const share = shorter < ALIKE * longer ? 0 : 1 - textDistance(text, its) / longer;
			return share < ALIKE ? [] : { one, other, share };
		}),
	);
	const [takenA, takenB] = [new Set<number>(), new Set<number>()];
	const pairs: Range[] = [];
	for (const { one, other } of alike.sort((x, y) => y.share - x.share)) {
		if (takenA.has(one) || takenB.has(other)) continue;
		takenA.add(one);
		takenB.add(other);
		pairs.push([one, other]);
	}
	return pairs;
}

function lostLines(
	steps: readonly Step[],
	words: readonly Word[],
	side: 'a' | 'b',
): [line: number, text: string][] {
	const lost = new Map<number, number>();
	for (const step of steps) {
		const [from, to] = step[side];
		for (const { line } of words.slice(from, to))
			lost.set(line, (lost.get(line) ?? 0) + step.cost / (to - from));
	}
	return [...Map.groupBy(words, ({ line }) => line)].flatMap(([line, own]) => {
		const text = joined(own);
		return text.length >= LEAST && lost.get(line)! >= LOST * text.length ? [[line, text]] : [];
	});
}

/** Words of the one text and of the other that are compared with each other: all of them, or those of two lines. */
interface Part {
	a: number[];
	b: number[];
}

/** The steps between these words, by the words' places in the whole texts. */
function stepsIn({ a: some, b: others }: Part, a: readonly Word[], b: readonly Word[]): Step[] {
	const back = ([from, to]: Range, places: readonly number[]): Range => {
		const first = places[from] ?? (places.at(-1) ?? -1) + 1;
		return [first, to > from ? places[to - 1]! + 1 : first];
	};
	return align(
		some.map((at) => a[at]!),
		others.map((at) => b[at]!),
	).map((step) => ({ ...step, a: back(step.a, some), b: back(step.b, others) }));
}

const total = (steps: readonly Step[]): number => steps.reduce((sum, { cost }) => sum + cost, 0);

/** Both texts whole, in their own order. */
const allOf = (a: readonly Word[], b: readonly Word[]): Part => ({
	a: [...a.keys()],
	b: [...b.keys()],
});

/** The steps between two texts, the parts that they are compared in, and the lines that the other one has elsewhere. */
function between(a: readonly Word[], b: readonly Word[]) {
	const places = (words: readonly Word[], isWanted: (line: number) => boolean): number[] =>
		words.flatMap(({ line }, at) => (isWanted(line) ? [at] : []));
	const whole = allOf(a, b);
	const inOrder = stepsIn(whole, a, b);
	const pairs = linesMoved(inOrder, a, b);
	const [ofA, ofB] = [new Set(pairs.map(([one]) => one)), new Set(pairs.map(([, one]) => one))];
	const parts: Part[] = [
		{ a: places(a, (line) => !ofA.has(line)), b: places(b, (line) => !ofB.has(line)) },
		...pairs.map(([one, other]) => ({
			a: places(a, (line) => line === one),
			b: places(b, (line) => line === other),
		})),
	];
	const apart = pairs.length > 0 ? parts.flatMap((part) => stepsIn(part, a, b)) : inOrder;
	return total(apart) < total(inOrder)
		? { steps: apart, parts, moved: ofA }
		: { steps: inOrder, parts: [whole], moved: new Set<number>() };
}

/** Which words of the one text stand for which of the other, wherever they stand there. */
export const stepsBetween = (a: readonly Word[], b: readonly Word[]): Step[] => between(a, b).steps;

/** How far the parts of the two texts are apart. */
function amountApart(parts: readonly Part[], a: readonly Word[], b: readonly Word[]): Amount {
	const ids = new Map<string, number>();
	const idOf = ({ text }: Word): number => {
		if (!ids.has(text)) ids.set(text, ids.size);
		return ids.get(text)!;
	};
	const apart: Amount = { letters: 0, words: 0 };
	for (const part of parts) {
		const [some, others] = [part.a.map((at) => a[at]!), part.b.map((at) => b[at]!)];
		apart.letters += textDistance(joined(some), joined(others));
		apart.words += distance(some.map(idOf), others.map(idOf));
	}
	return apart;
}

/** By word: which of its letters differ, for one that differs. */
type Marks = Map<number, Range[]>;

function marksOf(steps: readonly Step[], a: readonly Word[], b: readonly Word[]): [Marks, Marks] {
	const [ofA, ofB]: [Marks, Marks] = [new Map(), new Map()];
	const mark = (marks: Marks, words: readonly Word[], [from, to]: Range, letters: Range[]) => {
		let start = 0;
		for (let at = from; at < to; at++) {
			const { text, range } = words[at]!;
			const end = start + text.length;
			// One that is written in other signs than it is compared by is marked as a whole.
			const isAsWritten = range[1] - range[0] === text.length;
			const own = letters
				.filter(([first, last]) => first < end && last > start)
				.map(([first, last]): Range => [
					Math.max(first, start) - start,
					Math.min(last, end) - start,
				]);
			marks.set(at, isAsWritten ? own : [[0, range[1] - range[0]]]);
			start = end + 1;
		}
	};
	for (const step of steps) {
		if (step.cost === 0) continue;
		const [inA, inB] = lettersApart(joined(a.slice(...step.a)), joined(b.slice(...step.b)));
		mark(ofA, a, step.a, inA);
		mark(ofB, b, step.b, inB);
	}
	return [ofA, ofB];
}

const shifted = ([from, to]: Range, by: number): Range => [from + by, to + by];

/**
 * By word of the other text: the line that it stands for. Null for the words of a line that only the other text has.
 * `moved`: the lines that it has in another place.
 */
function linesFor(
	steps: readonly Step[],
	a: readonly Word[],
	b: readonly Word[],
	moved: ReadonlySet<number>,
): (number | null)[] {
	const lines: (number | null)[] = b.map(() => null);
	for (const { a: ofA, b: ofB } of steps) if (ofA[0] < ofA[1]) lines.fill(a[ofA[0]]!.line, ...ofB);
	// A word that has none goes with those beside it in its line.
	const goWith = (at: number, beside: number): void => {
		if (b[beside]?.line === b[at]!.line) lines[at] ??= lines[beside]!;
	};
	for (let at = 1; at < b.length; at++) goWith(at, at - 1);
	for (let at = b.length - 2; at >= 0; at--) goWith(at, at + 1);
	// What stands between two words of a line belongs to that: put on the page after it, it would be in another place
	// still. Where it is longer than the line, it is the line that is torn apart.
	let [before, between]: [number | null, number[]] = [null, []];
	for (const [at, line] of lines.entries()) {
		if (line === null) between.push(at);
		else if (!moved.has(line)) {
			if (line === before && between.length > 0) {
				const own = a.filter((word) => word.line === line);
				const isShorter = joined(between.map((at) => b[at]!)).length <= joined(own).length;
				if (isShorter) for (const each of between) lines[each] = line;
			}
			[before, between] = [line, []];
		}
	}
	return lines;
}

/** The cells of a table's row that are empty, in what stands before its first word or after its last. */
const emptyCells = (blank: string): string => blank.replace(/[^\t]+/g, '');

/** Words of the other text, as they are written there. */
function written(
	places: readonly number[],
	words: readonly Word[],
	lines: readonly string[],
	marks: Marks,
): ComparedLine['other'] {
	let text = '';
	const apart: Apart[] = [];
	for (const [i, at] of places.entries()) {
		const { line, range } = words[at]!;
		const before = words[at - 1];
		const its = lines[line]!;
		// Between two cells of a table there is a tab.
		const isNext = places[i - 1] === at - 1 && before?.line === line;
		if (i > 0) text += isNext ? its.slice(before.range[1], range[0]) : ' ';
		else if (before?.line !== line) text = emptyCells(its.slice(0, range[0]));
		const letters = marks.get(at)?.map((each) => shifted(each, text.length));
		const from = text.length;
		text += its.slice(...range);
		if (letters) apart.push({ range: [from, text.length], letters });
		if (i === places.length - 1 && words[at + 1]?.line !== line)
			text += emptyCells(its.slice(range[1]));
	}
	return { text, apart, lines: [...new Set(places.map((at) => words[at]!.line))] };
}

/** The same words in other cells of a table are not the same. */
const inCells = (row: string): string => row.replace(/[^\S\t]+/g, ' ').replace(/ ?\t ?/g, '\t');
const hasSameCells = (one: string, other: string): boolean =>
	!one.includes('\t') || !other.includes('\t') || inCells(one) === inCells(other);

const amountOf = (words: readonly Word[]): Amount => ({
	letters: joined(words).length,
	words: words.length,
});

/** How much of a text is wrong. */
export interface Measured {
	/** As much as `compareTexts` finds to be apart: that a line stands in another place does not count. */
	wrong: Amount;
	/** The same where that counts, as in the usual error rates of a whole page (CER, WER). */
	inOrder: Amount;
	/** How long the right text is. */
	of: Amount;
}

/** Measure a text against the right one of the same page, both given by their lines in reading order. */
export function measureText(text: readonly string[], right: readonly string[]): Measured {
	const [a, b] = [wordsOf(text), wordsOf(right)];
	const { parts, moved } = between(a, b);
	const wrong = amountApart(parts, a, b);
	const inOrder = moved.size > 0 ? amountApart([allOf(a, b)], a, b) : wrong;
	return { wrong, inOrder, of: amountOf(b) };
}

/** Several pages as one text: a long page counts for more than a short one. */
export function inAll(pages: Iterable<Measured>): Measured {
	const none = (): Amount => ({ letters: 0, words: 0 });
	const all: Measured = { wrong: none(), inOrder: none(), of: none() };
	for (const page of pages)
		for (const what of ['wrong', 'inOrder', 'of'] as const) {
			all[what].letters += page[what].letters;
			all[what].words += page[what].words;
		}
	return all;
}

/** Compare a text with another one of the same page, both given by their lines in reading order. */
export function compareTexts(text: readonly string[], other: readonly string[]): Comparison {
	const [a, b] = [wordsOf(text), wordsOf(other)];
	const { steps, parts, moved } = between(a, b);
	const [marks, itsMarks] = marksOf(steps, a, b);
	const lines = linesFor(steps, a, b, moved);

	const byLine = Map.groupBy(a.keys(), (at) => a[at]!.line);
	const itsByLine = Map.groupBy(b.keys(), (at) => lines[at] ?? null);
	/** What only the other text has, by the line that it comes after; -1: before the first. */
	const extra = Map.groupBy(
		Map.groupBy(itsByLine.get(null) ?? [], (at) => b[at]!.line).values(),
		([first]) => lines.slice(0, first).findLast((line) => line !== null && !moved.has(line)) ?? -1,
	);
	const extraAfter = (line: number): ComparedLine[] =>
		(extra.get(line) ?? []).map((places) => ({
			line: null,
			apart: [],
			other: written(places, b, other, itsMarks),
			isSame: false,
			isMoved: false,
		}));

	const compared = text.flatMap((its, line): ComparedLine[] => {
		const apart = (byLine.get(line) ?? []).flatMap((at): Apart[] => {
			const { range } = a[at]!;
			const letters = marks.get(at)?.map((each) => shifted(each, range[0]));
			return letters ? [{ range, letters }] : [];
		});
		const there = written(itsByLine.get(line) ?? [], b, other, itsMarks);
		const isSame = apart.length === 0 && there.apart.length === 0 && hasSameCells(its, there.text);
		return [{ line, apart, other: there, isSame, isMoved: moved.has(line) }, ...extraAfter(line)];
	});
	return {
		lines: [...extraAfter(-1), ...compared],
		apart: amountApart(parts, a, b),
		text: amountOf(a),
		other: amountOf(b),
	};
}
