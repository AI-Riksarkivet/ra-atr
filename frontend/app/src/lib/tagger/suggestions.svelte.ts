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

interface TaggedLine {
	readonly line: number;
	readonly text: string;
}

const textOf = (page: ImageDocument): TaggedLine[] =>
	linesInOrder(page).map(({ id, text }) => ({ line: id, text }));
/** The same kinds are the same question, in whatever order they were chosen. */
const askedFor = (kinds: readonly string[]): string => JSON.stringify([...kinds].sort());

/** How it stands with a page: `percent` of the model is here; the names are looked for; that failed; there were none. */
export type Asked = { readonly percent: number } | 'looking' | TaggerFailure | 'nothing' | 'done';

interface Answered {
	readonly kinds: string;
	readonly lines: readonly TaggedLine[];
}

/** Of one page, worked out again only when that page changes: a volume has thousands of them. */
class OnPage {
	readonly left: readonly Suggested[];
	/** The kinds that were looked for in the text that is there now; undefined where none were. */
	readonly looked: string | undefined;

	constructor(
		page: ImageDocument,
		found: ReadonlyMap<string, readonly Suggested[]>,
		answered: ReadonlyMap<string, Answered>,
	) {
		this.left = $derived(thatHold(page, found.get(page.id)));
		this.looked = $derived.by(() => {
			const answer = answered.get(page.id);
			if (!answer) return;
			const now = textOf(page);
			const isSame =
				now.length === answer.lines.length &&
				now.every(({ line, text }, i) => {
					const then = answer.lines[i]!;
					return then.line === line && then.text === text;
				});
			return isSame ? answer.kinds : undefined;
		});
	}
}

/** Those that still hold: the line says the same, and nobody has tagged a word of it. */
function thatHold({ lines }: ImageDocument, found?: readonly Suggested[]): readonly Suggested[] {
	if (!found?.length) return [];
	const byId = new Map(lines.map((line) => [line.id, line]));
	return found.filter(({ line, text, tag }) => {
		const now = byId.get(line);
		return now?.text === text && !now.tags?.some(({ from, to }) => from < tag.to && tag.from < to);
	});
}

class Suggestions {
	#found = new SvelteMap<string, readonly Suggested[]>();
	#asked = new SvelteMap<string, Asked>();
	/** What each page was last asked for, and its lines at that time. */
	#answered = new SvelteMap<string, Answered>();
	readonly #pages = new WeakMap<ImageDocument, OnPage>();
	/** Whether the model is on this computer; null until that is known. */
	isHere = $state<boolean | null>(null);

	async check(): Promise<void> {
		const kept = await howMuchIsKept(Object.values(TAGGER_FILES)).catch(() => 'none');
		this.isHere = kept === 'all';
	}

	of = ({ id }: ImageDocument): Asked | undefined => this.#asked.get(id);

	/** Those that still hold, as `thatHold` has it. */
	on = (page: ImageDocument): readonly Suggested[] => this.#on(page).left;

	/** Whether these kinds were looked for on the page, and it says the same still. */
	hasLooked = (page: ImageDocument, kinds: readonly string[]): boolean =>
		this.#on(page).looked === askedFor(kinds);

	/** Those of the pages that have suggestions left, with them. */
	left(pages: readonly ImageDocument[]): Map<ImageDocument, readonly Suggested[]> {
		if (this.#found.size === 0) return new Map();
		return new Map(
			pages.flatMap((page) => {
				const own = this.#on(page).left;
				return own.length > 0 ? [[page, own]] : [];
			}),
		);
	}

	#on(page: ImageDocument): OnPage {
		let known = this.#pages.get(page);
		if (known) return known;
		// On its own: else it would stand still once the component is gone that was the first to ask.
		const make = () => new OnPage(page, this.#found, this.#answered);
		$effect.root(() => void (known = make()));
		// Without a browser no effect is run.
		known ??= make();
		this.#pages.set(page, known);
		return known;
	}

	/** Look for names of these kinds on a page. What was suggested there before gives way to it. */
	async ask(page: ImageDocument, kinds: readonly string[]): Promise<void> {
		const { id } = page;
		const asked = this.#asked.get(id);
		if (asked === 'looking' || typeof asked === 'object') return;
		this.#asked.set(id, 'looking');
		const lines = textOf(page);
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
		this.#answered.set(id, { kinds: askedFor(kinds), lines });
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
