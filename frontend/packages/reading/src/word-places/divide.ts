/** The words of a text that runs over several rows of writing, divided among them. */
import type { Rect } from '@ra-atr/document';
import { lettersOf } from './align.ts';
import { median, type Strip } from './strip.ts';

export interface Word {
	readonly text: string;
	/** About where it is, in pixels of the ink; null where nothing says. */
	readonly near: Rect | null;
	/** Whether a line of the text begins with it: then a row does. */
	readonly begins: boolean;
}

/** What stands on a row of a word: all of it, or the part before or after the row's end. */
export interface Part {
	/** Which of the words. */
	readonly word: number;
	readonly text: string;
	/** How much of the word it is, 1 for all. */
	readonly share: number;
	/** Whether the word begins here. */
	readonly first: boolean;
}

/** What each part of a division costs. Set on 33 printed pages; with half or twice of each it is hardly any worse. */
const COSTS = {
	/** Words that are as much wider or narrower than their row as is allowed count one, twice as much counts four. */
	mostWidth: 12,
	/** A word that goes on in the next row. */
	broken: 2,
	/** A word looked at one cell of the model's grid beside its place, or a row over it or under it. */
	away: 0.6,
	mostAway: 4,
	/** A row that none of the words stand on, if it is as wide as the widest: a ruled line, a picture's edge. */
	left: 4,
	/** A line of the text that has no row, and each of its words. */
	lost: 10,
	lostWord: 1.5,
};
/** How much wider or narrower than its row the words may be: a share of the row, and so many letters. */
const LOOSE = { share: 0.05, letters: 1.5 };

/** The words divided among the rows. */
export interface Division {
	/** What stands on each. */
	readonly rows: Part[][];
	/** How badly it fits: 0 where every word stands where it is thought to and is as wide as its letters. */
	readonly cost: number;
}

/** Where the text may go on in the next row: before a word, or `at` letters into it. */
interface Break {
	readonly word: number;
	readonly at: number;
	/** The letters of the text before it, the space after each word counted as one. */
	readonly letters: number;
}

