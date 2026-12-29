/** The text of a page beside another one of its texts, line by line. */
import { untrack } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import {
	centredIn,
	compareTexts,
	placeOfLine,
	wordsWithin,
	type Amount,
	type ComparedLine,
	type Comparison,
	type Find,
	type Point,
	type Rect,
} from '@ra-atr/document';
import { linesInOrder, type Content } from '#lib/library/content.ts';
import type { Changed } from '#lib/library/edits.svelte.ts';
import type { ImageDocument, Line, LineGroup, TextVersion } from '#lib/types.ts';
import { comparing } from './comparing.svelte.ts';

/** A line, as each of the two texts has it. */
export interface Pair extends Omit<ComparedLine, 'line'> {
	id: string;
	/** The page's; null where only the other text has it. */
	line: Line | null;
	/** The block of the page that it is in; of a line that the page does not have, that of the line before it. */
	group: LineGroup | null;
	/** The line that only the other text has, and where that has it on the page: null where it does not say. */
	extra: { line: Line; place: Rect | null } | null;
	/** The first line that a person has written among those which the other text has for it. */
	written: Line | undefined;
}

/** A line as it stands on the page, to be cut out of that. */
export interface Cut {
	pair: Pair;
	place: Rect;
	/** The words in it that the other text has otherwise. */
	words: Rect[];
}

export type ComparedRow = { id: string } & (
	| { kind: 'pair'; pair: Pair }
	/** Lines that the two have alike, folded away. */
	| { kind: 'fold'; pairs: Pair[] }
	/** Where another block of the page begins. `number`: its place on the page, from 1. */
	| { kind: 'block'; group: LineGroup; number: number }
);

const idOf = (line: number): string => `line-${line}`;

/** So far from a cut it is still meant, in CSS pixels, and one that shows a difference before others so near. */
const [REACH, NEARER] = [24, 12];

/** The cut that somebody means who points at a place of the page, which is shown at `zoom`. */
export function cutNear(cuts: readonly Cut[], { x, y }: Point, zoom: number): Cut | undefined {
	const [near] = cuts
		.map((cut) => {
			const { place, pair } = cut;
			const [left, right] = [place.x - x, x - place.x - place.w];
			const [above, below] = [place.y - y, y - place.y - place.h];
			const far = zoom * Math.hypot(Math.max(left, 0, right), Math.max(above, 0, below));
			return { cut, far, rank: far - (pair.isSame ? 0 : NEARER) };
		})
		.filter(({ far }) => far <= REACH)
		.toSorted((one, other) => one.rank - other.rank);
	return near?.cut;
}

/** About where a line stands that comes right after that one, or right before it, on a page so high. */
function nextTo({ x, y, w, h }: Rect, by: 1 | -1, height = Infinity): Rect {
	return { x, y: Math.max(0, Math.min(y + by * h, height - h)), w, h };
}

export class ComparedPage {
	readonly version: TextVersion;
	readonly #page: ImageDocument;
	readonly #other: Content;
	readonly #others: readonly Line[];
	/** Whether the person has the line before them: it stays there. */
	readonly #isHeld: (line: number) => boolean;
	/** The lines that were not alike to begin with. */
	readonly #wereApart: ReadonlySet<string>;
	/** The page's lines from this one on have been put there since: only the other text had them. */
	readonly #firstNew: number;
	/** Lines that the two have alike, and that the person wants to see. */
	readonly #unfolded = new SvelteSet<string>();

	/** `text`: what stands in the other one, as it is on the page (`textOn`). */
	constructor(
		page: ImageDocument,
		version: TextVersion,
		text: Content,
		isHeld: (line: number) => boolean,
	) {
		this.#page = page;
		this.version = version;
		this.#other = text;
		this.#others = linesInOrder(text);
		this.#isHeld = isHeld;
		this.#wereApart = untrack(
			() => new Set(this.#pairs.filter(({ isSame }) => !isSame).map(({ id }) => id)),
		);
		this.#firstNew = untrack(() => page.lineCounter);
	}

