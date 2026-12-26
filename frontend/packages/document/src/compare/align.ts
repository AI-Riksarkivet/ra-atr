/** Which words of a text stand for which of another one. */
import type { Range } from '../search.ts';
import { wordDistance } from './distance.ts';

export interface Word {
	/** As it is compared. */
	text: string;
	/** The line that it stands in, and where in it. */
	line: number;
	range: Range;
}

/** Words of the one text and those that stand for them in the other: one for one, one for two, or for none. */
export interface Step {
	a: Range;
	b: Range;
	/** How many letters of them differ. */
	cost: number;
}

/** A place before a word in each of the texts, or at their ends. */
type Place = readonly [inA: number, inB: number];

/**
 * The way from the one text to the other, word by word, with the fewest letters to change. It is looked for between the
 * places where the two surely agree: that is quick, however long they are.
 */
export function align(a: readonly Word[], b: readonly Word[]): Step[] {
	const [ofA, ofB] = [a, b].map((words) => words.map(({ text }) => text)) as [string[], string[]];
	const steps: Step[] = [];
	let from: Place = [0, 0];
	for (const to of [...agreements(ofA, ofB), [a.length, b.length] as const]) {
		steps.push(...way(ofA, ofB, from, to));
		from = to;
	}
	settle(steps, a, 'a');
	settle(steps, b, 'b');
	return steps;
}

/** Where three words in a row stand once in each text: the longest chain of such places that goes forward in both. */
function agreements(a: readonly string[], b: readonly string[]): Place[] {
	const inB = seenOnce(b);
	const both = [...seenOnce(a)].flatMap(([three, i]): Place[] => {
		const j = inB.get(three);
		return j === undefined ? [] : [[i, j]];
	});
	/** The last place of the best chain of each length, and the one before each place in its chain. */
	const ends: number[] = [];
	const before: number[] = [];
	for (const [at, [, j]] of both.entries()) {
		let [low, high] = [0, ends.length];
		while (low < high) {
			const middle = (low + high) >> 1;
			if (both[ends[middle]!]![1] < j) low = middle + 1;
			else high = middle;
		}
		before[at] = ends[low - 1] ?? -1;
		ends[low] = at;
	}
	const chain: Place[] = [];
	for (let at = ends.at(-1) ?? -1; at >= 0; at = before[at]!) chain.push(both[at]!);
	return chain.reverse();
}

/** Each three words in a row that come nowhere else, by the place of the middle one. */
function seenOnce(words: readonly string[]): Map<string, number> {
	const [once, often] = [new Map<string, number>(), new Set<string>()];
	for (let i = 1; i < words.length - 1; i++) {
		const three = `${words[i - 1]} ${words[i]} ${words[i + 1]}`;
		if (once.delete(three)) often.add(three);
		else if (!often.has(three)) once.set(three, i);
	}
	return once;
}

/** So many pairs of words are gone through at once: a thousand words that agree nowhere with a thousand others. */
const AT_ONCE = 2 ** 20;

const PAIR = 0;
const LEFT_OUT = 1;
const PUT_IN = 2;
const PARTED = 3;
const JOINED = 4;
/** How many words of each text a step takes. */
const TAKES: readonly Place[] = [
	[1, 1],
	[1, 0],
	[0, 1],
	[1, 2],
	[2, 1],
];

