/** Whether the lines of a region are the cells of a table, which a model has written each as a line of its own. */
import { textDistance } from './compare/distance.ts';
import type { Line, LineWord } from './page.ts';

/**
 * So many lines have to begin beside the one before them, and that share of all. In a trial, pages where the cells of a
 * table had come as lines were all above it, and those of running text well below.
 */
const LEAST = { lines: 3, share: 0.12 };

/** How far to the right the model looked for a word: half of its looks lie on either side. None where it does not say. */
function middleOf({ looked }: LineWord): number[] {
	if (!looked) return [];
	const looks: { x: number; share: number }[] = [];
	for (let i = 0; i + 2 < looked.at.length; i += 3)
		looks.push({ x: looked.at[i]!, share: looked.at[i + 2]! });
	let left = looks.reduce((all, { share }) => all + share, 0) / 2;
	const middle = looks.toSorted((a, b) => a.x - b.x).find(({ share }) => (left -= share) <= 0);
	return middle ? [middle.x] : [];
}

/** Where the model looked for a line, from left to right, and how wide a spot of its attention is. */
function stretchOf({ words = [] }: Pick<Line, 'words'>) {
	const middles = words.flatMap(middleOf);
	const spot = words.find(({ looked }) => looked)?.looked?.spot;
	return spot && middles.length > 0
		? { from: Math.min(...middles), to: Math.max(...middles), spot: spot[0] }
		: null;
}

/**
 * The lines are a table's cells: again and again one begins to the right of where the one before it ended. In running
 * text the next line begins at the left again. How high they stand is not asked: the model looks at the rows above and
 * below, too. The words' places on the ink do not tell this, for they are found line by line.
 */
export function standInColumns(lines: readonly Pick<Line, 'text' | 'words'>[]): boolean {
	const written = lines.filter(({ text }) => text.trim() !== '').map(stretchOf);
	const beside = written.filter((line, i) => {
		const before = written[i - 1];
		return line && before && line.from > before.to + line.spot;
	});
	return beside.length >= LEAST.lines && beside.length >= written.length * LEAST.share;
}

/** The words and figures of a text in small letters. One that is broken between two lines is one word. */
const wordsIn = (text: readonly string[]): string[] =>
	text
		.join('\n')
		.replaceAll(/¬\s*/g, '')
		.toLowerCase()
		.match(/[\p{L}\p{N}]+/gu) ?? [];

/** The same word, read a little otherwise: at most one letter in four is another. Of a figure each counts. */
const isNearly = (one: string, other: string): boolean =>
	!/\p{N}/u.test(one + other) && textDistance(one, other) * 4 <= Math.max(one.length, other.length);

/** How many words of a region's lines are missing in the table that was read in their place, and of how many. */
export function lostWords(
	lines: readonly string[],
	table: readonly string[],
): { lost: number; of: number } {
	const words = wordsIn(lines);
	const left = wordsIn(table);
	const take = (is: (word: string) => boolean): boolean => {
		const at = left.findIndex(is);
		if (at >= 0) left.splice(at, 1);
		return at >= 0;
	};
	const others = words.filter((word) => !take((other) => other === word));
	const lost = others.filter((word) => !take((other) => isNearly(word, other)));
	return { lost: lost.length, of: words.length };
}