	readonly #lines: Line[] = $derived.by(() => linesInOrder(this.#page));
	readonly #comparison: Comparison = $derived.by(() =>
		compareTexts(
			this.#lines.map(({ text }) => text),
			this.#others.map(({ text }) => text),
		),
	);

	readonly #pairs: Pair[] = $derived.by(() => {
		const groups = new Map(
			this.#page.groups.flatMap((group) => group.lineIds.map((line) => [line, group])),
		);
		let group: LineGroup | null = null;
		return this.#comparison.lines.map((of): Pair => {
			const written = of.other.lines.map((at) => this.#others[at]).find(({ edited }) => edited);
			if (of.line === null) {
				const [at] = of.other.lines;
				return { ...of, id: `other-${at}`, line: null, group, extra: this.#extra(at), written };
			}
			const line = this.#lines[of.line];
			group = groups.get(line.id) ?? null;
			return { ...of, id: idOf(line.id), line, group, extra: null, written };
		});
	});

	#extra(at: number): Pair['extra'] {
		const line = this.#others[at];
		const group = this.#other.groups.find(({ lineIds }) => lineIds.includes(line.id));
		return { line, place: group ? placeOfLine(line, group) : null };
	}

	/** How many lines there are, those that only one of the two has among them. */
	readonly total: number = $derived(this.#pairs.length);
	/** How many of them the two do not have alike. */
	readonly count: number = $derived(this.#pairs.filter(({ isSame }) => !isSame).length);
	/** Which part of the other text the page has otherwise, as `accuracy` counts it for a volume. */
	readonly share: Amount = $derived.by(() => {
		const { apart, other } = this.#comparison;
		return {
			letters: apart.letters / Math.max(1, other.letters),
			words: apart.words / Math.max(1, other.words),
		};
	});
	/** How many lines a person has written in each of the two, or taken over into it. */
	readonly corrected: { own: number; other: number } = $derived.by(() => {
		const countIn = (lines: readonly Line[]) => lines.filter(({ edited }) => edited).length;
		return { own: countIn(this.#lines), other: countIn(this.#others) };
	});
	/** The two have some of the lines in different places. */
	readonly isMoved: boolean = $derived(this.#pairs.some(({ isMoved }) => isMoved));

	readonly rows: ComparedRow[] = $derived.by(() => {
		const { groups } = this.#page;
		const rows: ComparedRow[] = [];
		let block: LineGroup | null = null;
		const put = (pair: Pair): void => {
			const { id, group } = pair;
			// Between lines from here and there it would say little of where these stand.
			if (comparing.isWhole && groups.length > 1 && group && group !== block)
				rows.push({
					id: `block-${group.id}`,
					kind: 'block',
					group,
					number: groups.indexOf(group) + 1,
				});
			block = group;
			rows.push({ id, kind: 'pair', pair });
		};
		let alike: Pair[] = [];
		const fold = (): void => {
			// To say that one line is the same takes as much room as the line itself.
			if (alike.length > 1) rows.push({ id: `fold-${alike[0].id}`, kind: 'fold', pairs: alike });
			else alike.forEach(put);
			alike = [];
		};
		for (const pair of this.#pairs) {
			if (this.#isShown(pair)) {
				fold();
				put(pair);
			} else alike.push(pair);
		}
		fold();
		return rows;
	});

	#wasApart({ id, line }: Pair): boolean {
		return this.#wereApart.has(id) || (line !== null && line.id >= this.#firstNew);
	}

	#isShown(pair: Pair): boolean {
		const { id, line, isSame } = pair;
		return (
			!isSame ||
			comparing.isWhole ||
			this.#wasApart(pair) ||
			this.#unfolded.has(id) ||
			(line !== null && this.#isHeld(line.id))
		);
	}

	/** The lines of the page that are shown, in reading order. */
	readonly order: { group: string; line: number }[] = $derived(
		this.rows.flatMap((row) => {
			const { line, group } = row.kind === 'pair' ? row.pair : {};
			return line && group ? { group: group.id, line: line.id } : [];
		}),
	);

	pair = (id: string | null): Pair | undefined => this.#pairs.find((pair) => pair.id === id);
	/** What the other text has for a line of the page's. */
	of = (line: number): Pair | undefined => this.pair(idOf(line));

	/** The next line that the two do not have alike after that one, or the one before it; round at the ends. */
	next(from: string | null, by: 1 | -1): Pair | undefined {
		const at = this.#pairs.findIndex(({ id }) => id === from);
		const apart = this.#pairs.flatMap(({ isSame }, i) => (isSame ? [] : i));
		const next =
			by > 0
				? (apart.find((i) => i > at) ?? apart[0])
				: (apart.findLast((i) => i < at) ?? apart.at(-1));
		return next === undefined ? undefined : this.#pairs[next];
	}

	unfold(pairs: readonly Pair[]): void {
		for (const { id } of pairs) this.#unfolded.add(id);
	}

	/** Show all the lines, or only those again that the two do not have alike. */
	showWhole(isWhole: boolean): void {
		comparing.isWhole = isWhole;
		this.#unfolded.clear();
	}

	/** It is the same since the person has seen to it. */
	isSettled = (pair: Pair): boolean => pair.isSame && this.#wasApart(pair);

	/**
	 * A line that only the other text has, as one of the page's: in the block of the line before it, or in that of the next
	 * one where it stands there. Null where the page has no line for it to stand beside.
	 */
	asOwn({ id, extra }: Pair): { after: Changed; line: Omit<Line, 'id'> } | null {
		if (!extra) return null;
		const { place, line } = extra;
		const at = this.#pairs.findIndex((pair) => pair.id === id);
		const before = this.#pairs.slice(0, at).findLast(({ line }) => line);
		const next = this.#pairs.slice(at).find(({ line }) => line);
		const holds = (beside: Pair | undefined): boolean =>
			!!place && !!beside?.group?.rect && centredIn(place, beside.group.rect);
		const isFirst = !before || (!holds(before) && holds(next));
		const beside = isFirst ? next : before;
		if (!beside?.line || !beside.group) return null;
		const { bbox } = beside.line;
		const { height } = this.#page.imageSize ?? {};
		return {
			after: { group: beside.group.id, line: isFirst ? null : beside.line.id },
			line: {
				text: line.text,
				// A page reader's lines all have the box of their block.
				bbox: beside.group.reader
					? bbox
					: place
						? { confidence: 1, ...place }
						: { ...nextTo(bbox, isFirst ? -1 : 1, height), confidence: 0 },
				...(line.words && { words: line.words, placed: line.placed }),
				confidence: 0,
				complete: true,
				edited: true,
			},
		};
	}

	/** The words of the page that the other text has otherwise. */
	readonly finds: Find[] = $derived.by(() =>
		this.#pairs.flatMap(({ line, group, apart }) =>
			line && group
				? apart.map(({ range }) => ({
						group: group.id,
						line: line.id,
						range,
						words: wordsWithin(line, range),
					}))
				: [],
		),
	);
	/** Every line that has a place on the page. A page reader's have one where their words do. */
	readonly cuts: Cut[] = $derived.by(() =>
		this.#pairs.flatMap((pair): Cut | [] => {
			const { line, group, apart, extra } = pair;
			const place = line && group ? placeOfLine(line, group) : extra?.place;
			if (!place) return [];
			const words = line?.placed ? apart.flatMap(({ range }) => wordsWithin(line, range)) : [];
			return {
				pair,
				place,
				words: words.map((at) => line!.words![at].bbox).filter(({ w }) => w > 0),
			};
		}),
	);
	/** Of the lines that the two do not have alike, how wide the widest stands on the page. */
	readonly widest: number = $derived(
		Math.max(0, ...this.cuts.flatMap(({ pair, place }) => (pair.isSame ? [] : place.w))),
	);
}
