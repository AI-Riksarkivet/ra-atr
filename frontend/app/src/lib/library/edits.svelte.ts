/**
 * A person's changes to what was read on a page, and the way back from each: Undo takes the last one back, Redo makes it
 * again. A reading that takes the place of text is one of them, and so is another of the page's texts that a person has
 * on it instead. The way back is there for as long as the app is open; what the changes made of the page is kept like
 * everything on it.
 *
 * While a page is read again its former text is there still (`library.formerOf`), and is what stands on the page if the
 * reading comes to nothing. A change of something that both have is made in both.
 */
import {
	boundsOf,
	classKey,
	isSamePart,
	isTable,
	isWorkedOn,
	placeBetween,
	placedAs,
	type Part,
	withTag,
	type Range,
	type Rect,
	type Tag,
} from '@ra-atr/document';
import { hasOwnName } from '#lib/block-names.ts';
import { isBare } from '#lib/engine/page-status.ts';
import { resize } from '#lib/engine/regions.ts';
import { keep, recall, recallJson } from '#lib/kept.ts';
import { readerName, removeGroups } from '#lib/reader-document.ts';
import { note } from '#lib/log/note.ts';
import { hasPlaces } from '#lib/transcriptions/content.ts';
import type { ImageDocument, Line, LineGroup, TextVersion } from '#lib/types.ts';
import { asLine, builtWith, canBeRight, movedTo, newRow, writtenFor } from './changed-lines.ts';
import { contentOf, putBack, type Content } from './content.ts';
import { library } from './library.svelte.ts';
import { divided, joined } from './line-parts.ts';
import { OfPages } from './of-pages.svelte.ts';
import { plain } from './plain.ts';
import { placesIn, replacedIn, type Change } from './replaced.ts';
import { cellsIn, foundRight, rowIn, rowOf, type Row } from './table-rows.ts';
import { isSameAgain, textOn } from './versions.ts';

/** Where a change was made. */
export interface Changed {
	group: string;
	line: number | null;
	/** Of a table that was built otherwise: the column that the person was in, or came to. */
	cell?: number;
}

interface Step {
	/** Take the change back; where it was made, or null where that cannot be shown. */
	undo: (on: Content) => Changed | null;
	redo: (on: Content) => Changed | null;
	/** It made the scan into other pages, and goes back from each of them. */
	ofScan?: true;
	/** The same change of the text that the page had before the reading under way. */
	former?: Step;
	/** It is of the page's other texts alone: the same, whichever text the page has when its reading ends. */
	beside?: true;
	/** The same was done on other pages, and goes back on all of them at once. */
	together?: Together;
	/** It put the page's blocks in another order: the one that they had before. */
	orders?: readonly string[];
	/** How many words it replaces, or names it tags. */
	places?: number;
}

/** A change of several pages at once. They are named by their ids: a volume that is closed is not held on to. */
export interface Together {
	readonly volumeId: string;
	readonly pages: readonly string[];
	readonly what: 'words' | 'tags' | 'scans' | 'kinds';
}

/** What a change of several pages has come to, as it was made, taken back or made again. */
export interface Turned {
	how: 'made' | 'undo' | 'redo';
	of: Together;
	places: number;
	pages: number;
	/** What is as it was: of one that is made the places that say something else by now, else its other pages. */
	left: number;
}

/** What is to be tagged in a line. */
export interface Tagging {
	line: number;
	tag: Tag;
}

/** What is to be replaced in a line, as a person has seen it. */
export interface Replacement {
	page: ImageDocument;
	line: number;
	/** The line's text: nothing is done where it is another one by now. */
	text: string;
	changes: readonly Change[];
}

interface History {
	done: readonly Step[];
	undone: readonly Step[];
	/** The page is being read: what was done before that, and is not taken back until it has ended. */
	before?: readonly Step[];
}

/**
 * What was written for a line, until the browser's database has it. WebKit gives up a write to it when the window closes
 * or is loaded anew meanwhile, and only what localStorage was given is there then: the next visit takes it from there.
 */
interface Note {
	page: string;
	line: number;
	/** The text that it takes the place of. */
	was: string;
	text: string;
	takenFrom?: string | undefined;
	/** It is a line that they have begun: where. */
	begun?: Changed | undefined;
}
const NOTE = 'ra-atr-correction';

const NONE: History = { done: [], undone: [] };
/** Of what was changed in the former text alone. */
const NOTHING: Step = { undo: () => null, redo: () => null };
/** Of what kind a region is that a person drew to write in, until they say otherwise. */
const HAND_WRITTEN = 'Text';

/** Changes of a page that can be taken back. */
const KEPT = 100;

/** What a change of a line can change in it. */
const FIELDS = [
	'text',
	'confidence',
	'complete',
	'failed',
	'edited',
	'read',
	'partly',
	'takenFrom',
	'checked',
	'words',
	'placed',
	'stale',
	'tags',
] as const satisfies (keyof Line)[];

/** Whether two blocks can become one: neither is a table, and the lines of both have places of their own, or of neither. */
export const canBeJoined = (above: LineGroup, below: LineGroup): boolean =>
	!isTable(above) && !isTable(below) && !above.reader === !below.reader;

const groupOn = (on: Content, id: string): LineGroup | undefined =>
	on.groups.find((group) => group.id === id);
const lineOn = (on: Content, id: number | null): Line | undefined =>
	on.lines.find((line) => line.id === id);

const linesOf = ({ lines }: Content, { lineIds }: Pick<LineGroup, 'lineIds'>): Line[] => {
	const own = new Set(lineIds);
	return lines.filter(({ id }) => own.has(id));
};

/** Where the one at that place is so many places on, or before: no further than the last one, or the first. */
const placeOn = (from: number, by: number, { length }: readonly unknown[]): number =>
	Math.max(0, Math.min(from + by, length - 1));

/** Have a line in that place of its block. */
function putLine(on: Content, group: string, at: number, line: Line): Changed | null {
	const block = groupOn(on, group);
	if (!block) return null;
	block.lineIds.splice(at, 0, line.id);
	on.lines.push(plain(line));
	on.lineCounter = Math.max(on.lineCounter, line.id + 1);
	return { group, line: line.id };
}

