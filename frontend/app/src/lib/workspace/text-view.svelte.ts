/**
 * What the text beside a page shows of it: all of it, what is searched for in it, or what is left to look at. And the
 * step from one find to the next, on the page and in the text at once.
 */
import {
	areSeen,
	boundsOf,
	cellOfWords,
	certaintyOf,
	certaintyOver,
	kindsOn,
	PageText,
	partsOfFind,
	placeOfLine,
	readingOrder,
	wordsTouched,
	wordsWithin,
	type Find,
	type Range,
	type Tag,
} from '@ra-atr/document';
import {
	foundOn,
	pageMarks,
	textSize,
	type CellRef,
	type Found,
	type Only,
	type PageFocus,
	type PageTarget,
	type WordRef,
} from '@ra-atr/page-viewer';
import { sureOfLine } from '@ra-atr/reading';
import { amountOf } from '#lib/amounts.ts';
import { blockName } from '#lib/block-names.ts';
import { reading } from '#lib/engine/reading.svelte.ts';
import { t } from '#lib/i18n.svelte.ts';
import { canBeJoined, edits, type Changed } from '#lib/library/edits.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import { cellsIn, hasText, rowIn, type Row } from '#lib/library/table-rows.ts';
import { isHere, type AnyText } from '#lib/library/versions.ts';
import { suggestions, type Suggested } from '#lib/tagger/suggestions.svelte.ts';
import { textName } from '#lib/text-names.ts';
import type { ImageDocument, Line, LineGroup, Rect } from '#lib/types.ts';
import { InView } from '#lib/ui/in-view.svelte.ts';
import { ComparedPage, type Pair } from './compared-page.svelte.ts';
import { comparing, contentOfText } from './comparing.svelte.ts';
import { largeTable } from './large-table.svelte.ts';
import { look } from './look.svelte.ts';
import {
	cellText,
	cellTexts,
	fitOf,
	fitsOn,
	lineText,
	rowText,
	tableOf,
	type Fit,
	type Table,
} from './pieces.ts';
import { canChangeLines } from './remove.ts';
import { emptyColumns, withChange, withWritten, type TableChange } from './table-changes.ts';
import { sorted } from './sort.ts';
import { areaOf, holds, sizeOf, type Area } from './table-area.ts';
import type { Spot } from './table-steps.ts';
import {
	ALL_TEXT,
	asksForLines,
	doubtsIn,
	isOfKind,
	lengthOf,
	passes,
	stateOf,
	type TextFilter,
} from './text-filter.ts';

export interface ShownBlock {
	group: LineGroup;
	/** Its place on the page, from 1. */
	number: number;
	/** The lines that are shown. */
	lines: Line[];
	/** How many of them are asked for: what the person has before them is shown also where it is not. */
	asked: number;
	/** How many lines it has. */
	all: number;
	/** How sure the model was of its words (`certaintyOver`); null where it does not say, and while the page is read. */
	certainty: number | null;
	/** A person has seen to all of its lines. */
	isSeen: boolean;
}

/** What each cell of a row says, and which of its words nobody has seen to: by these a change is found in it. */
const saidInCells = (line: Line): string[] =>
	cellsIn(line).map(({ text, words }) =>
		[text, ...words.map(({ certainty }) => certainty)].join('\t'),
	);

/** The most milliseconds between the clicks of a double click: browsers go by the system, and do not say. */
const DOUBLE_CLICK = 500;

export class TextView {
	readonly page: ImageDocument;
	readonly focus: PageFocus;

	/** What is searched for. */
	query = $state('');
	/** The kind of block that is pointed at in the filter: the page shows where they are. */
	pointedKind = $state<string | null>(null);
	#beside = $state.raw<ComparedPage | null>(null);
	/** Names the text that was asked for last to have the page beside, and the part of the scan that it is of. */
	#besideOf: string | null = null;
	/** The line that is chosen of those that only the other text has, by its `Pair`. The page has none to choose. */
	#extra = $state<string | null>(null);
	/** The one of these that is pointed at. */
	#pointedExtra = $state<string | null>(null);
	/** Of the comparison, the lines that its list has in view, by their `Pair`. */
	readonly inView = new InView();
	/** The line that is being corrected. */
	editing = $state<number | null>(null);
	/** Before how many letters of it the cursor is to stand when its field opens; null: as the field has it. */
	caret: number | null = null;
	/** The columns of the table that is being written in, once what is written there asks for others than it has. */
	#room = $state.raw<{ block: string; columns: string } | null>(null);
	/**
	 * The line corrected last. It stays where it is, though it may be none of those any more that were asked for then
	 * (`by`), until something else is asked for.
	 */
	#edited = $state.raw<{ line: number; by: string } | null>(null);
	/** The words that the person has drawn over in the text, by the letters of each line. */
	drawn = $state.raw<readonly { line: number; range: Range }[]>([]);
	#current = $state.raw<Find | null>(null);
	/** The row whose editor a press outside of it closes keeps the height that it had until that press is over. */
	held = $state.raw<{ line: number; height: number } | null>(null);
	#release: ReturnType<typeof setTimeout> | undefined;
	/** While a part of the text is shown its blocks are folded apart from how they are kept. */
	#folded = $state.raw<{ by: string; ids: ReadonlySet<string> }>({ by: '', ids: new Set() });
	/** Goes up with each change that ends where something is chosen: that is to be shown, though it was chosen before. */
	changes = $state(0);
	/** Where a region or a line is that was moved, for a screen reader; '' once something is chosen. */
	#movedTo = $state('');

	/** The words that the person came here with, from a search. */
	readonly #brought: string;
	/** What they came for is still what is marked. */
	readonly isBrought: boolean = $derived.by(
		() => this.query !== '' && this.query === this.#brought,
	);

	constructor(page: ImageDocument, focus: PageFocus, query = '') {
		this.page = page;
		this.focus = focus;
		this.query = query;
		this.#brought = query;
	}

	/** The whole page is being read: its text is shown as it comes, whatever is asked for else. */
	readonly isWritten: boolean = $derived.by(() => reading.resultOf(this.page) === null);
	/** Its text stands beside another one: all of it, whatever is asked for else. */
	readonly isCompared: boolean = $derived(comparing.isOn && !this.isWritten);
	readonly #asked: TextFilter = $derived(this.isWritten || this.isCompared ? ALL_TEXT : look.only);
	/** What the two have alike, and what not; null until the other text is here. */
	readonly compared: ComparedPage | null = $derived(this.isCompared ? this.#beside : null);
	#pairOf(line: number | null): string | undefined {
		return line === null ? undefined : this.compared?.of(line)?.id;
	}
	/** The line of the comparison that is chosen, and the one that is pointed at: its `Pair`. */
	readonly chosenPair: string | null = $derived.by(
		() => this.#pairOf(this.focus.chosenLine) ?? this.#extra,
	);
	readonly pointedPair: string | null = $derived.by(
		() => this.#pairOf(this.focus.hoveredLine) ?? this.#pointedExtra,
	);