/** The way between two places with the fewest letters to change. Of long texts that agree nowhere, half by half. */
function way(a: readonly string[], b: readonly string[], from: Place, to: Place): Step[] {
	const [startA, startB] = from;
	const [rows, columns] = [to[0] - startA, to[1] - startB];
	if (rows * columns > AT_ONCE) {
		const middle: Place = [startA + (rows >> 1), startB + (columns >> 1)];
		return [...way(a, b, from, middle), ...way(a, b, middle, to)];
	}
	const width = columns + 1;
	/** By place in both texts: the last step on the best way there. */
	const last = new Uint8Array((rows + 1) * width);
	/** What the best way to each place of a row costs, for the row itself and the two before it. */
	let [now, before, twoBefore] = [[0], [], []] as [number[], number[], number[]];
	for (let j = 1; j <= columns; j++) {
		now[j] = now[j - 1]! + b[startB + j - 1]!.length + 1;
		last[j] = PUT_IN;
	}
	for (let i = 1; i <= rows; i++) {
		[now, before, twoBefore] = [twoBefore, now, before];
		const word = a[startA + i - 1]!;
		now[0] = before[0]! + word.length + 1;
		last[i * width] = LEFT_OUT;
		for (let j = 1; j <= columns; j++) {
			const other = b[startB + j - 1]!;
			const pair = before[j - 1]! + wordDistance(word, other);
			const leftOut = before[j]! + word.length + 1;
			const putIn = now[j - 1]! + other.length + 1;
			let best = Math.min(pair, leftOut, putIn);
			let step = best === pair ? PAIR : best === leftOut ? LEFT_OUT : PUT_IN;
			if (j > 1 && isLike(word, b[startB + j - 2]!, other)) {
				const parted = before[j - 2]! + wordDistance(word, `${b[startB + j - 2]} ${other}`);
				if (parted < best) step = PARTED;
				best = Math.min(best, parted);
			}
			if (i > 1 && isLike(other, a[startA + i - 2]!, word)) {
				const joined = twoBefore[j - 1]! + wordDistance(`${a[startA + i - 2]} ${word}`, other);
				if (joined < best) step = JOINED;
				best = Math.min(best, joined);
			}
			now[j] = best;
			last[i * width + j] = step;
		}
	}
	const steps: Step[] = [];
	for (let [i, j] = [rows, columns]; i > 0 || j > 0;) {
		const [ofA, ofB] = TAKES[last[i * width + j]!]!;
		const [inA, inB]: Range[] = [
			[startA + i - ofA, startA + i],
			[startB + j - ofB, startB + j],
		];
		const [one, other] = [a.slice(...inA!).join(' '), b.slice(...inB!).join(' ')];
		const cost = ofA && ofB ? wordDistance(one, other) : one.length + other.length + 1;
		steps.push({ a: inA!, b: inB!, cost });
		[i, j] = [i - ofA, j - ofB];
	}
	return steps.reverse();
}

/** Whether a word may be two that follow each other in the other text, written as one: only then it is looked at. */
const isLike = (word: string, first: string, second: string): boolean =>
	Math.abs(word.length - first.length - second.length - 1) * 3 <= word.length &&
	(word.charCodeAt(0) === first.charCodeAt(0) ||
		word.charCodeAt(word.length - 1) === second.charCodeAt(second.length - 1));

/**
 * Words that only one of the texts has can often be taken for those before them or after them just as well: in "and his
 * wife and his son", against "and his son", the first three as well as the three before the last. Where one of these ways
 * has them from the beginning of a line to an end, it is the one that is meant.
 */
function settle(steps: Step[], words: readonly Word[], side: 'a' | 'b'): void {
	const other = side === 'a' ? 'b' : 'a';
	const isAlone = (at: number): boolean =>
		!!steps[at] && steps[at][other][0] === steps[at][other][1];
	const isEqual = (at: number): boolean => steps[at]?.cost === 0;
	const isEdge = (at: number): boolean => words[at]?.line !== words[at - 1]?.line;
	const isSame = (one: number, another: number): boolean =>
		words[one]?.text === words[another]?.text;
	for (let from = 0; from < steps.length; from++) {
		if (!isAlone(from)) continue;
		let to = from + 1;
		while (isAlone(to)) to++;
		const [first, end] = [steps[from]![side][0], steps[to - 1]![side][1]];
		const edges = (by: number): number => Number(isEdge(first + by)) + Number(isEdge(end + by));
		let best = 0;
		for (let by = -1; isEqual(from + by) && isSame(first + by, end + by); by--)
			if (edges(by) > edges(best)) best = by;
		for (let by = 1; isEqual(to + by - 1) && isSame(first + by - 1, end + by - 1); by++)
			if (edges(by) > edges(best)) best = by;
		if (best !== 0) {
			const start = from + Math.min(best, 0);
			const all = steps.slice(start, to + Math.max(best, 0));
			const partners = all.flatMap((step) => (step.cost === 0 ? [step[other]] : []));
			const at = partners[best < 0 ? 0 : best - 1]![best < 0 ? 0 : 1];
			for (const [i, step] of all.entries()) {
				const word = step[side][0];
				const isOwn = word >= first + best && word < end + best;
				const partner: Range = isOwn
					? [at, at]
					: partners[word < first + best ? i : i - (end - first)]!;
				const cost = isOwn ? words[word]!.text.length + 1 : 0;
				steps[start + i] = { a: step[side], b: step[side], [other]: partner, cost };
			}
		}
		from = to - 1 + Math.max(best, 0);
	}
}