/** A word that may be broken: long enough, and nothing but letters between its marks. */
const BREAKABLE = /^\p{P}*\p{L}[\p{L}\-’']{3,}\p{P}*$/u;
const HYPHEN = lettersOf('-');

function breaksOf(words: readonly Word[]): Break[] {
	const breaks: Break[] = [];
	let letters = 0;
	words.forEach(({ text }, word) => {
		breaks.push({ word, at: 0, letters });
		if (BREAKABLE.test(text)) {
			const all = [...text];
			// A few places are enough: how wide a row is does not tell to the letter where it ends.
			const step = Math.max(1, Math.ceil((all.length - 3) / 5));
			for (let at = 2; at <= all.length - 2; at += step)
				breaks.push({ word, at, letters: letters + lettersOf(all.slice(0, at).join('')) });
		}
		letters += lettersOf(text) + 1;
	});
	return [...breaks, { word: words.length, at: 0, letters }];
}

/** The letters that stand on a row from one break to another. */
const lettersBetween = (a: Break, b: Break) => b.letters - a.letters + (b.at > 0 ? HYPHEN : -1);

/**
 * What stands on each row, the words in their order: the cheapest way to fill the rows, by how wide the words are and
 * by where they are thought to be. Null where there is none. Rows and places are in pixels of the ink, and so is
 * `pitch`, from one row to the next. Where it is known how wide a letter is, a line may be without a row.
 */
export function divide(
	words: readonly Word[],
	rows: readonly Strip[],
	pitch: number,
	letter?: number,
): Division | null {
	const mayLack = letter !== undefined;
	const breaks = breaksOf(words);
	const wide = rows.reduce((sum, { from, to }) => sum + to - from, 0);
	const thought = letter ?? wide / lettersOfAll(breaks, rows.length);
	const first = cheapest(words, breaks, rows, pitch, thought, mayLack);
	if (!first) return null;
	// The rows that were filled tell better how wide a letter is.
	const wideOnRows = first.rows.flatMap(([a, b], r) =>
		b === a ? [] : [(rows[r]!.to - rows[r]!.from) / lettersBetween(a, b)],
	);
	const second =
		wideOnRows.length > 0 && cheapest(words, breaks, rows, pitch, median(wideOnRows), mayLack);
	const { rows: held, cost } = second || first;
	return { rows: held.map(([a, b]) => partsOf(words, a, b)), cost };
}

/** The letters of the whole text on so many rows: no space is seen at a row's end. */
const lettersOfAll = (breaks: readonly Break[], rows: number) =>
	Math.max(1, breaks.at(-1)!.letters - rows);

/** From which break to which each row holds the text: the same one twice for a row that holds nothing. */
function cheapest(
	words: readonly Word[],
	breaks: readonly Break[],
	rows: readonly Strip[],
	pitch: number,
	letter: number,
	mayLack: boolean,
): { rows: (readonly [Break, Break])[]; cost: number } | null {
	const n = breaks.length - 1;
	const wide = rows.map(({ from, to }) => to - from);
	const widest = Math.max(...wide);
	const all = wide.reduce((sum, w) => sum + w, 0);
	/** The break before each word, and the one after the last. */
	const startOf = breaks.flatMap(({ at }, i) => (at === 0 ? [i] : []));
	const starts = startOf.map((i) => breaks[i]!.letters);
	/** The word that the line after each word's begins with. */
	const nextLine = new Int32Array(words.length).fill(words.length);
	for (let i = words.length - 2; i >= 0; i--)
		nextLine[i] = words[i + 1]!.begins ? i + 1 : nextLine[i + 1]!;

	/** `best[b]`: the rows so far hold the text before break b. */
	let best = new Float64Array(n + 1).fill(Infinity);
	best[0] = 0;
	const from: Int32Array[] = [];
	/** After each row, from which break a line without a row was passed over to get to each; -1 for none. */
	const lost: Int32Array[] = [];
	const passOver = () => {
		const passed = new Int32Array(n + 1).fill(-1);
		for (let word = 0; mayLack && word < words.length; word = nextLine[word]!) {
			const [s, e] = [startOf[word]!, startOf[nextLine[word]!]!];
			const cost = best[s]! + COSTS.lost + COSTS.lostWord * (nextLine[word]! - word);
			if (cost < best[e]!) [best[e], passed[e]] = [cost, s];
		}
		lost.push(passed);
	};
	passOver();
	let before = 0;
	rows.forEach((row, r) => {
		const next = new Float64Array(n + 1).fill(Infinity);
		const begun = new Int32Array(n + 1);
		const left = COSTS.left * (wide[r]! / widest) + 0.5;
		const loose = LOOSE.share * wide[r]! + LOOSE.letters * letter;
		for (let s = 0; s <= n; s++) {
			if (best[s] === Infinity) continue;
			// Text much wider or narrower than the rows before this one does not end there.
			if (!mayLack && Math.abs(breaks[s]!.letters * letter - before) > 4 * widest + 0.12 * all)
				continue;
			const a = breaks[s]!;
			if (a.at === 0 && best[s]! + left < next[s]!) [next[s], begun[s]] = [best[s]! + left, s];
			for (let e = s + 1; e <= n; e++) {
				const b = breaks[e]!;
				const line = nextLine[a.word]!;
				if (b.word > line || (b.word === line && b.at > 0)) break;
				const off = (lettersBetween(a, b) * letter - wide[r]!) / loose;
				if (off > 5 && b.word > a.word + 1) break;
				if (off < -7 && b.word < line) continue;
				const cost =
					best[s]! +
					Math.min(COSTS.mostWidth, off * off) +
					(b.at > 0 ? COSTS.broken : 0) +
					COSTS.away * away(words, starts, a, b, row, pitch);
				if (cost < next[e]!) [next[e], begun[e]] = [cost, s];
			}
		}
		from.push(begun);
		best = next;
		passOver();
		before += wide[r]!;
	});
	if (best[n] === Infinity) return null;
	const out: (readonly [Break, Break])[] = [];
	for (let r = rows.length - 1, e = n; r >= 0; r--) {
		while (lost[r + 1]![e]! >= 0) e = lost[r + 1]![e]!;
		const s = from[r]![e]!;
		out.unshift([breaks[s]!, breaks[e]!]);
		e = s;
	}
	return { rows: out, cost: best[n]! };
}

/** How far from where they are thought to be the words from one break to another stand, if they fill the row. */
function away(
	words: readonly Word[],
	starts: readonly number[],
	a: Break,
	b: Break,
	row: Strip,
	pitch: number,
): number {
	const letter = (row.to - row.from) / lettersBetween(a, b);
	let sum = 0;
	// Of a word that goes on from the row before, the model looked at its beginning there.
	for (let i = a.at > 0 ? a.word + 1 : a.word; i < b.word + (b.at > 0 ? 1 : 0); i++) {
		const { near } = words[i]!;
		if (!near) continue;
		// It looks at the cell of its grid that the word begins in, and a cell is twice as wide as it is high.
		const x = (starts[i]! - a.letters) * letter;
		const across = (near.x + near.h - (row.from + x + letter)) / (2 * near.h);
		const down = near.y + near.h / 2 - (row.mid + row.slope * x);
		sum += Math.min(COSTS.mostAway, across ** 2 + (down / Math.max(near.h / 2, pitch / 2)) ** 2);
	}
	return sum;
}

function partsOf(words: readonly Word[], a: Break, b: Break): Part[] {
	const parts: Part[] = [];
	for (let word = a.word; word < b.word + (b.at > 0 ? 1 : 0); word++) {
		const letters = [...words[word]!.text];
		const from = word === a.word ? a.at : 0;
		const to = word === b.word ? b.at : letters.length;
		parts.push({
			word,
			text: letters.slice(from, to).join('') + (to < letters.length ? '-' : ''),
			share: (to - from) / letters.length,
			first: from === 0,
		});
	}
	return parts;
}