/** Have it no longer. Its block stays, though it was the last one in it. */
function dropLine(on: Content, group: string, id: number): null {
	const block = groupOn(on, group);
	if (block) block.lineIds = block.lineIds.filter((each) => each !== id);
	on.lines = on.lines.filter((line) => line.id !== id);
	return null;
}

/** Have these lines in a block, in place of those that it had. `where`: where the person is then. */
const putLines =
	(group: string, now: readonly Line[], was: readonly Line[], where: Changed) =>
	(on: Content): Changed | null => {
		const block = groupOn(on, group);
		if (!block) return null;
		const [old, next] = [was, now].map((of) => new Map(of.map((line) => [line.id, line])));
		on.lines = [
			...on.lines.flatMap((line) => {
				const to = next!.get(line.id);
				// Also a line that is in no row of the table. The rows that stay as they are need not be drawn anew.
				return to === old!.get(line.id) ? line : to ? plain(to) : [];
			}),
			...now.filter(({ id }) => !old!.has(id)).map(plain),
		];
		block.lineIds = now.map(({ id }) => id);
		on.lineCounter = Math.max(on.lineCounter, ...block.lineIds.map((id) => id + 1));
		return where;
	};

/** Replaces words in lines of the page, but for those lines that say something else by now; null where none is left. */
function replacing(
	page: ImageDocument,
	all: readonly Replacement[],
	isListed = false,
): (Step & { places: number }) | null {
	const [before, after] = [new Map<number, Partial<Line>>(), new Map<number, Partial<Line>>()];
	const lines = new Map(page.lines.map((line) => [line.id, line]));
	let places = 0;
	for (const { line: id, text, changes } of all) {
		const line = plain(lines.get(id));
		const now = line?.text === text && replacedIn(line, changes, isListed);
		if (!now) continue;
		const was = Object.fromEntries(FIELDS.map((field) => [field, line[field]]));
		before.set(id, was);
		after.set(id, { ...was, ...now });
		places += placesIn(changes);
	}
	const [first] = after.keys();
	if (first === undefined) return null;
	const put =
		(states: typeof before) =>
		(on: Content): Changed | null => {
			// All at once: whatever shows a line is told of each single change, and a volume has thousands of them.
			on.lines = on.lines.map((line) => {
				const state = states.get(line.id);
				return state ? { ...plain(line), ...plain(state) } : line;
			});
			const group = on.groups.find(({ lineIds }) => lineIds.includes(first));
			return group ? { group: group.id, line: first } : null;
		};
	return { undo: put(before), redo: put(after), places };
}

/** Tags all of these on the page; null where none of their lines is there. */
function tagging(on: Content, all: readonly Tagging[]): (Step & { places: number }) | null {
	const byLine = Map.groupBy(all, ({ line }) => line);
	const lines = on.lines.filter(({ id }) => byLine.has(id)).map(plain);
	if (lines.length === 0) return null;
	const before = new Map(lines.map(({ id, tags }) => [id, tags]));
	const after = new Map(before);
	let places = 0;
	for (const { id, text } of lines)
		for (const { tag } of byLine.get(id)!) {
			after.set(id, withTag({ text, tags: after.get(id) }, [tag.from, tag.to], tag.kind));
			places++;
		}
	const put =
		(tags: typeof before) =>
		(on: Content): null => {
			for (const line of on.lines) if (tags.has(line.id)) line.tags = plain(tags.get(line.id));
			return null;
		};
	return { undo: put(before), redo: put(after), places };
}

/** Say of what kind a block is. Where it is no table any more its rows are lines. Null where that is nothing new. */
function becoming(on: Content, id: string, blockClass: string): Step | null {
	const group = groupOn(on, id);
	if (!group || classKey(group.blockClass) === classKey(blockClass)) return null;
	const name = hasOwnName(group) ? group.name : readerName(blockClass, id);
	const { name: oldName, blockClass: oldClass, kindByHand } = group;
	const before = group.lineIds.flatMap((line) => plain(lineOn(on, line)) ?? []);
	const after = isTable({ blockClass }) ? before : before.flatMap((row) => asLine(row) ?? []);
	const put =
		(is: Partial<LineGroup>, now: readonly Line[], was: readonly Line[]) =>
		(on: Content): Changed | null => {
			const group = groupOn(on, id);
			if (group) Object.assign(group, is);
			return putLines(id, now, was, { group: id, line: null })(on);
		};
	return {
		undo: put({ name: oldName, blockClass: oldClass, kindByHand }, before, after),
		redo: put({ name, blockClass, kindByHand: true }, after, before),
	};
}

/** Of what kind a block is to be. */
export interface Kinded {
	group: string;
	blockClass: string;
}

function kinding(page: ImageDocument, all: readonly Kinded[]): (Step & { places: number }) | null {
	const steps = all.flatMap(({ group, blockClass }) => becoming(page, group, blockClass) ?? []);
	if (steps.length === 0) return null;
	const inTurn =
		(how: 'undo' | 'redo') =>
		(on: Content): null => {
			for (const step of steps) step[how](on);
			return null;
		};
	return { undo: inTurn('undo'), redo: inTurn('redo'), places: steps.length };
}

/** The changes since the scan was last made into other pages. */
const sinceArranged = (steps: readonly Step[]): readonly Step[] =>
	steps.slice(steps.findLastIndex(({ ofScan }) => ofScan) + 1);

/** A text that is not on the page, and may be put there. */
interface Away {
	text: Content;
	/** Whether it is one of the page's other texts while it is away, and which one. */
	isKept: boolean;
	version?: TextVersion;
}

/**
 * Has that text on the page and what is there away, and the other way round each time it is taken back or made again.
 * `isKept`: what is on the page now is one of its other texts once it is away.
 */
function exchange(page: ImageDocument, away: Away, isKept: boolean): Step {
	const swap = (on: Content): null => {
		const text = contentOf(on);
		putBack(on, away.text);
		const version =
			isKept || away.version
				? library.putVersion(page, isKept ? text : null, away.version)
				: undefined;
		[away, isKept] = [{ text, isKept, ...(version && { version }) }, away.isKept];
		return null;
	};
	return { undo: swap, redo: swap };
}

/** Has that text among the page's other ones, or has it no longer. `version`: which one it is, where it is there. */
function besides(page: ImageDocument, text: Content, version?: TextVersion) {
	return {
		add: (): null => {
			version = library.putVersion(page, text);
			return null;
		},
		drop: (): null => {
			library.putVersion(page, null, version);
			return null;
		},
	};
}

