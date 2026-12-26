/** Words that a model may have read for another: they differ by a letter or two. */
import { spelled, WORD } from './spelling.ts';

/**
 * So many letters may be other ones, too many or too few. On 757 lines with known text a word of three letters had 42
 * others that differ from it by one, nearly all of them right as they were. One of four had 9, and longer ones 1 or 2.
 */
const mayDiffer = (length: number): number => (length < 4 ? 0 : length < 8 ? 1 : 2);

/** Whether it takes at most so many letters changed, added or left out to make one word of the other. */
function isNear(one: string, other: string, most: number): boolean {
	if (Math.abs(one.length - other.length) > most) return false;
	let row = Array.from({ length: other.length + 1 }, (_, i) => i);
	for (let i = 1; i <= one.length; i++) {
		const next = [i];
		for (let j = 1; j <= other.length; j++) {
			const changed = row[j - 1]! + (one[i - 1] === other[j - 1] ? 0 : 1);
			next.push(Math.min(changed, row[j]! + 1, next[j - 1]! + 1));
		}
		if (Math.min(...next) > most) return false;
		row = next;
	}
	return row.at(-1)! <= most;
}

/** Says of a word in small letters whether it is like another. */
export type Likeness = (word: string) => boolean;

/** For each word of a passage which others are like it. A volume asks for the same words again and again. */
export const likenesses = (passage: string): Likeness[] =>
	Array.from(passage.matchAll(WORD), ([word]) => {
		const plain = spelled(word);
		const known = new Map<string, boolean>();
		return (other) => {
			let is = known.get(other);
			if (is === undefined)
				known.set(other, (is = isNear(plain, spelled(other), mayDiffer(plain.length))));
			return is;
		};
	});

/** Whether a word can be like another at all: of a very short one nearly every other is. */
export const canBeAlike = (passage: string): boolean =>
	Array.from(passage.matchAll(WORD)).some(([word]) => mayDiffer(spelled(word).length) > 0);
