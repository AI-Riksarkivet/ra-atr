/** Where the words of a text stand that has no places of its own, as far as another text of the same page tells. */
import {
	boundsOf,
	type Line,
	type LineGroup,
	type LineWord,
	type Page,
	type Rect,
} from '../page.ts';
import { stepsBetween, wordsOf } from './compare.ts';

type Text = Pick<Page, 'groups' | 'lines'>;

/** Two words are the same one where at most so much of the longer has to be changed. */
const MOST_CHANGED = 0.5;
/** So much of the text has to be found in the other one: else it is of another page, and its words are met by chance. */
const LEAST_FOUND = 0.5;

const NOWHERE: Readonly<Rect> = { x: 0, y: 0, w: 0, h: 0 };
const isDrawn = ({ w, h }: Readonly<Rect>): boolean => w > 0 && h > 0;

function inOrder({ groups, lines }: Text): { line: Line; group: LineGroup }[] {
	const byId = new Map(lines.map((line) => [line.id, line]));
	return groups.flatMap((group) =>
		group.lineIds.flatMap((id) => {
			const line = byId.get(id);
			return line ? { line, group } : [];
		}),
	);
}

/** The boxes of a line's words. Where only the line has a place, each word has its share of that. */
function boxesIn(line: Line, group: LineGroup, ranges: readonly (readonly [number, number])[]) {
	const { bbox, text, words = [] } = line;
	if (words.length === ranges.length && words.some((word) => isDrawn(word.bbox)))
		return words.map((word) => (isDrawn(word.bbox) ? word.bbox : null));
	if (group.reader || !isDrawn(bbox)) return ranges.map(() => null);
	return ranges.map(([from, to]) => ({
		x: bbox.x + (bbox.w * from) / text.length,
		y: bbox.y,
		w: (bbox.w * (to - from)) / text.length,
		h: bbox.h,
	}));
}

/** One box for words of one line; that of the first for a word that is divided between two lines. */
function besideEachOther(boxes: readonly (Readonly<Rect> | null)[]): Readonly<Rect> | null {
	const [first, ...others] = boxes.filter((box) => box !== null);
	if (!first) return null;
	const isBeside = ({ y, h }: Readonly<Rect>) =>
		Math.abs(y + h / 2 - first.y - first.h / 2) < first.h / 2;
	return boundsOf([first, ...others.filter(isBeside)]);
}

/** The box divided between words that stand in it one after the other, by their letters. */
function shared({ x, y, w, h }: Readonly<Rect>, words: readonly string[]): Rect[] {
	const letters = words.join(' ').length;
	let from = 0;
	return words.map((word) => {
		const box = { x: x + (w * from) / letters, y, w: (w * word.length) / letters, h };
		from += word.length + 1;
		return box;
	});
}

/**
 * The text with each of its words where the same word of the `other` text stands, and a frame round each of its blocks;
 * null where the two have too little in common. The words may be read otherwise there, and come in another order.
 */
export function placedAs(text: Text, other: Text): Text | null {
	const [own, others] = [inOrder(text), inOrder(other)];
	const [a, b] = [own, others].map((all) => wordsOf(all.map(({ line }) => line.text)));
	if (!a?.length || !b?.length) return null;

	const itsWords = Map.groupBy(b, ({ line }) => line);
	const itsBoxes = others.flatMap(({ line, group }, at) =>
		boxesIn(
			line,
			group,
			(itsWords.get(at) ?? []).map(({ range }) => range),
		),
	);
	const boxes: (Rect | null)[] = a.map(() => null);
	let found = 0;
	for (const { a: ofA, b: ofB, cost } of stepsBetween(a, b)) {
		const lengthOf = (words: typeof a) => words.reduce((sum, word) => sum + word.text.length, 0);
		const longest = Math.max(lengthOf(a.slice(...ofA)), lengthOf(b.slice(...ofB)));
		if (ofA[0] === ofA[1] || ofB[0] === ofB[1] || cost > MOST_CHANGED * longest) continue;
		found += ofA[1] - ofA[0];
		// Two words that are one there have its place between them, and one that is two there has that of both.
		const there = besideEachOther(itsBoxes.slice(...ofB));
		const texts = a.slice(...ofA).map((word) => word.text);
		for (const [i, box] of (there ? shared(there, texts) : []).entries()) boxes[ofA[0] + i] = box;
	}
	if (found < LEAST_FOUND * a.length || !boxes.some(Boolean)) return null;

	const wordsAt = Map.groupBy(a.keys(), (at) => a[at]!.line);
	const lines = new Map(
		own.map(({ line }, at): [number, Line] => {
			const places = wordsAt.get(at) ?? [];
			const words = places.map((place, i): LineWord => ({
				...line.words?.[i],
				text: line.text.slice(...a[place]!.range),
				bbox: boxes[place] ?? NOWHERE,
			}));
			return [line.id, { ...line, words, placed: false }];
		}),
	);
	const groups = text.groups.map((group): LineGroup => {
		const drawn = group.lineIds.flatMap((id) =>
			(lines.get(id)?.words ?? []).flatMap(({ bbox }) => (isDrawn(bbox) ? bbox : [])),
		);
		const rect = boundsOf(drawn);
		if (!rect) return group;
		for (const id of group.lineIds) {
			const line = lines.get(id);
			if (line) line.bbox = { ...rect, confidence: 0 };
		}
		return { ...group, reader: true, rect };
	});
	return { groups, lines: text.lines.map((line) => lines.get(line.id) ?? line) };
}
