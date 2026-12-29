/** The words of a page's lines, placed on its ink. */
import {
	alignWords,
	lettersOf,
	strokesOf,
	type Asked,
	type Columns,
	type Hand,
	type Range,
} from './align.ts';
import { each, type Steps } from './steps.ts';
import { median } from './strip.ts';

/** A line to place: the ink of its columns, and its words. */
export interface Line {
	readonly columns: Columns;
	readonly words: readonly Asked[];
	/** Whether it is only thought to run there. */
	readonly isThought: boolean;
}

/** The white between words, in letters, before any word is placed. */
const SPACE = 0.9;
/** A shorter word says little about how wide this hand writes. */
const TELLING = 3;

/** The columns of every line's words. The hand's measures are taken from the lines, then from the words first placed. */
export function* placeWords(lines: readonly Line[], pitch: number): Steps<(Range | null)[][]> {
	const full = pitch * 0.36;
	const told = lines.filter(({ words }) => words.length > 0);
	if (told.length === 0) return lines.map(() => []);
	const strokes = lines.map(({ columns }) => strokesOf(columns, full));
	/** Over the lines: what each has of something in all, for a letter of its words. */
	const aLetter = (all: (columns: Columns) => number) =>
		median(
			told.map(
				({ columns, words }) =>
					all(columns) / words.reduce((sum, { text }) => sum + lettersOf(text), 0),
			),
		);
	const letter = Math.max(
		pitch * 0.12,
		aLetter(({ ink, level }) =>
			ink.reduce((n, v, x) => n + (v > full * 0.06 && !level[x] ? 1 : 0), 0),
		),
	);
	const ink = aLetter((columns) => strokesOf(columns, full).at(-1)!);
	let hand: Hand = { letter, ink, space: SPACE * letter, full };
	const align = ({ columns, words, isThought }: Line) =>
		alignWords(columns, words, hand, isThought);
	let placed = yield* each(lines, align);
	for (let again = 0; again < 2; again++) {
		const letters = placed.flatMap((ranges, i) =>
			ranges.flatMap((range, k) => {
				const count = lettersOf(lines[i]!.words[k]!.text);
				if (!range || count < TELLING) return [];
				const [from, to] = range;
				return [
					{ width: (to - from) / count, ink: (strokes[i]![to]! - strokes[i]![from]!) / count },
				];
			}),
		);
		const spaces = placed.flatMap((ranges) =>
			ranges.slice(1).flatMap((range, k) => {
				const before = ranges[k];
				return range && before && range[0] > before[1] ? [range[0] - before[1]] : [];
			}),
		);
		if (letters.length < 5 || spaces.length < 5) break;
		hand = {
			letter: median(letters.map(({ width }) => width)),
			ink: median(letters.map((of) => of.ink)),
			space: Math.min(Math.max(median(spaces), 0.4 * letter), 2.5 * letter),
			full,
		};
		placed = yield* each(lines, align);
	}
	return placed;
}
