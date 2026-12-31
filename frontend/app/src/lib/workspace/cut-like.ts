/** Where a word is cut at the end of a line that comes to stand in place of another one. */

/** How many letters two texts have in common from their beginning, whatever their capitals. */
function sameFrom(one: string, other: string): number {
	const most = Math.min(one.length, other.length);
	let n = 0;
	while (n < most && one[n]!.toLocaleLowerCase() === other[n]!.toLocaleLowerCase()) n++;
	return n;
}
const turned = (text: string): string => text.split('').reverse().join('');

const blanksIn = (text: string): number => text.split(' ').length;

const LETTER = /[\p{L}\p{M}\p{N}]/u;

/**
 * The two halves of `now`, which stands for `was`, of which `first` stood in the first line: cut at the same letter where
 * both have it, else at the same share of what differs. Null where it has no such place. `isOneWord`: it is cut inside a
 * word; else it is cut at a blank, which the end of the line stands for.
 */
export function cutLike(
	first: string,
	was: string,
	now: string,
	isOneWord: boolean,
): [string, string] | null {
	// More words than there were, or fewer: a mark between two of them would say that they are one.
	if (isOneWord && blanksIn(was) !== blanksIn(now)) return null;
	const at = first.length;
	const before = sameFrom(was, now);
	const behind = Math.min(
		sameFrom(turned(was), turned(now)),
		Math.min(was.length, now.length) - before,
	);
	const left = was.length - at;
	const other = was.length - before - behind;
	const like =
		at <= before
			? at
			: left <= behind
				? now.length - left
				: before + ((at - before) * (now.length - before - behind)) / other;

	const isPlace = (place: number): boolean =>
		isOneWord
			? LETTER.test(now[place - 1] ?? '') && LETTER.test(now[place] ?? '')
			: now[place] === ' ';
	const places = Array.from({ length: now.length }, (_, place) => place).filter(isPlace);
	const [place] = places.toSorted((a, b) => Math.abs(a - like) - Math.abs(b - like));
	if (place === undefined) return null;
	return [now.slice(0, place), now.slice(isOneWord ? place : place + 1)];
}