	readonly #lines: Map<number, Line> = $derived.by(
		() => new Map(this.page.lines.map((line) => [line.id, line])),
	);
	/** By line: its place on the whole page, from 1, whichever of them are shown. */
	readonly places: ReadonlyMap<number, number> = $derived.by(() => {
		const lines = this.page.groups.flatMap(({ lineIds }) => lineIds);
		return new Map(lines.filter((id) => this.#lines.has(id)).map((id, i) => [id, i + 1]));
	});
	readonly wanted: string = $derived(this.isCompared && !largeTable.isOn ? '' : this.query.trim());
	readonly #text = $derived.by(() => new PageText(this.page));
	/** Every place of what is searched for, on the whole page. */
	readonly #sought: Find[] = $derived.by(() => this.#text.finds(this.wanted));
	/** The lines that it stands in: more than one where a passage goes over the end of a line. */
	readonly #soughtIn: ReadonlySet<number> = $derived.by(
		() => new Set(this.#sought.flatMap(partsOfFind).map(({ line }) => line)),
	);
	/** Names the part of the lines that is shown; '' for all of them. */
	readonly #part: string = $derived.by(() => {
		const { states, certainty, length } = this.#asked;
		return this.wanted || asksForLines(this.#asked)
			? JSON.stringify([this.wanted, states, certainty, length])
			: '';
	});
	readonly narrowed: boolean = $derived(this.#part !== '' || this.#asked.kinds.length > 0);
	/** Names what is asked for, of the lines and of the blocks. */
	readonly #asking: string = $derived.by(() => JSON.stringify([this.wanted, this.#asked]));

	/** The lines within each region are in the order of how sure the model was, the least sure first or last; null: as read. */
	sort = $state<'up' | 'down' | null>(null);
	/** Some region has lines to be sorted. The rows of a table belong where they are. */
	readonly canSort: boolean = $derived.by(
		() =>
			!this.isWritten &&
			!this.isCompared &&
			!this.missing &&
			this.page.groups.some(({ id, lineIds }) => lineIds.length > 1 && !this.tables.has(id)),
	);
	/** The order that the lines were sorted in last, and what it was made for. */
	#ranked: { by: string; ranks: ReadonlyMap<number, number> } | null = null;
	/**
	 * By line: its place in that order; null where they are as they are read. It stays as it is until the person asks anew,
	 * or the page has other lines: one that they correct would be gone from under their hands.
	 */
	readonly #ranks: ReadonlyMap<number, number> | null = $derived.by(() => {
		// Formatted text is read from its beginning.
		if (this.sort === null || !this.canSort || look.textAs === 'text') return (this.#ranked = null);
		const ids = [...this.places.keys()];
		const by = JSON.stringify([this.sort, ids]);
		if (this.#ranked?.by === by) return this.#ranked.ranks;
		const inOrder = sorted(ids, (id) => certaintyOf(this.#lines.get(id)!), this.sort === 'down');
		const ranks = new Map(inOrder.map((id, i) => [id, i]));
		this.#ranked = { by, ranks };
		return ranks;
	});

	readonly blocks: ShownBlock[] = $derived.by(() => {
		const only = this.#asked;
		const { chosenLine, chosenGroup } = this.focus;
		const edited = this.#edited?.by === this.#asking ? this.#edited.line : null;
		/** What the person has before them stays there; but where the search finds nothing, that is what they see. */
		const isKept = !this.wanted || this.#sought.length > 0;
		const held = new Set([this.editing, edited, isKept ? chosenLine : null]);
		const isWanted = (line: Line): boolean =>
			(!this.wanted || this.#soughtIn.has(line.id)) && passes(line, only);
		const ranks = this.#ranks;
		return this.page.groups.flatMap((group, i) => {
			const all = group.lineIds.flatMap((id) => this.#lines.get(id) ?? []);
			const ofKind = isOfKind(group, only);
			const lines = all.filter((line) => held.has(line.id) || (ofKind && isWanted(line)));
			if (ranks && !this.tables.has(group.id))
				lines.sort((a, b) => ranks.get(a.id)! - ranks.get(b.id)!);
			const isShown =
				lines.length > 0 || (isKept && group.id === chosenGroup) || (ofKind && !this.#part);
			if (!isShown) return [];
			const certainty = this.isWritten ? null : certaintyOver(all);
			return {
				group,
				number: i + 1,
				lines,
				asked: ofKind ? lines.filter(isWanted).length : 0,
				all: all.length,
				certainty,
				isSeen: !this.isWritten && areSeen(all),
			};
		});
	});

	/** How many lines are asked for. */
	readonly asked: number = $derived(this.blocks.reduce((sum, { asked }) => sum + asked, 0));

	/** How many blocks the page has of each kind. */
	readonly kinds: ReadonlyMap<string, number> = $derived.by(() => kindsOn(this.page));

	/** Why no line of the page says how sure the model was of it; null where one does. */
	readonly missing: 'unread' | 'notSent' | null = $derived.by(() => {
		const { lines } = this.page;
		if (lines.some(({ confidence }) => confidence > 0)) return null;
		return lines.some(({ complete }) => complete) ? 'notSent' : 'unread';
	});

	/** Of the lines that the rest of the filter lets through: how sure the model was of each, and how long it is. */
	readonly spread: { certainty: number[]; length: number[] } = $derived.by(() => {
		const only = this.#asked;
		const lines = this.page.groups
			.filter((group) => isOfKind(group, only))
			.flatMap(({ lineIds }) => lineIds.flatMap((id) => this.#lines.get(id) ?? []))
			.filter((line) => !this.wanted || this.#soughtIn.has(line.id));
		return {
			certainty: lines.flatMap((line) =>
				passes(line, only, 'certainty') ? (certaintyOf(line) ?? []) : [],
			),
			length: lines.flatMap((line) => (passes(line, only, 'length') ? (lengthOf(line) ?? []) : [])),
		};
	});

	/** How high the text stands on the page, in its pixels. */
	readonly textHeight: number | undefined = $derived.by(() => textSize(pageMarks(this.page))?.high);

	/** By block: the table that its lines are the rows of. */
	readonly tables: ReadonlyMap<string, Table> = $derived.by(
		() =>
			new Map(
				this.page.groups.flatMap(({ id, lineIds }) => {
					const table = tableOf(lineIds.map((line) => this.textOf(line)));
					return table ? [[id, table] as const] : [];
				}),
			),
	);

	/** By table: how its rows fit together. */
	readonly fits: ReadonlyMap<string, Fit> = $derived.by(() =>
		this.isWritten ? new Map() : fitsOn(this.page),
	);

	textOf(line: number): string {
		return this.#lines.get(line)?.text ?? '';
	}

	/** All rows of a table, whichever of them are shown in the list. */
	rowsOf(block: string): Line[] {
		const group = this.page.groups.find(({ id }) => id === block);
		return group?.lineIds.flatMap((id) => this.#lines.get(id) ?? []) ?? [];
	}

	/** The columns that a table's rows lie in, for `grid-template-columns`. */
	columnsOf(block: string): string | undefined {
		return this.#room?.block === block ? this.#room.columns : this.tables.get(block)?.columns;
	}

	/** A table's row is being written in: the columns make room for that. For null they are the table's own again. */
	makeRoom(line: number, written: string | null): void {
		const group = this.groupOf(line);
		const table =
			written !== null &&
			group &&
			tableOf(group.lineIds.map((id) => (id === line ? written : this.textOf(id))));
		if (!table) this.#room = null;
		// Not told at every letter: all the rows would be laid out anew.
		else if (table.columns !== this.columnsOf(group.id))
			this.#room = { block: group.id, columns: table.columns };
	}

	/** The lines that are shown, in the order that they stand in. */
	readonly order: { group: string; line: number }[] = $derived(
		this.compared?.order ??
			this.blocks.flatMap(({ group, lines }) =>
				lines.map(({ id: line }) => ({ group: group.id, line })),
			),
	);

	/** Every place of what is searched for; else, while only what the model doubted is shown, every doubt. */
	readonly finds: Find[] = $derived.by(() => {
		const finds = this.#finds();
		if (!this.#ranks) return finds;
		const place = new Map(this.order.map(({ line }, i) => [line, i]));
		return finds.toSorted((a, b) => place.get(a.line)! - place.get(b.line)!);
	});
	#finds(): Find[] {
		if (this.wanted) {
			// An enlarged table has all its rows, whichever of them the list has.
			if (largeTable.isOn) return this.#sought;
			const shown = new Set(this.order.map(({ line }) => line));
			return this.#sought.flatMap((find) => {
				const [first, ...on] = partsOfFind(find).filter(({ line }) => shown.has(line));
				return first ? { ...first, on } : [];
			});
		}
		if (!this.#asked.states.includes('unsure')) return [];
		return this.blocks.flatMap(({ group, lines }) =>
			lines.flatMap((line) =>
				doubtsIn(line).map((range) => ({
					group: group.id,
					line: line.id,
					range,
					words: wordsWithin(line, range),
				})),
			),
		);
	}

	/** What of the page is shown, while that is not all of it: the rest steps back on the page too. */
	readonly only: Only | null = $derived.by(() => {
		const { pointedKind } = this;
		if (pointedKind !== null) {
			const groups = this.page.groups.filter((group) => isOfKind(group, { kinds: [pointedKind] }));
			return {
				groups: new Set(groups.map(({ id }) => id)),
				lines: new Set(groups.flatMap(({ lineIds }) => lineIds)),
				eachLine: false,
			};
		}
		if (!this.narrowed) return null;
		return {
			groups: new Set(this.blocks.map(({ group }) => group.id)),
			lines: new Set(this.order.map(({ line }) => line)),
			// A find is marked by itself.
			eachLine: this.finds.length === 0 && asksForLines(this.#asked),
		};
	});

	/** By line: each stretch of it that was found, and which of the finds that is a part of. */
	readonly #marked = $derived.by(() => {
		const parts = this.finds.flatMap((find, i) =>
			partsOfFind(find).map(({ line, range }) => ({ line, range, i })),
		);
		return Map.groupBy(parts, ({ line }) => line);
	});

	/** Which of the finds is stepped to, from 0; -1 for none yet. */
	readonly at: number = $derived.by(() => this.#atIn(this.finds));
	#atIn(finds: readonly Find[]): number {
		const now = this.#current;
		return finds.findIndex(({ line, range }) => line === now?.line && range[0] === now.range[0]);
	}

	/** What was searched for and found in a line, and which of it is stepped to; -1 for none of it. */
	foundIn(line: number): { ranges: Range[]; current: number } {
		const own = this.wanted ? (this.#marked.get(line) ?? []) : [];
		return {
			ranges: own.map(({ range }) => range),
			current: own.findIndex(({ i }) => i === this.at),
		};
	}

	/**
	 * Where on the page the other finds stand: their words, or the line where no more is known. Beside another text, what
	 * that has otherwise, and the lines that only that has.
	 */
	readonly found: Found[] = $derived.by(() => {
		if (this.compared) {
			const { finds, cuts } = this.compared;
			const lit = [this.#extra, this.#pointedExtra];
			const added = cuts.filter(({ pair }) => pair.extra && !pair.isSame);
			return [
				...foundOn(this.page, finds),
				...added.map(({ pair, place }) => ({
					rect: place,
					word: null,
					isLit: lit.includes(pair.id),
				})),
			];
		}
		// The first word of the one that is stepped to is chosen there, and marked as that.
		const others = this.finds.flatMap((find, i) => partsOfFind(find).slice(i === this.at ? 1 : 0));
		return foundOn(this.page, others);
	});

	/** What was found in a block. */
	findsIn = (block: string): Find[] => this.finds.filter(({ group }) => group === block);

	/** Go to the next find, or the one before; round at the ends. In a `block`: to one of its own. */
	step(by: 1 | -1, block?: string): PageTarget | null {
		const finds = block === undefined ? this.finds : this.findsIn(block);
		if (finds.length === 0) return null;
		const at = this.#atIn(finds);
		const next = at < 0 ? this.#nearest(finds, by, block) : at + by + finds.length;
		const find = finds[next % finds.length];
		this.#current = find;
		const [word] = find.words;
		const { group, line, range } = find;
		// Also where the row does not know its words.
		const cell = this.tables.has(group)
			? { line, cell: this.textOf(line).slice(0, range[0]).split('\t').length - 1 }
			: undefined;
		return this.choose({ group, line, cell, word: word === undefined ? null : { line, word } });
	}

	/** The first of the finds from the chosen line on, or the last one before it. */
	#nearest(finds: readonly Find[], by: 1 | -1, block?: string): number {
		const lines =
			block === undefined
				? this.order.map(({ line }) => line)
				: this.rowsOf(block).map(({ id }) => id);
		const place = new Map(lines.map((line, i) => [line, i]));
		const from = place.get(this.focus.chosenLine ?? -1) ?? 0;
		const next = finds.findIndex(({ line }) => place.get(line)! >= from);
		if (by > 0) return Math.max(0, next);
		return (next <= 0 ? finds.length : next) - 1;
	}

	/**
	 * Have that one of the page's texts beside what stands on it, or beside `own`, or none. False where one of them cannot be
	 * had any more. What was compared before stays until they are there.
	 */
	async compareWith(version: AnyText | null, own?: AnyText): Promise<boolean> {
		const left = own && !isHere(own) ? own : undefined;
		// What was read on the page is another text once that was read again.
		const of =
			version &&
			JSON.stringify([
				...[version, left].map((text) => text?.isAsRead && [text.id, text.made?.at]),
				version.id,
				left?.id,
				this.page.part,
			]);
		if (of === this.#besideOf) return true;
		this.#besideOf = of;
		const [text, ownText] = await Promise.all(
			[version, left].map((text) => text && contentOfText(this.page, text)),
		);
		// Another one was asked for meanwhile.
		if (of !== this.#besideOf) return true;
		this.#extra = null;
		this.#beside =
			version && text && ownText !== null
				? new ComparedPage(
						this.page,
						version,
						text,
						(line) => [this.editing, this.#edited?.line, this.focus.chosenLine].includes(line),
						ownText,
					)
				: null;
		return !version || (text !== null && ownText !== null);
	}

	/** Choose a line of the comparison; of one that only the other text has, the place on the page that it says. */
	choosePair({ id, line, group, extra }: Pair): PageTarget | Rect | null {
		if (line && group) return this.goTo({ group: group.id, line: line.id });
		this.focus.choose(null);
		this.#extra = id;
		return extra?.place ?? null;
	}

	/** The pointer is over a line of the comparison, or over none. `on`: what of the page's line it is over. */
	pointAt(pair: Pair | null, on: PageTarget | null = null): void {
		const { line, group } = pair ?? {};
		this.focus.point(on ?? (line && group ? { group: group.id, line: line.id } : null));
		this.#pointedExtra = pair?.extra ? pair.id : null;
	}

	/** Go to the next line that the two texts do not have alike, or to the one before; round at the ends. */
	stepApart(by: 1 | -1): PageTarget | Rect | null {
		const next = this.compared?.next(this.chosenPair, by);
		return next ? this.choosePair(next) : null;
	}

	/** Whether the page can have what the other text has for a line: that is something else, or a line more. */
	canTake({ line, other, isSame }: Pair): boolean {
		if (!this.compared?.isOwn) return false;
		const canAdd = this.page.lines.length > 0 && canChangeLines(this.page);
		return !isSame && other.text !== '' && (line !== null || canAdd);
	}

	/** Have on the page what the other text has for a line: in place of what the page has, or as a line more. */
	takeOther(pair: Pair | undefined): void {
		const { compared } = this;
		if (!pair || !compared || !this.canTake(pair)) return;
		const takenFrom = textName(compared.version);
		if (pair.line) {
			this.#write(pair.line, pair.other.text, takenFrom);
			return;
		}
		const own = compared.asOwn(pair);
		if (!own) return;
		const { after, line } = own;
		const text = this.tables.has(after.group) ? line.text : lineText(line.text);
		const added = edits.addLine(this.page, after, { ...line, text, takenFrom });
		if (added && this.#extra === pair.id) this.#chooseWhere(added);
	}

	/** Where on the page what is chosen is to be brought into view. */
	get chosen(): PageTarget | Rect | null {
		const { chosenGroup, chosenLine: line, chosenCell: cell, chosenWord: word } = this.focus;
		const group = this.groupOf(line)?.id ?? chosenGroup;
		if (group !== null) return { group, line, cell, word };
		return this.compared?.pair(this.#extra)?.extra?.place ?? null;
	}

	/**
	 * What shows on the page where that is. A row of a table without a word, as one that a person has put in, has no place
	 * of its own there: what is to stand in it is looked for beside the nearest row that has one.
	 */
	nearOnPage(target: PageTarget): PageTarget {
		const group = this.groupOf(target.line);
		if (!group || !this.tables.has(group.id)) return target;
		const rows = this.rowsOf(group.id);
		const at = rows.findIndex(({ id }) => id === target.line);
		const isPlaced = (line: Line): boolean => placeOfLine(line, group) !== null;
		if (isPlaced(rows[at])) return target;
		const near = rows.slice(0, at).findLast(isPlaced) ?? rows.slice(at).find(isPlaced);
		if (!near) return target;
		const cell = target.cell ? { line: near.id, cell: target.cell.cell } : null;
		return { group: group.id, line: near.id, cell, word: null };
	}

	/** Nothing is chosen any more, on the page and beside it. */
	clear(): void {
		this.#extra = null;
		this.focus.clear();
	}

	/** Choose the next line, or the one before, also where two texts are compared of which none is the page's own. */
	stepRow(by: 1 | -1): PageTarget | Rect | null {
		const { compared } = this;
		if (!compared || compared.isOwn) return this.stepLine(by);
		const pairs = compared.rows.flatMap((row) => (row.kind === 'pair' ? row.pair : []));
		const at = pairs.findIndex(({ id }) => id === this.chosenPair);
		const next = at < 0 ? pairs.at(by > 0 ? 0 : -1) : pairs[at + by];
		return next ? this.choosePair(next) : null;
	}

	/** Choose the next line, or the one before; from a block its first line, or the one before that. */
	stepLine(by: 1 | -1): PageTarget | null {
		const { chosenGroup, chosenLine } = this.focus;
		const from = this.order.findIndex(
			({ group, line }) => line === chosenLine || group === chosenGroup,
		);
		const isBefore = chosenGroup !== null && by > 0;
		const to = from < 0 ? this.order.at(by > 0 ? 0 : -1) : this.order[from + (isBefore ? 0 : by)];
		return to ? this.goTo(to) : null;
	}

	/** Choose a line; from a cell of a table, the cell of the same column in it. */
	goTo({ group, line }: { group: string; line: number }): PageTarget {
		const { chosenCell } = this.focus;
		const isBelow = chosenCell !== null && this.groupOf(chosenCell.line)?.id === group;
		return this.choose({ group, line, cell: isBelow ? { line, cell: chosenCell.cell } : null });
	}

	/** The table that the chosen line is a row of. */
	get #table(): Table | undefined {
		return this.tables.get(this.groupOf(this.focus.chosenLine)?.id ?? '');
	}

	/** Go along the chosen line: in a table from cell to cell, else from word to word. */
	stepAlong(by: 1 | -1): PageTarget | null {
		const table = this.#table;
		if (!table) return this.stepWord(by);
		const { chosenLine, chosenCell } = this.focus;
		const cell = (chosenCell?.cell ?? -1) + by;
		return cell < table.cells ? this.#chooseIn(chosenLine!, cell < 0 ? {} : { cell }) : null;
	}

	/** Choose the next word of the chosen line, or the one before; before the first is the line itself. */
	stepWord(by: 1 | -1): PageTarget | null {
		const { chosenLine, chosenCell, chosenWord } = this.focus;
		const line = this.#lines.get(chosenLine ?? -1);
		if (!line?.placed || !line.words) return null;
		/** How many words stand before the chosen cell. */
		const before = cellOfWords(line.text).filter((cell) => cell < (chosenCell?.cell ?? 0)).length;
		let word = chosenWord ? chosenWord.word + by : by > 0 ? before : before - 1;
		while (line.words[word]?.bbox.w === 0) word += by;
		return word < line.words.length ? this.#chooseIn(line.id, word < 0 ? {} : { word }) : null;
	}

	/**
	 * The words that are marked for a tag: those that were drawn over, else the chosen word with all that is tagged with it,
	 * else what stands in the chosen cell. By their places in each line.
	 */
	readonly marked: readonly { line: Line; words: Range }[] = $derived.by(() => {
		const { chosenWord, chosenCell } = this.focus;
		const on = (id: number, words: Range | null) => {
			const line = this.#lines.get(id);
			return line && words ? [{ line, words }] : [];
		};
		if (this.drawn.length > 0)
			return this.drawn.flatMap(({ line, range }) =>
				on(line, wordsTouched(this.textOf(line), range)),
			);
		if (chosenWord) {
			const { line, word } = chosenWord;
			const tag =
				this.#lines.get(line)?.tags?.find(({ from, to }) => from <= word && word < to) ??
				this.inHand?.tag;
			return on(line, tag ? [tag.from, tag.to] : [word, word + 1]);
		}
		if (!chosenCell) return [];
		const cells = cellOfWords(this.textOf(chosenCell.line));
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
		if (!first || more.length > 0 || this.#table) return null;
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
		if (!canChangeLines(this.page)) return;
		for (const { line, words } of this.marked) edits.tag(this.page, line, words, kind);
	}

	/** What a model takes for names on this page, where nobody has said yet whether they are: in the order of the text. */
	readonly suggested: readonly Suggested[] = $derived.by(() => suggestions.on(this.page));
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
		const { chosenWord } = this.focus;
		return this.suggested.find(
			({ line, tag }) =>
				line === chosenWord?.line && tag.from <= chosenWord.word && chosenWord.word < tag.to,
		);
	});

	/** Choose the suggestion at that place among them; after the last comes the first. */
	toSuggestion(at: number): PageTarget | null {
		const next = this.suggested[at] ?? this.suggested[0];
		if (!next) return null;
		this.drawn = [];
		return this.#chooseIn(next.line, { word: next.tag.from });
	}

	/** Say what the suggestion in hand is, or with null that it is nothing, and have the next one. */
	decide(kind: string | null): PageTarget | null {
		const { inHand } = this;
		if (!inHand) return null;
		const at = this.suggested.indexOf(inHand);
		if (kind === null) suggestions.drop(this.page, inHand);
		else this.tagAs(kind);
		return this.toSuggestion(at);
	}

	/** Take all that is left as it is suggested. */
	acceptAll(): void {
		if (canChangeLines(this.page)) edits.tagAll(this.page, this.suggested);
	}

	/** No words are marked for a tag any more; the line is still chosen. */
	leaveWords(): void {
		this.drawn = [];
		const { chosenLine } = this.focus;
		if (chosenLine !== null) this.#chooseIn(chosenLine, {});
	}

	/** The block that a line is in. */
	groupOf(line: number | null): LineGroup | undefined {
		return line === null
			? undefined
			: this.page.groups.find(({ lineIds }) => lineIds.includes(line));
	}

	/** Choose a cell or a word of a line, or the line itself. */
	#chooseIn(line: number, { cell, word }: { cell?: number; word?: number }): PageTarget | null {
		const group = this.groupOf(line);
		if (!group) return null;
		return this.choose({
			group: group.id,
			line,
			cell: cell === undefined ? null : { line, cell },
			word: word === undefined ? null : { line, word },
		});
	}

	/** Choose something on the page and in the text, where its block opens for it; a word of a table in its cell. */
	choose({ group, line, word = null, cell }: PageTarget): PageTarget {
		if (line !== null) this.fold(group, false);
		const target = { group, line, cell: cell ?? (word && this.#cellOf(word)), word };
		this.#extra = null;
		this.#movedTo = '';
		this.focus.choose(target);
		return target;
	}

	/** The cell that a word stands in, where its line is a table's row. */
	#cellOf({ line, word }: WordRef): CellRef | null {
		const text = this.textOf(line);
		return text.includes('\t') ? { line, cell: cellOfWords(text)[word] } : null;
	}

	/** Whether a person can say what a region is, and where it comes: not while the page is read, nor beside another text. */
	get canArrange(): boolean {
		return canChangeLines(this.page) && !this.isCompared;
	}

	/** Say of what kind a region is, and choose it; null where that is nothing new. */
	setKind(group: LineGroup, blockClass: string): PageTarget | null {
		const isNew = this.canArrange && edits.setKind(this.page, group, blockClass);
		return isNew ? this.#chooseWhere({ group: group.id, line: null }) : null;
	}

	/** Whether a region can become one with the region before it. */
	canJoinRegion(group: LineGroup): boolean {
		const { groups } = this.page;
		const above = groups[groups.findIndex(({ id }) => id === group.id) - 1];
		return this.canArrange && !!above && canBeJoined(above, group);
	}

	/** Make it one with the region before it, and choose that; null where it cannot be. */
	joinRegion(group: LineGroup): PageTarget | null {
		const where = this.canJoinRegion(group) ? edits.joinRegion(this.page, group) : null;
		return where && this.#chooseWhere(where);
	}

	/** While the regions are put in order: those that were pressed by now, one after the other. Null: they are not. */
	#pressed = $state.raw<readonly string[] | null>(null);
	/** How they stood before, and the order of those that are not pressed yet. */
	#before: readonly string[] = [];
	#order: readonly string[] = [];
	/** The page as that has left it: any other change ends it. */
	#ordered = $state.raw<object | null>(null);
	#isOrdered = false;

	get pressed(): readonly string[] | null {
		return this.canArrange && edits.stateOf(this.page) === this.#ordered ? this.#pressed : null;
	}

	/** Have the regions put in order: they are pressed as they are to be read. */
	startOrder(): void {
		this.clear();
		this.#before = this.page.groups.map(({ id }) => id);
		this.#order = this.#before;
		this.#ordered = edits.stateOf(this.page);
		this.#isOrdered = false;
		this.#pressed = [];
	}

	/** This one is the next; or none of those with a place, where it was one. */
	pressNext(group: string): void {
		const { pressed } = this;
		if (!pressed) return;
		const isOne = pressed.includes(group);
		this.#setOrder(isOne ? pressed.filter((id) => id !== group) : [...pressed, group]);
	}

	/** Column by column, each from its top. Those whose place nobody knows come last. */
	orderByPlace(): void {
		const { groups } = this.page;
		const placed = groups.flatMap(({ id, rect }) => (rect ? { id, rect } : []));
		this.#order = readingOrder(placed.map(({ rect }) => rect)).map((i) => placed[i]!.id);
		this.#setOrder([]);
	}

	#setOrder(pressed: readonly string[]): void {
		const others = this.#order.filter((id) => !pressed.includes(id));
		const last = this.#isOrdered ? edits.last(this.page) : undefined;
		edits.order(this.page, [...pressed, ...others], last);
		this.#ordered = edits.stateOf(this.page);
		this.#isOrdered = true;
		this.#pressed = pressed;
	}

	/** `isKept`: they stay so. Else they are as before. */
	endOrder(isKept: boolean): void {
		const isAsBefore = this.page.groups.every(({ id }, i) => id === this.#before[i]);
		if ((!isKept || isAsBefore) && this.#isOrdered && this.pressed) edits.undo(this.page);
		this.#pressed = null;
	}

	/** Have the chosen region one place earlier in the text, or later; a line so within its region, if it has others. */
	moveChosen(by: 1 | -1): PageTarget | null {
		const { page } = this;
		const { chosenGroup, chosenLine, chosenCell } = this.focus;
		const group = this.groupOf(chosenLine) ?? page.groups.find(({ id }) => id === chosenGroup);
		if (!group || !this.canArrange) return null;
		const line = group.lineIds.length > 1 ? this.#lines.get(chosenLine ?? -1) : undefined;
		if (line ? !edits.moveLine(page, line, by) : !edits.move(page, group, by)) return null;
		const where = { group: group.id, line: chosenLine, cell: chosenCell?.cell };
		const target = this.#chooseWhere(where);
		this.#movedTo = line
			? t('line.moved', { n: this.places.get(line.id)! })
			: t('block.moved', {
					name: blockName(group),
					n: page.groups.findIndex(({ id }) => id === group.id) + 1,
					total: page.groups.length,
				});
		return target;
	}

	/**
	 * What is chosen in a line, for a screen reader: a cell with its column, or a word; and how sure the model was. A
	 * cell that is being corrected is a field, which says it itself.
	 */
	readonly said: string = $derived.by(() => {
		if (this.editing !== null) return '';
		if (this.#movedTo) return this.#movedTo;
		if (this.area) {
			const { rows, columns } = sizeOf(this.area);
			return t('cells.chosen', {
				n: rows * columns,
				rows: amountOf('table.rows', rows),
				columns: amountOf('table.columns', columns),
			});
		}
		const { chosenCell, chosenWord } = this.focus;
		const line = this.#lines.get((chosenWord ?? chosenCell)?.line ?? -1);
		if (!line) return '';
		const { words = [] } = line;
		const cells = chosenCell ? cellOfWords(line.text) : [];
		const own = words.filter((_, i) =>
			chosenWord ? i === chosenWord.word : cells[i] === chosenCell!.cell,
		);
		const sure = own.flatMap(({ certainty }) => certainty ?? []);
		const text = chosenWord ? own[0]?.text : line.text.split('\t')[chosenCell!.cell]?.trim();
		return [
			chosenCell && t('cell.is', { n: chosenCell.cell + 1, total: this.#table?.cells ?? 1 }),
			text || t('cell.empty'),
			sure.length > 0 && t('word.sure', { n: Math.round(100 * sureOfLine(sure)) }),
		]
			.filter(Boolean)
			.join('. ');
	});

	isFolded({ id, collapsed }: LineGroup): boolean {
		return this.#part ? this.#folded.by === this.#part && this.#folded.ids.has(id) : collapsed;
	}

	fold(id: string, folded: boolean): void {
		const group = this.page.groups.find((group) => group.id === id);
		if (!group || this.isFolded(group) === folded) return;
		if (!this.#part) {
			group.collapsed = folded;
			library.keep(this.page);
			return;
		}
		const ids = new Set(this.#folded.by === this.#part ? this.#folded.ids : []);
		if (folded) ids.add(id);
		else ids.delete(id);
		this.#folded = { by: this.#part, ids };
	}

	/** Show all of the text again. */
	showAll(): void {
		this.query = '';
		look.only = ALL_TEXT;
	}

	/** Take the person's last change back, or make it again, and choose what it changed; of a table's row the cell. */
	goBack(by: 'undo' | 'redo'): PageTarget | null {
		this.edit(null);
		const before = new Map(this.page.lines.map((line) => [line.id, saidInCells(line)]));
		const where = edits[by](this.page);
		const now = this.#lines.get(where?.line ?? -1);
		if (!where || where.cell !== undefined || !now || !this.tables.has(where.group))
			return where && this.#chooseWhere(where);
		const had = before.get(now.id) ?? [];
		const cell = saidInCells(now).findIndex((said, i) => said !== had[i]);
		// None of them, where the whole row was found right: the person stays in the column that they were in.
		return cell < 0
			? this.#show(this.goTo({ group: where.group, line: now.id }))
			: this.#chooseWhere({ ...where, cell });
	}

	/** Have it shown, though it was chosen before. */
	#show(chosen: PageTarget): PageTarget {
		this.changes++;
		return chosen;
	}

	/** Choose what was changed. */
	#chooseWhere({ group, line, cell }: Changed): PageTarget {
		return this.#show(
			this.choose({
				group,
				line,
				cell: line === null || cell === undefined ? null : { line, cell },
			}),
		);
	}

	/** The table that a cell is chosen in, and what a change of it begins with: the cells of its rows. */
	readonly #built: string | undefined = $derived.by(
		() => this.groupOf(this.focus.chosenCell?.line ?? null)?.id,
	);
	readonly #rows: readonly Row[] = $derived(
		this.tables.has(this.#built ?? '') ? this.rowsOf(this.#built!).map(rowIn) : [],
	);
	/** How many cells a row of it has, as a rule. */
	readonly #usual: number = $derived(fitOf(this.rowsOf(this.#built ?? '')).usual);
	/** Where the chosen cell is in it. */
	readonly spot: Spot | null = $derived.by(() => {
		const { chosenCell } = this.focus;
		const row = this.#rows.findIndex(({ line }) => line === chosenCell?.line);
		return row < 0 ? null : { row, cell: chosenCell!.cell };
	});

	/** The corners of the cells that are chosen together, for as long as the person is `at` one of them. */
	#several = $state.raw<{ at: CellRef; from: CellRef; to: CellRef } | null>(null);
	readonly #corners: { from: Spot; to: Spot } | null = $derived.by(() => {
		const { at, from, to } = this.#several ?? {};
		const here = this.focus.chosenCell;
		if (!at || !from || !to || at.line !== here?.line || at.cell !== here.cell) return null;
		const last = (this.tables.get(this.#built ?? '')?.cells ?? 1) - 1;
		const [a, b] = [from, to].map(({ line, cell }) => ({
			row: this.#rows.findIndex((row) => row.line === line),
			cell: Math.min(cell, last),
		}));
		return a!.row < 0 || b!.row < 0 ? null : { from: a!, to: b! };
	});
	/** The chosen cells of the table where they are several; null for one alone. The chosen cell is one of them. */
	readonly area: Area | null = $derived(
		this.#corners && areaOf(this.#corners.from, this.#corners.to),
	);
	/** The corner that moves while more of them are chosen. */
	readonly corner: Spot | null = $derived(this.#corners?.to ?? this.spot);

	/** Choose all cells between these two, one of which the person is at. */
	pick(from: Spot, to: Spot): void {
		const { chosenCell: at } = this.focus;
		const refOf = ({ row, cell }: Spot) => ({ line: this.#rows[row]!.line!, cell });
		const isOne = from.row === to.row && from.cell === to.cell;
		this.#several = at && !isOne ? { at, from: refOf(from), to: refOf(to) } : null;
	}

	/** Choose all up to that one: from where the others began, or else from the chosen cell. */
	pickTo(to: Spot): void {
		const [from, { spot }] = [this.#corners?.from, this];
		if (spot) this.pick(from && holds(areaOf(from, to), spot) ? from : spot, to);
	}

	/** Have the chosen cell chosen alone. */
	unpick(): void {
		this.#several = null;
	}

	/** How many columns of the table have no text at all, and can be removed. */
	readonly emptyColumns: number = $derived.by(() => emptyColumns(this.#rows).length);

	#withChange = (rows: readonly Row[], change: TableChange) =>
		this.spot && withChange(rows, this.spot, change, this.#usual);

	/** Whether the table can be changed so at the chosen cell. */
	canChangeTable(change: TableChange): boolean {
		return canChangeLines(this.page) && this.#withChange(this.#rows, change) !== null;
	}

	/** Change how the table is built, from the chosen cell on, and choose the cell that the person is in then. */
	changeTable(change: TableChange): PageTarget | null {
		const { chosenCell } = this.focus;
		if (!chosenCell || !this.canChangeTable(change)) return null;
		const where = edits.changeTable(this.page, this.#built!, chosenCell, (rows) =>
			this.#withChange(rows, change),
		);
		this.unpick();
		return where && this.#chooseWhere(where);
	}

	/**
	 * Take the row of the chosen cell as right, and go on to the table's next one in doubt: one that the model was unsure
	 * of, or with another number of cells than the others. From the last it is round to the first.
	 */
	checkRow(): PageTarget | null {
		const [here, group] = [this.focus.chosenCell?.line, this.#built];
		if (here === undefined || group === undefined || !this.tables.has(group)) return null;
		this.keep(here, this.textOf(here));
		const rows = this.rowsOf(group).map(({ id }) => id);
		const at = rows.indexOf(here);
		const odd = this.fits.get(group)?.odd;
		const next = [...rows.slice(at + 1), ...rows.slice(0, at)].find(
			(line) => odd?.has(line) || this.#isUnsure({ line }),
		);
		return this.goTo({ group, line: next ?? here });
	}

	/**
	 * Where the page is to be compared and has no other text, nothing is shown of the one that it has. Once a line is asked
	 * for its own is shown instead. Says whether it was so.
	 */
	#showOwn(): boolean {
		const isHidden = this.isCompared && comparing.otherOf(this.page) === null;
		if (isHidden) comparing.end();
		return isHidden;
	}

	/** Correct a line, or none. Running text has no field for it, and a list only where the line's block is open. */
	edit(line: number | null): void {
		if (line === null || !edits.isBegun(this.page, line)) this.#letGo();
		this.caret = null;
		const group = this.groupOf(line);
		if (group) {
			this.#showOwn();
			if (!this.isCompared) look.textAs = 'lines';
			this.fold(group.id, false);
			// The click has come to what it was for.
			this.letGo();
		}
		this.editing = line;
		// The pointer rests over something else now, and not every browser says so before it moves.
		this.focus.point(null);
	}

	/**
	 * The mouse is pressed outside the editor, whose row is so high. The editor closes with that, and without it the rows
	 * below would move up from under the pointer: the click would come to another line, or to none.
	 */
	press(height = 0): void {
		clearTimeout(this.#release);
		if (this.editing !== null) this.held = { line: this.editing, height };
	}

	/** The mouse is let go. A second press may follow, for a double click. */
	lift(): void {
		clearTimeout(this.#release);
		if (this.held) this.#release = setTimeout(() => this.letGo(), DOUBLE_CLICK);
	}

	/** The row is as high as its text again. */
	letGo(): void {
		clearTimeout(this.#release);
		this.held = null;
	}

	/** Whether the model was unsure of the line, and nobody has seen to it since. */
	#isUnsure = ({ line }: { line: number }): boolean => stateOf(this.#lines.get(line)!) === 'unsure';

	/** One of the lines that are shown is in doubt still. */
	get isInDoubt(): boolean {
		return this.order.some(this.#isUnsure);
	}

	/**
	 * Go on to the next line that the model was unsure of; from the last one round to the first. Is the chosen line one of
	 * them, the person has seen by then that it is right as it is.
	 */
	checkOn(): PageTarget | null {
		// Nobody has seen that a line is right whose text was not shown.
		if (this.#showOwn()) this.clear();
		const at = this.order.findIndex(({ line }) => line === this.focus.chosenLine);
		const here = this.order[at];
		const next = [...this.order.slice(at + 1), ...this.order.slice(0, Math.max(at, 0))].find(
			this.#isUnsure,
		);
		if (here && this.#isUnsure(here)) this.keep(here.line, this.#lines.get(here.line)!.text);
		else if (!next) return null;
		return this.choose(next ?? here);
	}

	/** Correct that line, with the cursor before so many letters of it. */
	#goOnIn({ group, line }: Changed, caret: number): PageTarget {
		this.edit(line);
		this.caret = caret;
		return this.choose({ group, line });
	}

	/** Whether the block of that line can have other lines: a table has rows, which are changed in another way. */
	canBreak(id: number): boolean {
		const group = this.groupOf(id);
		return !!group && this.canWriteIn(group.id);
	}

	canWriteIn = (block: string): boolean => !this.tables.has(block) && canChangeLines(this.page);

	/** Whether it has another line above it in its block. */
	canJoin = (id: number): boolean => this.canBreak(id) && this.groupOf(id)!.lineIds[0] !== id;

	/**
	 * Begin a line in a block, after that one or as the first, for what stands on the page and is missing here. It is gone
	 * again where nothing is written in it.
	 */
	begin(after: Changed): PageTarget | null {
		const where = this.canWriteIn(after.group) ? edits.begin(this.page, after) : null;
		return where && this.#goOnIn(where, 0);
	}

	/** Put a region on the page, and begin its first line. */
	writeIn(rect: Rect): PageTarget | null {
		return this.begin(edits.addRegion(this.page, rect));
	}

	/**
	 * Have what a person has written for a line in several, and go on in the last with the cursor before so many letters.
	 * Of one text beside an empty one they are at the end of the line, or at its beginning: a new one is begun there.
	 */
	breakLine(id: number, texts: readonly string[], caret = 0): PageTarget | null {
		const [line, group] = [this.#lines.get(id), this.groupOf(id)];
		const parts = texts.map((text) => lineText(text).trim());
		const written = parts.filter(Boolean);
		if (!line || !group || !this.canBreak(id) || written.length === 0) return null;
		if (written.length === 1) {
			this.keep(id, written[0]!, true);
			const before = group.lineIds[group.lineIds.indexOf(id) - 1] ?? null;
			return this.begin({ group: group.id, line: parts[0] ? id : before });
		}
		// One that was begun is a line of the page's first.
		if (edits.isBegun(this.page, id)) this.keep(id, written.join(' '), true);
		const where = edits.divide(this.page, line, written);
		this.#edited = { line: id, by: this.#asking };
		return where && this.#goOnIn(where, caret);
	}

	/** Join a line, with what is written in it by now, with the one above it, and go on where the two meet. */
	joinAbove(id: number, written: string): PageTarget | null {
		const [line, group] = [this.#lines.get(id), this.groupOf(id)];
		if (!line || !group || !this.canJoin(id)) return null;
		const above = group.lineIds[group.lineIds.indexOf(id) - 1]!;
		const [upper, lower] = [this.textOf(above), lineText(written).trim()];
		const isBegun = edits.isBegun(this.page, id);
		if (isBegun) this.keep(id, lower, true);
		// One that nothing was written in is gone already.
		const isGone = isBegun && lower === '';
		const where = isGone ? { group: group.id, line: above } : edits.join(this.page, line, lower);
		return where && this.#goOnIn(where, upper.length + (upper && lower ? 1 : 0));
	}

	/** The person leaves the line that they have begun, and is at the one beside it again if nothing is written in it. */
	#letGo(): void {
		const { chosenLine } = this.focus;
		const group = this.groupOf(chosenLine);
		if (chosenLine !== null && group && edits.isBegun(this.page, chosenLine)) {
			const at = group.lineIds.indexOf(chosenLine);
			const beside = group.lineIds[at - 1] ?? group.lineIds[at + 1] ?? null;
			this.focus.choose({ group: group.id, line: beside, cell: null, word: null });
		}
		edits.letGo();
	}

	/** Take what was written for a line, and correct the one that many places on; 0: none. */
	save(id: number, text: string, go: -1 | 0 | 1): PageTarget | null {
		const next = go === 0 ? undefined : this.order[this.order.findIndex((o) => o.line === id) + go];
		this.keep(id, text);
		this.edit(next?.line ?? null);
		if (!next) return null;
		// Into the row's first cell from the one before it, and into its last from the one after.
		const table = this.tables.get(next.group);
		const cell = go > 0 ? 0 : (table?.cells ?? 1) - 1;
		return this.choose({ ...next, cell: table ? { line: next.line, cell } : null });
	}

	/**
	 * Take what was written in a cell of a table, and say whether that is new. The same text says that the cell is right,
	 * unless the person `left` it. Of the row's other cells it says nothing.
	 */
	writeCell({ line: id, cell }: CellRef, written: string, left = false): boolean {
		const { line, cells } = this.#writable(id) ?? {};
		if (!line || !cells || cell >= cells) return false;
		const texts = cellTexts(line.text, cells);
		if (cellText(written) === cellText(texts[cell]))
			return !left && edits.checkCell(this.page, line, cell);
		return this.keep(id, rowText(texts.with(cell, written), line.text.split('\t').length));
	}

	/**
	 * Take what was copied from many cells into the chosen one and those after and below it, row by row and as one change;
	 * where several are chosen, from the first of these on. Says by how many rows and columns the table had to grow for it;
	 * null where nothing of it was new.
	 */
	writeCells(texts: readonly (readonly string[])[]): { rows: number; columns: number } | null {
		const { area, spot } = this;
		const from = area ? { row: area.top, cell: area.left } : spot;
		const size = () => [this.#rows.length, this.tables.get(this.#built ?? '')?.cells ?? 0] as const;
		const [rows, columns] = size();
		if (!from || !this.#writeFrom(from, texts, from)) return null;
		const [rowsNow, columnsNow] = size();
		const wide = Math.max(1, ...texts.map(({ length }) => length));
		this.pick(from, {
			row: Math.min(from.row + texts.length, rowsNow) - 1,
			cell: Math.min(from.cell + wide, columnsNow) - 1,
		});
		return { rows: rowsNow - rows, columns: columnsNow - columns };
	}

	/** Take the text out of all chosen cells, as one change. Says how many of them had one. */
	emptyCells(): number {
		const { area, spot } = this;
		if (!area || !spot) return 0;
		const { top, bottom, left, right } = area;
		const { rows, columns } = sizeOf(area);
		const count = this.#rows
			.slice(top, bottom + 1)
			.flatMap(({ cells }) => cells.slice(left, right + 1))
			.filter(hasText).length;
		const none = Array<string[]>(rows).fill(Array<string>(columns).fill(''));
		return count > 0 && this.#writeFrom({ row: top, cell: left }, none, spot) ? count : 0;
	}

	/** Write these into the table from that cell on, with the person at `at` then. Says whether any of it was new. */
	#writeFrom(from: Spot, texts: readonly (readonly string[])[], at: Spot): boolean {
		const { chosenCell } = this.focus;
		const group = this.#built;
		if (!chosenCell || !group || !canChangeLines(this.page)) return false;
		const usual = this.#usual;
		const where = edits.changeTable(this.page, group, chosenCell, (rows) => {
			const written = withWritten(rows, from, texts, usual);
			return written && { ...written, at };
		});
		if (where) this.#chooseWhere(where);
		return where !== null;
	}

	/** Take the text out of the chosen cell. */
	emptyCell(): void {
		const { chosenCell: cell } = this.focus;
		if (!cell || !this.writeCell(cell, '')) return;
		this.focus.choose({ group: this.groupOf(cell.line)!.id, line: cell.line, cell });
	}

	/**
	 * The line that something was written for, and of a table's row how many cells it has. A reading that begins takes the
	 * lines off the page while somebody may be writing in one: it is one of the former text's then.
	 */
	#writable(id: number): { line: Line; cells?: number } | null {
		const here = this.#lines.get(id);
		if (here) return { line: here, cells: this.tables.get(this.groupOf(id)?.id ?? '')?.cells };
		const former = library.formerOf(this.page);
		const lines = new Map(former?.lines.map((line) => [line.id, line]));
		const line = lines.get(id);
		if (!line) return null;
		const rows = former?.groups.find(({ lineIds }) => lineIds.includes(id))?.lineIds ?? [];
		return { line, cells: tableOf(rows.map((row) => lines.get(row)?.text ?? ''))?.cells };
	}

	/**
	 * Take what was written for a line, and say whether it is new. `left`: the person left it, which says nothing of a
	 * text that is the same.
	 */
	keep(id: number, text: string, left = false): boolean {
		const line = this.#writable(id)?.line;
		if (!line || (left && text === line.text && !edits.isBegun(this.page, id))) return false;
		if (edits.isBegun(this.page, id) && text.trim() === '') {
			this.#letGo();
			return false;
		}
		this.#write(line, text);
		return true;
	}

	/** `takenFrom`: the name of the page's other text that it is from. */
	#write(line: Line, text: string, takenFrom?: string): void {
		const isRow = !!this.#writable(line.id)?.cells;
		edits.write(this.page, line, isRow ? text : lineText(text), takenFrom);
		this.#edited = { line: line.id, by: this.#asking };
	}
}
