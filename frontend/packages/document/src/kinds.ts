/** What the kinds of block are called on a screen. */

import { classKey } from './blocks.ts';
import type { Page } from './page.ts';

/** The languages that an interface speaks. */
export type Locale = 'en' | 'sv';

/** By the class that the page readers write, in the order that they are listed in. */
const NAMES: Readonly<Record<string, Readonly<Record<Locale, string>>>> = {
	Title: { en: 'Title', sv: 'Titel' },
	'Section-header': { en: 'Heading', sv: 'Rubrik' },
	Text: { en: 'Text', sv: 'Text' },
	'List-item': { en: 'List item', sv: 'Listpunkt' },
	TOC: { en: 'Contents', sv: 'Innehåll' },
	Table: { en: 'Table', sv: 'Tabell' },
	Picture: { en: 'Picture', sv: 'Bild' },
	Photograph: { en: 'Photograph', sv: 'Fotografi' },
	Drawing: { en: 'Drawing or print', sv: 'Teckning eller tryck' },
	Map: { en: 'Map', sv: 'Karta' },
	Seal: { en: 'Seal', sv: 'Sigill' },
	Stamp: { en: 'Stamp', sv: 'Stämpel' },
	Chart: { en: 'Chart', sv: 'Diagram' },
	Formula: { en: 'Formula', sv: 'Formel' },
	Code: { en: 'Code', sv: 'Kod' },
	Caption: { en: 'Caption', sv: 'Bildtext' },
	Footnote: { en: 'Footnote', sv: 'Fotnot' },
	Marginalia: { en: 'Marginal note', sv: 'Marginalanteckning' },
	Bibliography: { en: 'Bibliography', sv: 'Litteratur' },
	'Page-header': { en: 'Page header', sv: 'Sidhuvud' },
	'Page-footer': { en: 'Page footer', sv: 'Sidfot' },
	'Page-number': { en: 'Page number', sv: 'Sidnummer' },
};

/** The classes that have a name here: the kinds of block that a person can choose from. */
export const KINDS: readonly string[] = Object.keys(NAMES);

/** By `classKey`. */
const KIND_NAMES: ReadonlyMap<string, Readonly<Record<Locale, string>>> = new Map(
	Object.entries(NAMES).map(([cls, name]) => [classKey(cls), name]),
);

/** What a kind of block (`classKey`) is called; one that only the model has a word for, by that word. */
export function kindName(kind: string, locale: Locale): string {
	const name = KIND_NAMES.get(kind)?.[locale];
	if (name) return name;
	const word = kind.replaceAll('-', ' ');
	return word === '' ? 'Region' : word.charAt(0).toUpperCase() + word.slice(1);
}

const ORDER = [...KIND_NAMES.keys(), ''];

/** Sorts kinds of block as an interface lists them, those that only a model has a word for last. */
export function byKind(a: string, b: string): number {
	const [first, second] = [a, b].map((kind) => ORDER.indexOf(kind) >>> 0) as [number, number];
	return first - second || a.localeCompare(b);
}

/** The kinds of block on a page, by `classKey`, and how many it has of each. */
export function kindsOn({ groups }: Pick<Page, 'groups'>): Map<string, number> {
	const kinds = new Map<string, number>();
	for (const { reader, blockClass } of groups) {
		// One that is still being written has no kind yet.
		if (reader && !blockClass) continue;
		const kind = classKey(blockClass);
		kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
	}
	return kinds;
}
