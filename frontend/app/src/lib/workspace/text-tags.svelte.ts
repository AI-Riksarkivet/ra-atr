/** The words of a page's text that are marked for a tag, what they are tagged as, and what a model takes for names. */
import { boundsOf, cellOfWords, wordsTouched, type Range, type Tag } from '@ra-atr/document';
import type { PageFocus, PageTarget } from '@ra-atr/page-viewer';
import { edits } from '#lib/library/edits.svelte.ts';
import { suggestions, type Suggested } from '#lib/tagger/suggestions.svelte.ts';
import type { ImageDocument, Line, Rect } from '#lib/types.ts';
import { canChangeLines } from './remove.ts';

/** What it needs of the text's view. */
interface TaggedView {
	readonly page: ImageDocument;
	readonly focus: PageFocus;
	/** The words that were drawn over. */
	drawn: readonly { line: number; range: Range }[];
	/** The table that what is chosen stands in. */
	readonly tableInHand: object | undefined;
	lineOf(id: number): Line | undefined;
	textOf(line: number): string;
	chooseIn(line: number, at: { cell?: number; word?: number }): PageTarget | null;
}

export class TextTags {
	readonly #view: TaggedView;

	constructor(view: TaggedView) {
		this.#view = view;
	}

	/**
	 * The words that are marked for a tag: those that were drawn over, else the chosen word with all that is tagged with it,
	 * else what stands in the chosen cell. By their places in each line.
	 */
	readonly marked: readonly { line: Line; words: Range }[] = $derived.by(() => {
		const { chosenWord, chosenCell } = this.#view.focus;
		const on = (id: number, words: Range | null) => {
			const line = this.#view.lineOf(id);
			return line && words ? [{ line, words }] : [];
		};
		if (this.#view.drawn.length > 0)
			return this.#view.drawn.flatMap(({ line, range }) =>
				on(line, wordsTouched(this.#view.textOf(line), range)),
			);
		if (chosenWord) {
			const { line, word } = chosenWord;
			const tag =
				this.#view.lineOf(line)?.tags?.find(({ from, to }) => from <= word && word < to) ??
				this.inHand?.tag;
			return on(line, tag ? [tag.from, tag.to] : [word, word + 1]);
		}
		if (!chosenCell) return [];
		const cells = cellOfWords(this.#view.textOf(chosenCell.line));
		const from = cells.indexOf(chosenCell.cell);
		return on(chosenCell.line, from < 0 ? null : [from, cells.lastIndexOf(chosenCell.cell) + 1]);
	});

	/** Round them on the page, where they are more than the one word that is chosen: a frame in each line. */
	readonly markedPlaces: readonly Rect[] = $derived.by(() =>
		this.marked.flatMap(({ line, words: [from, to] }) => {
			const places = to - from > 1 && line.placed ? (line.words ?? []).slice(from, to) : [];
			return boundsOf(places.map(({ bbox }) => bbox).filter(({ w }) => w > 0)) ?? [];
		}),
	);

	/** What they say; '' for none. */
	readonly markedText: string = $derived.by(() =>
		this.marked
			.map(({ line: { text }, words }) => (text.match(/\S+/g) ?? []).slice(...words).join(' '))
			.join(' '),
	);

	/** The words of the chosen line that are marked once there is one more of them, or one less; null where that cannot be. */
	grown(by: 1 | -1): { line: number; text: string; words: Range } | null {
		const [first, ...more] = this.marked;
		if (!first || more.length > 0 || this.#view.tableInHand) return null;
		const { line, words } = first;
		const to = words[1] + by;
		const isThere = to > words[0] && to <= (line.text.match(/\S+/g) ?? []).length;
		return isThere ? { line: line.id, text: line.text, words: [words[0], to] } : null;
	}

	/** Whether all of them are of that kind. */
	isTagged = (kind: string): boolean =>
		this.marked.length > 0 &&
		this.marked.every(({ line: { tags = [] }, words: [from, to] }) =>
			tags.some((tag) => tag.kind === kind && tag.from <= from && tag.to >= to),
		);

	/** Say what they name; null: nothing any more. */
	tagAs(kind: string | null): void {
		if (!canChangeLines(this.#view.page)) return;
		for (const { line, words } of this.marked) edits.tag(this.#view.page, line, words, kind);
	}

	/** What a model takes for names on this page, where nobody has said yet whether they are: in the order of the text. */
	readonly suggested: readonly Suggested[] = $derived.by(() => suggestions.on(this.#view.page));
	readonly #suggested: ReadonlyMap<number, readonly Tag[]> = $derived(
		new Map(
			[...Map.groupBy(this.suggested, ({ line }) => line)].map(([line, all]) => [
				line,
				all.map(({ tag }) => tag),
			]),
		),
	);
	suggestedIn = (line: number): readonly Tag[] | undefined => this.#suggested.get(line);

	/** The suggestion that the chosen word is of. */
	readonly inHand: Suggested | undefined = $derived.by(() => {
		const { chosenWord } = this.#view.focus;
		return this.suggested.find(
			({ line, tag }) =>
				line === chosenWord?.line && tag.from <= chosenWord.word && chosenWord.word < tag.to,
		);
	});

	/** Choose the suggestion at that place among them; after the last comes the first. */
	toSuggestion(at: number): PageTarget | null {
		const next = this.suggested[at] ?? this.suggested[0];
		if (!next) return null;
		this.#view.drawn = [];
		return this.#view.chooseIn(next.line, { word: next.tag.from });
	}

	/** Say what the suggestion in hand is, or with null that it is nothing, and have the next one. */
	decide(kind: string | null): PageTarget | null {
		const { inHand } = this;
		if (!inHand) return null;
		const at = this.suggested.indexOf(inHand);
		if (kind === null) suggestions.drop(this.#view.page, inHand);
		else this.tagAs(kind);
		return this.toSuggestion(at);
	}

	/** Take all that is left as it is suggested. */
	acceptAll(): void {
		if (canChangeLines(this.#view.page)) edits.tagAll(this.#view.page, this.suggested);
	}

	/** No words are marked for a tag any more; the line is still chosen. */
	leaveWords(): void {
		this.#view.drawn = [];
		const { chosenLine } = this.#view.focus;
		if (chosenLine !== null) this.#view.chooseIn(chosenLine, {});
	}
}
