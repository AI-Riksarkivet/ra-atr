/**
 * What the model takes for names on the pages of this visit. A suggestion is no tag: nothing of it is saved or exported
 * until a person has said yes.
 */
import { SvelteMap } from 'svelte/reactivity';
import type { Tag } from '@ra-atr/document';
import { TAGGER_FILES, wantedOf } from '@ra-atr/reading';
import { linesInOrder } from '#lib/library/content.ts';
import { howMuchIsKept } from '#lib/model-cache.ts';
import type { ImageDocument } from '#lib/types.ts';
import type { TaggerFailure } from '../../worker-tagger.ts';
import { tagger } from './tagger.ts';

export interface Suggested {
	/** The id of its line. */
	readonly line: number;
	/** What the line said then. */
	readonly text: string;
	readonly tag: Tag;
}

/** How it stands with a page: `percent` of the model is here; the names are looked for; that failed; there were none. */
export type Asked = { readonly percent: number } | 'looking' | TaggerFailure | 'nothing' | 'done';

class Suggestions {
	#found = new SvelteMap<string, readonly Suggested[]>();
	#asked = new SvelteMap<string, Asked>();
	/** Whether the model is on this computer; null until that is known. */
	isHere = $state<boolean | null>(null);

	async check(): Promise<void> {
		const kept = await howMuchIsKept(Object.values(TAGGER_FILES)).catch(() => 'none');
		this.isHere = kept === 'all';
	}

	of = ({ id }: ImageDocument): Asked | undefined => this.#asked.get(id);

	/** Those that still hold: the line says the same, and nobody has tagged a word of it. */
	on({ id, lines }: ImageDocument): readonly Suggested[] {
		const found = this.#found.get(id);
		if (!found?.length) return [];
		const byId = new Map(lines.map((line) => [line.id, line]));
		return found.filter(({ line, text, tag }) => {
			const now = byId.get(line);
			return (
				now?.text === text && !now.tags?.some(({ from, to }) => from < tag.to && tag.from < to)
			);
		});
	}

	/** Look for names of these kinds on a page. What was suggested there before gives way to it. */
	async ask(page: ImageDocument, kinds: readonly string[]): Promise<void> {
		const { id } = page;
		const asked = this.#asked.get(id);
		if (asked === 'looking' || typeof asked === 'object') return;
		this.#asked.set(id, 'looking');
		const lines = linesInOrder(page).map(({ id, text }) => ({ line: id, text }));
		const found = await tagger.find(
			lines.map(({ text }) => text),
			kinds.map(wantedOf),
			(percent) => this.#asked.set(id, percent < 100 ? { percent } : 'looking'),
		);
		if (typeof found === 'string') {
			this.#asked.set(id, found);
			return;
		}
		this.isHere = true;
		this.#found.set(
			id,
			found.map(({ line, kind, from, to }) => ({ ...lines[line]!, tag: { kind, from, to } })),
		);
		this.#asked.set(id, found.length > 0 ? 'done' : 'nothing');
	}

	/** The kinds to look for are others now: what was said of the former ones no longer holds. */
	forgetAnswer({ id }: ImageDocument): void {
		const asked = this.#asked.get(id);
		if (typeof asked === 'string' && asked !== 'looking') this.#asked.delete(id);
	}

	/** It is no name. */
	drop({ id }: ImageDocument, { line, tag }: Suggested): void {
		const rest = this.#found
			.get(id)
			?.filter((one) => one.line !== line || one.tag.from !== tag.from || one.tag.to !== tag.to);
		if (rest) this.#found.set(id, rest);
	}
}

export const suggestions = new Suggestions();
