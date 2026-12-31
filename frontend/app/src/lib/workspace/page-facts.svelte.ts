/** What the gallery tells of a page. Each is worked out anew only when the page changes: a volume can have a thousand. */
import { certaintyOver, classKey, kindsOn, PageText, taggedIn } from '@ra-atr/document';
import { engine } from '#lib/engine/engine.svelte.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { suggestions } from '#lib/tagger/suggestions.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { fitsOn, type Fit } from './pieces.ts';
import { lengthOf, unsureOn } from './text-filter.ts';

/** The kind of block that is a note in the margin. */
export const NOTE = classKey('Marginalia');

/** What a page names of one kind. */
export interface Named {
	/** As they are written, in the page's order, and after them those that are only suggested. */
	readonly names: readonly string[];
	/** So many of them are suggested, and nobody has said yes yet. */
	readonly suggested: number;
}

export class PageFacts {
	readonly page: ImageDocument;
	readonly pageNumber: number;
	/** What its reading has come to; null while it is read. A page that waits for a server is to be read from its start. */
	readonly result = $derived.by(
		() => reading.resultOf(this.page) ?? (engine.phase === 'away' ? 'unread' : null),
	);
	/** How sure the model was of its words, in percent; null where it does not say. */
	readonly certainty = $derived.by(() => certaintyOver(this.page.lines));
	/** The length of its text in characters; null for a page that is not read. */
	readonly length = $derived.by(() =>
		this.result === 'read' || this.result === 'checked' || this.result === 'partly'
			? this.page.lines.reduce((sum, line) => sum + (lengthOf(line) ?? 0), 0)
			: null,
	);
	/** How many of its lines the model was unsure of that nobody has seen to since; null where it does not say. */
	readonly unsure = $derived.by(() => (this.certainty === null ? null : unsureOn(this.page)));
	readonly #kinds = $derived.by(() => kindsOn(this.page));
	/** The kinds of block on it. */
	readonly kinds = $derived.by(() => new Set(this.#kinds.keys()));
	/** How many blocks it has, and how many of them are notes in the margin; null for a page that is not read. */
	readonly regions = $derived.by(() => (this.length === null ? null : this.page.groups.length));
	readonly notes = $derived.by(() => (this.length === null ? null : (this.#kinds.get(NOTE) ?? 0)));
	/** The first of its tables whose rows do not fit together, as the page says beside it; null for none. */
	readonly doubtfulTable: Fit | null = $derived.by(() => {
		if (reading.resultOf(this.page) === null) return null;
		return [...fitsOn(this.page).values()].find(({ isInDoubt }) => isInDoubt) ?? null;
	});
	/** What it names, by the kind of tag: what is only suggested so far, too. */
	readonly tags: ReadonlyMap<string, Named> = $derived.by(() => {
		const maybe = suggestions.on(this.page).map(({ text, tag }) => ({ text, tags: [tag] }));
		const named = new Map<string, { names: string[]; suggested: number }>();
		for (const [lines, more] of [
			[this.page.lines, 0],
			[maybe, 1],
		] as const)
			for (const line of lines)
				for (const { kind, text } of taggedIn(line)) {
					const own = named.get(kind) ?? { names: [], suggested: 0 };
					own.names.push(text);
					own.suggested += more;
					named.set(kind, own);
				}
		return named;
	});
	/** Its text, to be searched. */
	readonly text = $derived.by(() => new PageText(this.page));

	constructor(page: ImageDocument) {
		this.page = page;
		this.pageNumber = page.pageNumber;
	}

	/** Whether these words stand in what a list says of it. A number alone would stand in every reference code. */
	isCalled(words: string): boolean {
		const { title, reference } = this.page.about ?? {};
		const low = words.toLocaleLowerCase();
		return [title, /^\d+$/.test(words) ? undefined : reference].some((name) =>
			name?.toLocaleLowerCase().includes(low),
		);
	}
}
