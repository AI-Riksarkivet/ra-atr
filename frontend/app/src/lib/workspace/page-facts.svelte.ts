/** What the gallery tells of a page. Each is worked out anew only when the page changes: a volume can have a thousand. */
import { certaintyOver, kindsOn, PageText } from '@ra-atr/document';
import { engine } from '#lib/engine/engine.svelte.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { lengthOf } from './text-filter.ts';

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
	/** Its text, to be searched. */
	readonly text = $derived.by(() => new PageText(this.page));

	constructor(page: ImageDocument) {
		this.page = page;
		this.pageNumber = page.pageNumber;
	}
}
