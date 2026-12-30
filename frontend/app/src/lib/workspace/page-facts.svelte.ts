/** What the gallery tells of a page. Each is worked out anew only when the page changes: a volume can have a thousand. */
import { certaintyOver, kindsOn, PageText, taggedIn } from '@ra-atr/document';
import { engine } from '#lib/engine/engine.svelte.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { suggestions } from '#lib/tagger/suggestions.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { lengthOf } from './text-filter.ts';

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
	/** The kinds of block on it. */
	readonly kinds = $derived.by(() => new Set(kindsOn(this.page).keys()));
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
}
