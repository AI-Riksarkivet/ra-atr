/** What the kinds of block are called on a screen. */

import { classKey } from './blocks.ts';
import type { Page } from './page.ts';

/** The languages that an interface speaks. */
export type Locale = 'en' | 'sv';

/** By `classKey`, in the order that they are listed in. */
const KIND_NAMES: ReadonlyMap<string, Readonly<Record<Locale, string>>> = new Map([
	['title', { en: 'Title', sv: 'Titel' }],
	['section-header', { en: 'Heading', sv: 'Rubrik' }],
	['text', { en: 'Text', sv: 'Text' }],
	['list-item', { en: 'List item', sv: 'Listpunkt' }],
	['toc', { en: 'Contents', sv: 'Innehåll' }],
	['table', { en: 'Table', sv: 'Tabell' }],
	['picture', { en: 'Picture', sv: 'Bild' }],
	['chart', { en: 'Chart', sv: 'Diagram' }],
	['formula', { en: 'Formula', sv: 'Formel' }],
	['code', { en: 'Code', sv: 'Kod' }],
	['caption', { en: 'Caption', sv: 'Bildtext' }],
	['footnote', { en: 'Footnote', sv: 'Fotnot' }],
	['bibliography', { en: 'Bibliography', sv: 'Litteratur' }],
	['page-header', { en: 'Page header', sv: 'Sidhuvud' }],
	['page-footer', { en: 'Page footer', sv: 'Sidfot' }],
]);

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