class Edits {
	#histories = new OfPages<History>();
	/** The line that a person has begun and written nothing in yet: it is on the page, and is no change of it. */
	#begun: { page: ImageDocument; line: number; where: Changed } | null = null;
	/** The changes of several pages at once; the one that was made, taken back or made again last is the last. */
	#together = $state.raw<readonly Together[]>([]);

	/** Where a change was taken back or made again last: one looks there for what it did. */
	turned = $state.raw<{ page: string; line: number | null } | null>(null);

	/** Called when several pages were changed at once, and when that was taken back or made again. */
	ontogether: ((turned: Turned) => void) | null = null;

	constructor() {
		// Its changes were of the text that was here.
		library.ontaken = (page) => this.#histories.delete(page);
	}

	canUndo = (page: ImageDocument): boolean => this.#lastStep(page) !== null;
	canRedo = (page: ImageDocument): boolean => this.#of(page).undone.length > 0;
	/** Stands for the change that `undo` would take back now: another one once that has another before it. */
	last = (page: ImageDocument): unknown => this.#lastStep(page)?.step;

	/** Take the last change of the page back, and say where it was made. */
	undo(page: ImageDocument): Changed | null {
		const last = this.#lastStep(page);
		if (!last) return null;
		const { step, of } = last;
		if (step.together) return this.turn('undo', step.together, page);
		const { done, undone, ...rest } = this.#of(of);
		this.#histories.set(of, { ...rest, done: done.slice(0, -1), undone: [...undone, step] });
		const where = this.#go('undo', step, of);
		if (where) this.turned = { page: of.id, line: where.line };
		void this.#keep(of);
		return where;
	}

	redo(page: ImageDocument): Changed | null {
		const { done, undone, ...rest } = this.#of(page);
		const step = undone.at(-1);
		if (!step) return null;
		if (step.together) return this.turn('redo', step.together, page);
		this.#histories.set(page, { ...rest, done: [...done, step], undone: undone.slice(0, -1) });
		const where = this.#go('redo', step, page);
		if (where) this.turned = { page: page.id, line: where.line };
		void this.#keep(page);
		return where;
	}

