/**
 * Which regions of a page are notes in its margin, told by where they stand and by nothing else. Rather a note is missed
 * than something else called one: a person puts the kind of a region right in a moment, but has to notice first.
 *
 * All is measured against the page, which is one half of an opening that was cut in two, and stands upright.
 */
import { classKey, isRow } from './blocks.ts';
import { boundsOf, type Line, type LineGroup, type Page, type Rect } from './page.ts';

/** The text beside a margin takes at least so much of the page's breadth: neither of two columns does. */
const BROAD = 0.55;
/** And so much of its height, or there is too little text to say where its margin is. */
const TALL = 0.3;
/** A note is at most so broad, as a share of the text beside it. */
const NARROW = 0.4;
/** All that stands in the same margin is at most so high, as a share of the text beside it: a column runs down the page. */
const SHORT = 0.5;
/** So much of its own breadth may a note reach into the text: the boxes that models draw are not exact. */
const REACH = 0.3;
/** At least so much of a note's height has text beside it. */
const BESIDE = 0.6;
/** Fewer letters may be a page number, the number of a sheet, or a sign. */
const LETTERS = 4;

interface Placed {
	group: LineGroup;
	rect: Rect;
}

/** How long two stretches run side by side. */
const shared = (a: number, lengthOfA: number, b: number, lengthOfB: number): number =>
	Math.max(0, Math.min(a + lengthOfA, b + lengthOfB) - Math.max(a, b));
const sharedAcross = (a: Rect, b: Rect): number => shared(a.x, a.w, b.x, b.w);
const sharedDown = (a: Rect, b: Rect): number => shared(a.y, a.h, b.y, b.h);

const sum = (values: readonly number[]): number => values.reduce((all, value) => all + value, 0);

/** Running text, or what no model has said the kind of. */
const isText = ({ group }: Placed): boolean => ['', 'text'].includes(classKey(group.blockClass));

const count = (text: string, what: RegExp): number => text.match(what)?.length ?? 0;

/** It has words, and is neither a number nor a row of a table. */
function isInWords(lines: readonly Line[]): boolean {
	const text = lines.map(({ text }) => text).join('\n');
	const letters = count(text, /\p{L}/gu);
	return letters >= LETTERS && letters > count(text, /\p{N}/gu) && !lines.some(isRow);
}

/** The regions that are notes in the margin and are not called so yet. What a person has said of one stands. */
export function marginNotes({
	groups,
	lines,
	imageSize,
	part,
}: Pick<Page, 'groups' | 'lines' | 'imageSize' | 'part'>): LineGroup[] {
	if (!imageSize) return [];
	const { width, height } = imageSize;
	// It may be an opening that nobody has cut, where one page's text says nothing of the other one's margin.
	if (!part?.side && width > height) return [];

	const placed = groups.flatMap((group): Placed[] =>
		group.rect ? [{ group, rect: group.rect }] : [],
	);
	const broad = placed.filter(({ rect }) => rect.w >= BROAD * width);
	const texts = broad.filter(isText).map(({ rect }) => rect);
	const tall = sum(texts.map(({ h }) => h));
	// Whatever else is broad, such as a table, has no margin where it stands.
	const column = boundsOf(broad.map(({ rect }) => rect));
	if (!column || tall < TALL * height) return [];
	const breadth = Math.min(...texts.map(({ w }) => w));

	/** Where it stands beside the column: -1 to its left, 1 to its right, 0 neither. */
	const sideOf = (rect: Rect): -1 | 0 | 1 => {
		if (sharedAcross(rect, column) > REACH * rect.w) return 0;
		return rect.x < column.x ? -1 : 1;
	};
	const inMargin = Map.groupBy(
		placed.filter((one) => !broad.includes(one)),
		({ rect }) => sideOf(rect),
	);
	const byId = new Map(lines.map((line) => [line.id, line]));

	return [-1, 1].flatMap((side) => {
		const all = inMargin.get(side as -1 | 1) ?? [];
		if (sum(all.map(({ rect }) => rect.h)) > SHORT * tall) return [];
		const isNote = (one: Placed): boolean => {
			const { group, rect } = one;
			return (
				isText(one) &&
				!group.kindByHand &&
				rect.w <= NARROW * breadth &&
				sum(texts.map((text) => sharedDown(rect, text))) >= BESIDE * rect.h &&
				// With something else at the same height, it is a column of several.
				!all.some((other) => other !== one && isLevel(rect, other.rect)) &&
				isInWords(group.lineIds.flatMap((id) => byId.get(id) ?? []))
			);
		};
		return all.filter(isNote).map(({ group }) => group);
	});
}

/** They stand beside each other, and not one below the other. */
const isLevel = (a: Rect, b: Rect): boolean =>
	sharedDown(a, b) > 0.5 * Math.min(a.h, b.h) && sharedAcross(a, b) < 0.5 * Math.min(a.w, b.w);

/**
 * The regions with each of the notes before the one that it stands beside for the most part: for regions that were put in
 * order by their places alone, which has all that stands in a margin before the whole text, or after it.
 */
export function withNotesInPlace(
	groups: readonly LineGroup[],
	notes: readonly LineGroup[],
): LineGroup[] {
	const others = groups.filter((group) => !notes.includes(group));
	const before = Map.groupBy(notes, ({ rect }) => {
		let [beside, most]: [LineGroup | undefined, number] = [undefined, 0];
		for (const other of others) {
			const length = rect && other.rect ? sharedDown(rect, other.rect) : 0;
			if (length > most) [beside, most] = [other, length];
		}
		return beside;
	});
	return [
		...others.flatMap((group) => [...(before.get(group) ?? []), group]),
		...(before.get(undefined) ?? []),
	];
}
