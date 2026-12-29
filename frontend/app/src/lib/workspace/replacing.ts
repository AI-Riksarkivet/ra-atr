/**
 * What a search in a volume has found, to be replaced: every place by itself, as it stands there and as it would. Only
 * what a person has before them so is changed, and what cannot be done rightly is left alone, with the reason.
 */
import { typedFor, type PageText, type Range } from '@ra-atr/document';
import { linesInOrder } from '#lib/library/content.ts';
import type { Replacement } from '#lib/library/edits.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';

/** `cut`: it goes over the end of a line; `cells`: it stands in two cells of a table. */
export type LeftAlone = 'cut' | 'cells';

export interface Place {
	/** Another one once the line says something else: nobody has picked that. */
	readonly key: string;
	readonly page: ImageDocument;
	readonly group: string;
	readonly line: number;
	/** The line's place on its page, from 1. */
	readonly number: number;
	/** All of the line. */
	readonly text: string;
	readonly range: Range;
	/** What is found there, letter by letter. */
	readonly written: string;
	/** It is no part of a longer word. */
	readonly isWhole: boolean;
	/** It is spelled as it was typed, whatever its capitals. */
	readonly isTyped: boolean;
	/** A person has found the line right as it is. */
	readonly isChecked: boolean;
	readonly leftAlone: LeftAlone | null;
}

/** Every place on these pages, in their order. */
export function placesOf(
	pages: Iterable<{ page: ImageDocument; text: PageText }>,
	query: string,
): Place[] {
	const places: Place[] = [];
	for (const { page, text: searched } of pages) {
		const found = searched.words(query);
		if (found.length === 0) continue;
		const lines = new Map(linesInOrder(page).map((line, i) => [line.id, { line, number: i + 1 }]));
		for (const { group, line: id, range, how, isWhole, isCut } of found) {
			const { line, number } = lines.get(id)!;
			const { text, checked } = line;
			const written = text.slice(...range);
			places.push({
				key: JSON.stringify([page.id, id, range[0], text]),
				page,
				group,
				line: id,
				number,
				text,
				range,
				written,
				isWhole,
				isTyped: how === undefined,
				isChecked: !!checked,
				leftAlone: isCut ? 'cut' : written.includes('\t') ? 'cells' : null,
			});
		}
	}
	return places;
}

/**
 * Whether it is picked before a person has said anything: a whole word that is spelled as they typed it, in a line that
 * they have not found right. The search finds more than that, which may well be other words.
 */
export const isMeant = ({ isWhole, isTyped, isChecked, leftAlone }: Place): boolean =>
	isWhole && isTyped && !isChecked && !leftAlone;

const LETTER = /\p{L}/u;
const beginsLarge = (text: string): boolean => {
	const [first = ''] = LETTER.exec(text) ?? [];
	return first !== first.toLocaleLowerCase();
};
const isAllLarge = (text: string): boolean =>
	text === text.toLocaleUpperCase() && (text.match(/\p{Lu}/gu)?.length ?? 0) > 1;

/** What a person has typed to stand there instead; '' for nothing yet. No line gets an end or a cell more by it. */
export const typedAs = (by: string): string => by.trim().replaceAll(/\s+/g, ' ');

/**
 * What comes to stand in a place: what was typed, with the capitals of the place where the search was typed without
 * them. "zing" by "zink" makes "Zink" of "Zing"; "Zing" by "zink" does not.
 */
export function writtenIn({ written }: Pick<Place, 'written'>, query: string, by: string): string {
	const typed = typedFor(query, written);
	if (isAllLarge(written) && !isAllLarge(typed)) return by.toLocaleUpperCase();
	if (beginsLarge(written) && !beginsLarge(typed))
		return by.replace(LETTER, (first) => first.toLocaleUpperCase());
	return by;
}

/** Why a place cannot be picked: it is left alone, or says that already. */
export const whyNot = (place: Place, query: string, by: string): LeftAlone | 'same' | null =>
	place.leftAlone ?? (by && writtenIn(place, query, by) === place.written ? 'same' : null);

/** What was found, by how it is written: the places of each are picked together. */
export interface Form {
	readonly key: string;
	readonly written: string;
	readonly isWhole: boolean;
	readonly places: readonly Place[];
}

/** What is meant comes first, and then what there is most of. */
export function formsOf(places: readonly Place[]): Form[] {
	const forms = Map.groupBy(places, ({ written, isWhole }) => JSON.stringify([written, isWhole]));
	return Array.from(forms, ([key, places]) => {
		const [{ written, isWhole }] = places as [Place];
		return { key, written, isWhole, places };
	}).toSorted((a, b) => rank(a) - rank(b) || b.places.length - a.places.length);
}
const rank = ({ isWhole, places: [first] }: Form): number =>
	(first!.isTyped ? 0 : 2) + (isWhole ? 0 : 1);

/** What `edits.replace` is asked for: line by line. */
export function replacementsFor(
	places: readonly Place[],
	query: string,
	by: string,
): Replacement[] {
	const lines = Map.groupBy(places, ({ page, line }) => `${page.id}\n${line}`);
	return Array.from(lines.values(), (own) => {
		const { page, line, text } = own[0]!;
		return {
			page,
			line,
			text,
			changes: own.map((place) => ({ range: place.range, by: writtenIn(place, query, by) })),
		};
	});
}