	/**
	 * Replace these words, on however many pages: one step to take back, from any of them. What says something else by now
	 * than the person has seen is left alone, and so is a page that is being read.
	 */
	replace(volumeId: string, all: readonly Replacement[]): void {
		const began = performance.now();
		const asked = all.reduce((sum, { changes }) => sum + placesIn(changes), 0);
		const { places, pages } = this.#onAll(
			{ volumeId, what: 'words' },
			Map.groupBy(all, ({ page }) => page),
			(page, own) => replacing(page, own),
			asked,
		);
		// Neither the word nor what stands there now.
		note('info', 'volume.replace', 'A word was replaced in a volume', {
			facts: {
				outcome: places === asked ? 'replaced' : places > 0 ? 'incomplete' : 'nothing',
				places,
				pages,
			},
			took: performance.now() - began,
		});
	}

	/** Replace what the person has in their list on a page that has just been read: one step to take back. */
	replaceListed(page: ImageDocument, all: readonly Replacement[]): void {
		if (all.length === 0) return;
		void this.#make(page, () => replacing(page, all, true));
		const places = all.reduce((sum, { changes }) => sum + changes.length, 0);
		note('info', 'page.own-words', "Words of the person's list were replaced in a new text", {
			facts: { places },
		});
	}

	/** Have those lines say again what was read there, however long ago that was. */
	takeListedBack(page: ImageDocument): void {
		void this.#make(page, (on) => {
			const lines = on.lines.filter(({ partly }) => partly === 'listed').map(plain);
			if (lines.length === 0) return null;
			const put = (all: readonly Line[]) => (on: Content) => {
				const by = new Map(all.map((line) => [line.id, line]));
				on.lines = on.lines.map((line) => by.get(line.id) ?? line);
				return null;
			};
			const read = lines.map((line) => ({ ...line, ...writtenFor(line, line.read ?? line.text) }));
			return { undo: put(lines), redo: put(read) };
		});
	}

	/** Tag all of these, on however many pages: one step to take back, from any of them. A page that is being read is left. */
	tagPages(volumeId: string, all: ReadonlyMap<ImageDocument, readonly Tagging[]>): void {
		const began = performance.now();
		const asked = [...all.values()].reduce((sum, { length }) => sum + length, 0);
		const { places, pages } = this.#onAll({ volumeId, what: 'tags' }, all, tagging, asked);
		note('info', 'volume.tags', 'The suggested tags of a volume were accepted', {
			facts: { places, pages },
			took: performance.now() - began,
		});
	}

	/**
	 * Make each of these scans, by its first page, into the pages that its parts are: one step to take back, from any of
	 * them. `asked`: for how many that was wanted, with those whose size is not known. One that is being read is left.
	 */
	arrangeAll(
		volumeId: string,
		all: ReadonlyMap<ImageDocument, readonly Part[]>,
		asked: number,
	): void {
		this.#onAll(
			{ volumeId, what: 'scans' },
			new Map(Array.from(all, ([page, parts]) => [page, [parts]])),
			(page, [parts]) => ({ ...this.#arranging(page, parts), places: 1 }),
			asked,
		);
	}

	/** Makes a change on each of these pages, as one step. Says how many pages and places have it; `asked` for so many. */
	#onAll<What>(
		of: Omit<Together, 'pages'>,
		byPage: ReadonlyMap<ImageDocument, readonly What[]>,
		stepOf: (page: ImageDocument, own: readonly What[]) => (Step & { places: number }) | null,
		asked: number,
	): { places: number; pages: number } {
		const steps = new Map<ImageDocument, Step & { places: number }>();
		for (const [page, own] of byPage) {
			const step = library.page(page.id) === page && !library.isRead(page) && stepOf(page, own);
			if (step) steps.set(page, step);
		}
		const places = [...steps.values()].reduce((sum, step) => sum + step.places, 0);
		const together: Together = { ...of, pages: Array.from(steps.keys(), ({ id }) => id) };
		for (const [page, step] of steps) {
			step.redo(page);
			this.#remember(page, { ...step, together });
			library.changed(page);
		}
		if (steps.size > 0) {
			this.#together = [...this.#together, together].slice(-KEPT);
			// There may be a thousand of them: the window goes on meanwhile.
			void library.keepInTurn();
		}
		const made = { places, pages: steps.size };
		this.ontogether?.({ how: 'made', of: together, ...made, left: asked - places });
		return made;
	}

	/** Whether that is the last change on any of its pages, to be taken back or to be made again. */
	canTurn(how: 'undo' | 'redo', together: Together): boolean {
		return together.pages.some((id) => {
			const page = library.page(id);
			return page && this.#next(how, page)?.together === together;
		});
	}

	/** The change of several pages of the volume that comes next, to be taken back or to be made again. */
	togetherIn(volumeId: string, how: 'undo' | 'redo'): Together | undefined {
		return this.#together.findLast((of) => of.volumeId === volumeId && this.canTurn(how, of));
	}

	/** On how many other pages something is taken back with the last change of this one, or made again. */
	reach(page: ImageDocument, how: 'undo' | 'redo'): number {
		const together = this.#next(how, page)?.together;
		return (together?.pages ?? []).filter((id) => {
			const other = library.page(id);
			return other && other !== page && this.#next(how, other)?.together === together;
		}).length;
	}

	/**
	 * Take a change of several pages back, or make it again, wherever it is the last one. Where something was changed since,
	 * that comes first, on that page alone. Says where it was on the page that the person is on.
	 */
	turn(how: 'undo' | 'redo', together: Together, at?: ImageDocument): Changed | null {
		let where: Changed | null = null;
		const turned: Turned = { how, of: together, places: 0, pages: 0, left: 0 };
		for (const id of together.pages) {
			const page = library.page(id);
			if (!page) continue;
			const { done, undone, ...rest } = this.#of(page);
			const step = this.#next(how, page);
			if (step?.together !== together) {
				// It may be so there already.
				const there = how === 'undo' ? undone : done;
				if (!there.some((step) => step.together === together)) turned.left++;
				continue;
			}
			const next =
				how === 'undo'
					? { done: done.slice(0, -1), undone: [...undone, step] }
					: { done: [...done, step], undone: undone.slice(0, -1) };
			this.#histories.set(page, { ...rest, ...next });
			const its = this.#go(how, step, page);
			if (page === at) where = its;
			if (page === at && its) this.turned = { page: id, line: its.line };
			library.changed(page);
			turned.pages++;
			turned.places += step.places ?? 0;
		}
		if (turned.pages === 0) return null;
		this.#together = [...this.#together.filter((other) => other !== together), together];
		void library.keepInTurn();
		this.ontogether?.(turned);
		return where;
	}

	#next(how: 'undo' | 'redo', page: ImageDocument): Step | undefined {
		const step = this.#of(page)[how === 'undo' ? 'done' : 'undone'].at(-1);
		return step?.ofScan && !this.#isLastOfScan(how, page) ? undefined : step;
	}

	/** Whether the scan can be made into other pages: it is not read, and nothing later would be lost on its other page. */
	#isLastOfScan(how: 'undo' | 'redo', first: ImageDocument): boolean {
		if (library.isRead(first)) return false;
		const [, ...others] = library.pagesBeside(first);
		return how === 'redo' || others.every((other) => this.#of(other).done.length === 0);
	}

	/** The last change that can be taken back from this page, and the page that it is kept with. */
	#lastStep(page: ImageDocument): { step: Step; of: ImageDocument } | null {
		const own = this.#of(page).done.at(-1);
		if (own && !own.ofScan) return { step: own, of: page };
		// What made the scan into its pages is the last one once nothing more is left to take back on any of them.
		const [first] = library.pagesBeside(page);
		const step = first && this.#of(first).done.at(-1);
		return step?.ofScan && this.#isLastOfScan('undo', first) ? { step, of: first } : null;
	}

	/**
	 * Take what a person wrote for a line. The same text again says that the line is right as it was read. `takenFrom`: the
	 * name of the page's other text that they have it from.
	 */
	write(page: ImageDocument, line: Line, text: string, takenFrom?: string): void {
		const { id, text: was } = line;
		const begun = this.isBegun(page, id) ? this.#begun?.where : undefined;
		const isKept = begun
			? this.#writeBegun(page, line, text)
			: this.#change(page, id, (line) => writtenFor(line, text, takenFrom));
		if (!isKept) return;
		const note: Note = { page: page.id, line: id, was, text, takenFrom, begun };
		const noted = JSON.stringify(note);
		keep(NOTE, noted);
		void isKept.then((isThere) => isThere && recall(NOTE) === noted && keep(NOTE, undefined));
	}

	/**
	 * Say what these words of a line name, by their places among its words: somebody, a place, a day, or what else a person
	 * has a kind for; null: nothing any more. Says whether that is new.
	 */
	tag(page: ImageDocument, { id }: Line, words: Range, kind: string | null): boolean {
		const isKept = this.#change(page, id, (line) => {
			const tags = withTag(line, words, kind);
			return JSON.stringify(tags) === JSON.stringify(line.tags) ? null : { tags };
		});
		return isKept !== undefined;
	}

	/** Tag all of these at once, by the lines that they are in: one step to take back. */
	tagAll(page: ImageDocument, all: readonly Tagging[]): void {
		void this.#make(page, (on) => tagging(on, all));
	}

	/** Take a cell of a table's row as right that a person has left as it was read. Says whether that is new. */
	checkCell(page: ImageDocument, { id }: Line, cell: number): boolean {
		const isKept = this.#change(page, id, (line) => {
			const cells = cellsIn(line);
			const right = !line.checked && cells[cell] && foundRight(cells[cell]);
			return right ? rowOf(line, cells.with(cell, right), !line.edited) : null;
		});
		return isKept !== undefined;
	}

	/**
	 * Have a table built otherwise, in one step: `changeOf` its rows are those that it is to have, and the cell that the
	 * person is in then. `from`: the one that they were in. Says where they are; null where nothing changes.
	 */
	changeTable(
		page: ImageDocument,
		group: string,
		from: { line: number; cell: number },
		changeOf: (
			rows: readonly Row[],
		) => { rows: readonly Row[]; at: { row: number; cell: number } } | null,
	): Changed | null {
		const { lineCounter } = page;
		return this.#changeLines(page, { group, ...from }, (before) => {
			const next = changeOf(before.map(rowIn));
			if (!next) return null;
			let id = lineCounter;
			const lines: Line[] = [];
			for (const row of next.rows) {
				const [own, taken] = [row.line, row.joins].map((id) =>
					before.find((line) => line.id === id),
				);
				lines.push(
					own ? builtWith(own, row, taken) : newRow(id++, row, lines.at(-1) ?? before[0]!),
				);
			}
			return { lines, at: { line: lines[next.at.row]!.id, cell: next.at.cell } };
		});
	}

	/**
	 * Have these texts for a line, each in one of its own: the first stays in it, the others come after it. Says where the
	 * last of them is; null where the line is gone.
	 */
	divide(page: ImageDocument, { id }: Line, texts: readonly string[]): Changed | null {
		const group = page.groups.find(({ lineIds }) => lineIds.includes(id));
		if (!group) return null;
		const { lineCounter } = page;
		return this.#changeLines(page, { group: group.id, line: id }, (before) => {
			const at = before.findIndex((line) => line.id === id);
			const line = before[at];
			if (!line) return null;
			const parts = divided(line, texts, !group.reader).map((part, i) => ({
				id: i === 0 ? id : lineCounter + i - 1,
				...part,
			}));
			return { lines: before.toSpliced(at, 1, ...parts), at: { line: parts.at(-1)!.id } };
		});
	}

	/**
	 * Have a line and the one above it in its block as one. `written`: what a person has in it by now. Says where it is;
	 * null where there is none above it.
	 */
	join(page: ImageDocument, { id }: Line, written: string): Changed | null {
		const group = page.groups.find(({ lineIds }) => lineIds.includes(id));
		if (!group) return null;
		return this.#changeLines(page, { group: group.id, line: id }, (before) => {
			const at = before.findIndex((line) => line.id === id);
			const above = before[at - 1];
			if (!above) return null;
			const line = joined(above, before[at]!, written);
			return { lines: before.toSpliced(at - 1, 2, line), at: { line: line.id } };
		});
	}

	/** Have a line so many places later in its block, or earlier. Says where it is; null where it goes no further. */
	moveLine(page: ImageDocument, { id }: Line, by: number): Changed | null {
		const group = page.groups.find(({ lineIds }) => lineIds.includes(id));
		if (!group) return null;
		return this.#changeLines(page, { group: group.id, line: id }, (before) => {
			const from = before.findIndex((line) => line.id === id);
			const to = placeOn(from, by, before);
			if (from < 0 || to === from) return null;
			return { lines: before.toSpliced(from, 1).toSpliced(to, 0, before[from]!), at: { line: id } };
		});
	}

	/**
	 * Have a block's lines otherwise, in one step: `changeOf` them says which they are then, and where the person is, who
	 * was at `from`. Says that too; null where nothing changes.
	 */
	#changeLines(
		page: ImageDocument,
		from: Changed,
		changeOf: (
			lines: readonly Line[],
		) => { lines: readonly Line[]; at: Pick<Changed, 'line' | 'cell'> } | null,
	): Changed | null {
		const { group } = from;
		let where: Changed | null = null;
		void this.#make(page, (on) => {
			const before = groupOn(on, group)?.lineIds.flatMap((id) => plain(lineOn(on, id)) ?? []);
			const next = before && changeOf(before);
			if (!next) return null;
			const to: Changed = { group, ...next.at };
			if (on === page) where = to;
			return {
				undo: putLines(group, before, next.lines, from),
				redo: putLines(group, next.lines, before, to),
			};
		});
		return where;
	}

	/** Take every line as right that nobody has seen to: a person has gone through the page. */
	check(page: ImageDocument): void {
		void this.#make(page, (on) => {
			const unseen = new Set(on.lines.filter(canBeRight).map(({ id }) => id));
			if (unseen.size === 0) return null;
			const put =
				(checked: true | undefined) =>
				(on: Content): null => {
					for (const line of on.lines) if (unseen.has(line.id)) line.checked = checked;
					return null;
				};
			return { undo: put(undefined), redo: put(true) };
		});
	}

	/** Take up what the last visit ended in the middle of. Once, when what it kept is there. */
	takeUp(): void {
		const note = recallJson(NOTE) as Note | null;
		keep(NOTE, undefined);
		const page = note && library.page(note.page);
		const line = page?.lines.find(({ id }) => id === note?.line);
		if (!note || !page) return;
		if (note.begun && !line) {
			this.begin(page, note.begun);
			const begun = lineOn(page, this.#begun?.line ?? null);
			if (begun) this.write(page, begun, note.text);
		} else if (line?.text === note.was) this.write(page, line, note.text, note.takenFrom);
	}

	rename(page: ImageDocument, { id }: LineGroup, name: string): void {
		const after = name.trim();
		void this.#make(page, (on) => {
			const before = groupOn(on, id)?.name;
			if (!after || before === undefined || after === before) return null;
			const call =
				(name: string) =>
				(on: Content): Changed | null => {
					const group = groupOn(on, id);
					if (group) group.name = name;
					return group ? { group: id, line: null } : null;
				};
			return { undo: call(before), redo: call(after) };
		});
	}

	/**
	 * Say of what kind a block is: a class of the page readers. Where it is no table any more its rows are lines. Says
	 * whether that is new.
	 */
	setKind(page: ImageDocument, { id }: LineGroup, blockClass: string): boolean {
		return this.#make(page, (on) => becoming(on, id, blockClass)) !== undefined;
	}

	/** The same of all of these, on however many pages: one step to take back. A page that is being read is left. */
	setKinds(volumeId: string, all: ReadonlyMap<ImageDocument, readonly Kinded[]>): void {
		const asked = [...all.values()].reduce((sum, { length }) => sum + length, 0);
		this.#onAll({ volumeId, what: 'kinds' }, all, kinding, asked);
	}

	/** Have a block so many places later in the text, or earlier. Says whether it went anywhere. */
	move(page: ImageDocument, { id }: LineGroup, by: number): boolean {
		const isKept = this.#make(page, (on) => {
			const from = on.groups.findIndex((group) => group.id === id);
			const to = placeOn(from, by, on.groups);
			if (from < 0 || to === from) return null;
			const put =
				(at: number) =>
				(on: Content): Changed | null => {
					const group = groupOn(on, id);
					if (!group) return null;
					on.groups = on.groups.filter((other) => other !== group).toSpliced(at, 0, group);
					return { group: id, line: null };
				};
			return { undo: put(from), redo: put(to) };
		});
		return isKept !== undefined;
	}

	/** Have a block's lines at the end of the one before it, and that one round both. Says which that is; null if none can. */
	joinRegion(page: ImageDocument, { id }: LineGroup): Changed | null {
		let where: Changed | null = null;
		void this.#make(page, (on) => {
			const at = on.groups.findIndex((group) => group.id === id);
			const [above, below] = [on.groups[at - 1], on.groups[at]];
			if (!above || !below || !canBeJoined(above, below)) return null;
			const rect = boundsOf([above, below].flatMap(({ rect }) => rect ?? [])) ?? undefined;
			const before = plain([above, below]);
			const lineIds = [...above.lineIds, ...below.lineIds];
			// The lines of a page reader's block have its frame for a place.
			const boxes = above.reader
				? linesOf(on, { lineIds }).map((line) => [line.id, plain(line.bbox)] as const)
				: [];
			where = { group: above.id, line: null };
			return {
				undo: (on) => {
					on.groups = on.groups.flatMap((group) =>
						group.id === above.id ? plain(before) : [group],
					);
					for (const [id, bbox] of boxes)
						Object.assign(lineOn(on, id) ?? {}, { bbox: plain(bbox) });
					return { group: id, line: null };
				},
				redo: (on) => {
					on.groups = on.groups.filter((group) => group.id !== id);
					Object.assign(groupOn(on, before[0]!.id) ?? {}, {
						lineIds: [...lineIds],
						rect: plain(rect),
					});
					for (const [id, bbox] of boxes)
						Object.assign(lineOn(on, id) ?? {}, { bbox: { ...bbox, ...rect } });
					return { group: before[0]!.id, line: null };
				},
			};
		});
		return where;
	}

	/** Another one after each change of the page, also one that is taken back. */
	stateOf(page: ImageDocument): object {
		return this.#of(page);
	}

	/**
	 * Have the page's blocks in this order; one that is not named comes after them. It is one change with `after`, where
	 * that put them in order and is the last one still, as `last` gives it.
	 */
	order(page: ImageDocument, ids: readonly string[], after?: unknown): void {
		const done = this.#of(page).done.at(-1);
		const last = done === after ? done : undefined;
		const before = last?.orders ?? page.groups.map(({ id }) => id);
		const put = (ids: readonly string[]) => (on: Content) => {
			const at = new Map(ids.map((id, i) => [id, i]));
			const placeOf = ({ id }: LineGroup) => at.get(id) ?? Infinity;
			// Two of them without a place stay as they are: `Infinity - Infinity` is no number.
			on.groups = on.groups.toSorted((a, b) => placeOf(a) - placeOf(b) || 0);
			return null;
		};
		void this.#make(page, () => ({ undo: put(before), redo: put(ids), orders: before }));
		if (!last?.orders) return;
		const history = this.#of(page);
		this.#histories.set(page, { ...history, done: history.done.toSpliced(-2, 1) });
	}

	/** Take a block and its lines from the page. */
	remove(page: ImageDocument, { id }: LineGroup): void {
		void this.#make(page, (on) => {
			const at = on.groups.findIndex((group) => group.id === id);
			if (at < 0) return null;
			const taken = plain(on.groups[at]);
			const lines = plain(linesOf(on, taken));
			// The record of its reading goes with the last block that it wrote.
			const read = plain(on.reads?.find(({ id }) => id === taken.readId));
			return {
				undo: (on) => {
					on.groups.splice(at, 0, plain(taken));
					on.lines.push(...plain(lines));
					if (read && !on.reads?.some(({ id }) => id === read.id))
						on.reads = [...(on.reads ?? []), plain(read)];
					return { group: id, line: null };
				},
				redo: (on) => {
					removeGroups(on, [id]);
					return null;
				},
			};
		});
	}

	/**
	 * Put a region on the page for a person to write in, after all others. Says where it is. Its lines have no places of
	 * their own, as those of a page reader's block: only the frame round them is known.
	 */
	addRegion(page: ImageDocument, rect: Rect): Changed {
		const n = page.groupCounter + 1;
		const id = `group-${n}`;
		const group: LineGroup = {
			id,
			name: readerName(HAND_WRITTEN, id),
			blockClass: HAND_WRITTEN,
			lineIds: [],
			collapsed: false,
			reader: true,
			rect: { ...rect },
		};
		const where = { group: id, line: null };
		const at = Date.now();
		void this.#make(page, ({ made }) => ({
			undo: (on) => {
				removeGroups(on, [id]);
				on.made = plain(made);
				return null;
			},
			redo: (on) => {
				on.groups.push(plain(group));
				on.made ??= { at };
				on.groupCounter = Math.max(on.groupCounter, n);
				return where;
			},
		}));
		return where;
	}

	/** Take a line from the page. Its block stays, though it was the last one in it. */
	removeLine(page: ImageDocument, { id }: Line): void {
		void this.#make(page, (on) => {
			const line = plain(lineOn(on, id));
			const inBlock = on.groups.find(({ lineIds }) => lineIds.includes(id));
			if (!line || !inBlock) return null;
			const [group, at] = [inBlock.id, inBlock.lineIds.indexOf(id)];
			return {
				undo: (on) => putLine(on, group, at, line),
				redo: (on) => dropLine(on, group, id),
			};
		});
	}

	/**
	 * Put a line on the page that it has not: in that block, after the line that is named, or as its first one. Says where
	 * it is; null where the block is gone.
	 */
	addLine(page: ImageDocument, after: Changed, added: Omit<Line, 'id'>): Changed | null {
		const line = { ...plain(added), id: page.lineCounter };
		return this.#addLine(page, after, line) ? { group: after.group, line: line.id } : null;
	}

	#addLine(page: ImageDocument, { group, line: after }: Changed, line: Line) {
		return this.#make(page, (on) => {
			const block = groupOn(on, group);
			if (!block) return null;
			const at = after === null ? 0 : block.lineIds.indexOf(after) + 1;
			return {
				undo: (on) => dropLine(on, group, line.id),
				redo: (on) => putLine(on, group, at, line),
			};
		});
	}

	/**
	 * Have an empty line for a person to write in, after the one that is named or as the first of its block. Says where it
	 * is; null where the block is gone. It is a change of the page only once something is written in it: until then `letGo`
	 * has it no longer, and there is nothing to take back.
	 */
	begin(page: ImageDocument, { group: id, line: after }: Changed): Changed | null {
		this.letGo();
		const group = groupOn(page, id);
		if (!group) return null;
		const line = page.lineCounter;
		const at = after === null ? 0 : group.lineIds.indexOf(after) + 1;
		const block = group.rect ?? { x: 0, y: 0, w: 0, h: 0 };
		putLine(page, id, at, {
			id: line,
			bbox: { ...$state.snapshot(block), confidence: 0 },
			text: '',
			confidence: 0,
			complete: true,
			edited: true,
		});
		const place = group.reader ? null : placeBetween(page, group, line);
		if (place) Object.assign(lineOn(page, line)!.bbox, place);
		this.#begun = { page, line, where: { group: id, line: after } };
		return { group: id, line };
	}

	/** Whether that is the line that a person has begun, and written nothing in yet. */
	isBegun = (page: ImageDocument, line: number): boolean =>
		this.#begun?.page === page && this.#begun.line === line;

	/** Have the line no longer that was begun, where nothing was written in it. */
	letGo(): void {
		const begun = this.#begun;
		this.#begun = null;
		if (!begun) return;
		dropLine(begun.page, begun.where.group, begun.line);
		// It may have been kept with something else that was found out about the page.
		library.keep(begun.page);
	}

	/** Something is written in the line that was begun: from now on it is one of the page's, and can be taken back. */
	#writeBegun(page: ImageDocument, line: Line, text: string): Promise<boolean> | undefined {
		const { where } = this.#begun!;
		this.#begun = null;
		const written = { ...plain(line), ...writtenFor(line, text) };
		dropLine(page, where.group, line.id);
		return this.#addLine(page, where, written);
	}

	/**
	 * Give a block another box, or a line which has one of its own. The text stays that of the box before, until it is
	 * read again.
	 */
	reshape(page: ImageDocument, where: Changed, to: Rect): void {
		void this.#make(page, (on) => {
			const [group, line] = [groupOn(on, where.group), lineOn(on, where.line)];
			if (!group || (where.line !== null && !line)) return null;
			const now = $state.snapshot(line ?? group) as Line & LineGroup;
			const { reshaped, rect } = now;
			const put =
				(box: Rect | undefined, reshaped: boolean | undefined) =>
				(on: Content): Changed | null => {
					const [group, line] = [groupOn(on, where.group), lineOn(on, where.line)];
					if (line) Object.assign(line, { bbox: structuredClone(box), reshaped });
					else if (group) {
						group.reshaped = reshaped;
						if (box) resize(group, linesOf(on, group), box);
						else group.rect = undefined;
					}
					return where;
				};
			return {
				undo: put(line ? now.bbox : rect, reshaped),
				redo: put(line ? movedTo(now.bbox, to) : to, true),
			};
		});
	}

	/**
	 * Make the page's scan into the pages that these parts of it are, or with none into one page, the scan as it is. What
	 * was read on it goes along, but for the lines that stand on none of them (`linesOutside`). Nothing is done while one
	 * of its pages is read: that is written on the page as it is.
	 */
	arrange(page: ImageDocument, parts: readonly Part[], byHand = true): void {
		if (library.isRead(page)) return;
		const before = library.scanState(page);
		const [{ page: first }] = before;
		const step = this.#arranging(page, parts, byHand);
		step.redo(first);
		// Nobody misses the way back to a scan with nothing on it, which is there with one press of a button.
		const blank = before.every(({ content }) => content.groups.length === 0);
		if (byHand || !blank || this.#of(first).done.length > 0) void this.#did(first, step);
		else library.changed(first);
	}

	/** The step that makes a scan into these pages, when it is taken for the first time. */
	#arranging(page: ImageDocument, parts: readonly Part[], byHand = true): Step {
		const [first, right] = library.pagesBeside(page);
		let other: ReturnType<typeof library.scanState> | null = null;
		const swap = (): null => {
			const now = library.scanState(first);
			if (other) library.putScan(other);
			else {
				library.arrange(first, parts);
				// The changes of a right page go with it: another one in its place knows nothing of them.
				if (right) this.#histories.delete(right);
				if (byHand) first.arrangedByHand = true;
			}
			other = now;
			return null;
		};
		return { undo: swap, redo: swap, ofScan: true };
	}

	/**
	 * Have one of the page's other texts on it, and what stands there as one of them. Says whether that could be done: not
	 * while the scan is read, nor where the text cannot be had any more.
	 */
	async use(page: ImageDocument, version: TextVersion): Promise<boolean> {
		const text = await library.versionText(page, version);
		if (!text || !this.#isFree(page, version)) return false;
		// One of another part of the scan has more in it than comes on this page, and stays where it is.
		const isKept = isSamePart(text.part, contentOf(page).part);
		const own = textOn(text, page);
		// One from plain text says nothing of where it stands. What was read of the same page does.
		const places = hasPlaces(own) ? null : placedAs(own, page);
		const away = { text: { ...own, ...places }, isKept, ...(isKept && { version }) };
		const step = exchange(page, away, page.groups.length > 0);
		this.#go('redo', step, page);
		void this.#did(page, step);
		return true;
	}

	/** Take one of the page's other texts away. */
	async removeVersion(page: ImageDocument, version: TextVersion): Promise<void> {
		const text = await library.versionText(page, version);
		if (!this.#isFree(page, version)) return;
		if (!text) {
			// Nothing is there to bring back.
			library.putVersion(page, null, version);
			void this.#keep(page);
			return;
		}
		const { add, drop } = besides(page, text, version);
		drop();
		void this.#did(page, { undo: add, redo: drop });
	}

	/**
	 * Take a text that was loaded from a file: on the page where nothing stands there, else as one of its other texts.
	 * Says which; null where the page has the same one already. `isChange`: whether that is one that can be taken back,
	 * and not what the page came with. There may be hundreds of them: whoever loads them sees to that they are kept.
	 */
	async load(
		page: ImageDocument,
		text: Content,
		{ isChange = true }: { isChange?: boolean } = {},
	): Promise<'text' | 'version' | null> {
		// The others cannot be the same, and are not asked for.
		const alike = library.versionsOf(page).filter(({ lines }) => lines === text.lines.length);
		const there = await Promise.all(alike.map((version) => library.versionText(page, version)));
		if ([contentOf(page), ...there].some((each) => each && isSameAgain(each, text))) return null;
		if (library.page(page.id) !== page) return null;
		const isFirst = page.groups.length === 0 && !library.isRead(page);
		const { add, drop } = besides(page, text);
		const step: Step = isFirst
			? exchange(page, { text, isKept: false }, false)
			: { undo: drop, redo: add, beside: true };
		this.#go('redo', step, page);
		if (isChange) this.#remember(page, step);
		library.changed(page);
		return isFirst ? 'text' : 'version';
	}

	/** Whether that text can be put on the page: it is there still, and nothing is being written on the page's scan. */
	#isFree(page: ImageDocument, { id }: TextVersion): boolean {
		const isThere = library.versionsOf(page).some((version) => version.id === id);
		return isThere && library.page(page.id) === page && !library.isRead(page);
	}

	/** The page is about to be read. Until `readAgain`, only what is changed meanwhile goes back. */
	beforeReading(page: ImageDocument): void {
		this.#histories.set(page, { done: [], undone: [], before: this.#of(page).done });
		this.#leaveBehind(page, { undone: true });
	}

	/** Whether something was changed on the text that is being read, and not on the former text. */
	changedWhileRead(page: ImageDocument): boolean {
		return this.#of(page).done.some(({ former, beside }) => !former && !beside);
	}

	/**
	 * The reading has ended. `former`: what stood on the page before it, and stands there again with `isBack`. Where all of
	 * the page was read (`isWhole`), the former text is one of its other texts from now on. Says which; null for none.
	 */
	readAgain(
		page: ImageDocument,
		former: Content,
		{ isBack, isWhole }: { isBack: boolean; isWhole: boolean },
	): TextVersion | null {
		const { done, undone, before = [] } = this.#of(page);
		const ofFormer = done.flatMap((step) => (step.beside ? step : (step.former ?? [])));
		const ofNew = done.filter(({ former, beside }) => !former && !beside);
		const set = (steps: readonly Step[], undone: readonly Step[] = []): null => {
			this.#histories.set(page, { done: steps.slice(-KEPT), undone });
			return null;
		};
		if (isBack) return set([...before, ...ofFormer]);
		// What was taken back of both is not made again on the one that is left.
		const again = undone.some(({ former }) => former) ? [] : undone;
		if (former.groups.length > 0) {
			// A person's work is never the same again.
			const isOther =
				former.lines.some(isWorkedOn) ||
				former.groups.some(({ kindByHand }) => kindByHand) ||
				!isSameAgain(former, page);
			const isKept = isWhole && isOther && !isBare(former);
			const version = isKept ? library.putVersion(page, former) : undefined;
			const step = exchange(page, { text: former, isKept, ...(version && { version }) }, isKept);
			// It comes under the changes that were made to its text.
			set([...before, ...ofFormer, step, ...ofNew], again);
			return version ?? null;
		}
		if (page.groups.length === 0) return set([...before, ...done], again);
		// Nobody means to lose the first text of a page by taking back what was done before it was there.
		set([...done.filter(({ beside }) => beside), ...ofNew], again);
		this.#leaveBehind(page, { done: true, undone: true });
		return null;
	}

	/**
	 * Something new is on the page. Where it is the right one of an opening, the changes that made the scan into its
	 * pages are the left one's, and would take it away: they are let go of.
	 */
	#leaveBehind(page: ImageDocument, what: { done?: true; undone: true }): void {
		const [first] = library.pagesBeside(page);
		if (!first || first === page) return;
		const { done, undone, ...rest } = this.#of(first);
		this.#histories.set(first, {
			...rest,
			done: what.done ? sinceArranged(done) : done,
			undone: sinceArranged(undone),
		});
	}

	#of(page: ImageDocument): History {
		return this.#histories.get(page) ?? NONE;
	}

	/** Make a change, or take it back: on the page, and on the former text where that has the same. */
	#go(way: 'undo' | 'redo', step: Step, page: ImageDocument): Changed | null {
		const former = library.formerOf(page);
		if (former) step.former?.[way](former);
		return step[way](page);
	}

	/** Have something of a line otherwise: `changeOf` says what, or null for nothing. */
	#change(
		page: ImageDocument,
		id: number,
		changeOf: (line: Line) => Partial<Line> | null,
	): Promise<boolean> | undefined {
		return this.#make(page, (on) => {
			const line = plain(lineOn(on, id));
			const after = line && changeOf(line);
			if (!after) return null;
			const before = Object.fromEntries(FIELDS.map((field) => [field, line[field]]));
			const put =
				(state: Partial<Line>) =>
				(on: Content): Changed | null => {
					const line = lineOn(on, id);
					const group = on.groups.find(({ lineIds }) => lineIds.includes(id));
					if (line) Object.assign(line, plain(state));
					return line && group ? { group: group.id, line: id } : null;
				};
			return { undo: put(before), redo: put({ ...before, ...after }) };
		});
	}

	/** Make a change that is `changeOf` a page, where it is one. Resolves when it is kept, or cannot be. */
	#make(page: ImageDocument, changeOf: (on: Content) => Step | null): Promise<boolean> | undefined {
		const before = library.formerOf(page);
		const [here, former] = [changeOf(page), before && changeOf(before)];
		if (!here && !former) return;
		const step = { ...(here ?? NOTHING), ...(former && { former }) };
		this.#go('redo', step, page);
		return this.#did(page, step);
	}

	#did(page: ImageDocument, step: Step): Promise<boolean> {
		this.#remember(page, step);
		return this.#keep(page);
	}

	/** It can be taken back from now on. */
	#remember(page: ImageDocument, step: Step): void {
		const { done, before } = this.#of(page);
		// While it is read none is dropped: the first of them follows on what was done before.
		const all = before ? [...done, step] : [...done, step].slice(-KEPT);
		this.#histories.set(page, { done: all, undone: [], ...(before && { before }) });
		this.#leaveBehind(page, { undone: true });
	}

	/** At once, and not with the next words that are read: it is a person's work. */
	#keep(page: ImageDocument): Promise<boolean> {
		library.changed(page);
		return library.keepNow();
	}
}

export const edits = new Edits();
