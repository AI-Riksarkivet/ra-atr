/** Which words of a text that has just been read are replaced because a person wants that of every new text. */
import { PageText } from '@ra-atr/document';
import type { Replacement } from '#lib/library/edits.svelte.ts';
import type { OwnWord } from '#lib/library/own-words.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { hasCaseOf, isMeant, placesOf, replacementsFor } from './replacing.ts';

/**
 * Only whole words that are spelled as they are in the list, in these lines. All are looked for in what was read, so that
 * none is replaced twice; where two lie over each other, the one that stands first in the list is taken.
 */
export function ownWordsOn(
	page: ImageDocument,
	words: readonly OwnWord[],
	lines: ReadonlySet<number>,
): Replacement[] {
	if (words.length === 0 || lines.size === 0) return [];
	const text = new PageText(page);
	const byLine = new Map<number, Replacement>();
	for (const { from, to, isCaseKept } of words) {
		const places = placesOf([{ page, text }], from).filter(
			(place) =>
				// Where a word is to be cut is for a person to see.
				!place.rest &&
				lines.has(place.line) &&
				isMeant(place) &&
				(!isCaseKept || hasCaseOf(place, from)),
		);
		for (const one of replacementsFor(places, from, to)) {
			const before = byLine.get(one.line)?.changes ?? [];
			const free = one.changes.filter(
				({ range: [start, end] }) => !before.some(({ range: [a, b] }) => start < b && end > a),
			);
			byLine.set(one.line, { ...one, changes: [...before, ...free] });
		}
	}
	return [...byLine.values()].filter(({ changes }) => changes.length > 0);
}
