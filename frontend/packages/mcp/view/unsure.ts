/** How much of a text its model was not sure of. */
import { UNSURE_WORD, type Line } from '@ra-atr/document';

/** How many words, of how many; null where it does not say. */
export function unsureIn(
	lines: readonly Pick<Line, 'words'>[],
): { some: number; all: number } | null {
	const each = lines.flatMap(({ words = [] }) => words.flatMap(({ certainty }) => certainty ?? []));
	if (each.length === 0) return null;
	return { some: each.filter((one) => one < UNSURE_WORD).length, all: each.length };
}
