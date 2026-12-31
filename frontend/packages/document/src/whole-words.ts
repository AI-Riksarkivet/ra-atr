/** Words that are cut over two lines, for a file that has them in one piece. Which those are, the search tells. */
import { classKey, isRead, isRow, isTable, type WrittenBlock, type WrittenLine } from './blocks.ts';
import type { Line, LineGroup, Page } from './page.ts';
import { markOfCut } from './search.ts';

/** A line's part in words that go over its ends. */
export interface CutLine {
	/** The whole of the word that its first word is the rest of. */
	goesOnWith?: string;
	/** Its last word, which the next line goes on with: where it begins, where the mark behind it stands, and the whole. */
	cut?: { from: number; mark: number; word: string };
}

/** There a hyphen is a sign of its own. */
const NO_WORDS = ['code', 'formula'];

const canHave = (cls: string | null | undefined, lines: readonly Pick<Line, 'text'>[]): boolean =>
	!isTable({ blockClass: cls ?? undefined }) &&
	!NO_WORDS.includes(classKey(cls)) &&
	!lines.some(isRow);

/** `in- och utförsel`: that hyphen stands for what both words end with. (`samt` is itself the end of many a word.) */
const STANDS_FOR_MORE = /[-=]\s*$/;
const JOINS_TWO = /^(?:och|ock|eller)$/i;
const isLeftOpen = (text: string, below: string): boolean =>
	STANDS_FOR_MORE.test(text) && JOINS_TWO.test(below);

const firstWord = (text: string): string => /\S+/.exec(text)?.[0] ?? '';

/** Of each of these lines, which follow one another. */
function cutLines(texts: readonly string[]): CutLine[] {
	const lines = texts.map((): CutLine => ({}));
	/** The first word of the line below, as far as it goes. */
	let below = '';
	for (let i = texts.length - 1; i >= 0; i--) {
		const text = texts[i]!;
		const mark = below && !isLeftOpen(text, below) ? markOfCut(text, texts[i + 1]) : -1;
		const from = text.slice(0, Math.max(mark, 0)).search(/\S+$/);
		const own = firstWord(text);
		if (from >= 0) {
			const word = text.slice(from, mark) + below;
			lines[i]!.cut = { from, mark, word };
			// The line can have no other word.
			below = text.slice(0, from).trim() === '' ? word : own;
		} else below = own;
	}
	for (const [i, { cut }] of lines.entries())
		if (cut) lines[i + 1]!.goesOnWith = goesOverAll(lines[i]!, cut);
	return lines;
}

/** Of a word over three lines or more, the lines in the middle have what the first one has. */
const goesOverAll = ({ goesOnWith }: CutLine, { from, word }: NonNullable<CutLine['cut']>) =>
	from === 0 && goesOnWith ? goesOnWith : word;

/** Of each line of a block; nothing of the rows of a table, which do not go on in the next. */
export const cutLinesOf = ({ cls, lines }: WrittenBlock): CutLine[] =>
	canHave(cls, lines) ? cutLines(lines.map(({ text }) => text)) : lines.map(() => ({}));

/** A line without the mark at its end, behind which its last word goes on. */
export const withoutMark = (line: WrittenLine, { cut }: CutLine): WrittenLine =>
	cut ? { ...line, text: line.text.slice(0, cut.mark) } : line;

function* linesOf({ lines, groups }: Pick<Page, 'lines' | 'groups'>): Generator<Line[]> {
	const byId = new Map(lines.map((line) => [line.id, line]));
	const own = ({ lineIds }: LineGroup) =>
		lineIds.flatMap((id) => byId.get(id) ?? []).filter(isRead);
	for (const group of groups) {
		const lines = own(group);
		if (canHave(group.blockClass, lines)) yield lines;
	}
}

/** Whether a word of the page is cut over two lines. */
export function hasCutWords(page: Pick<Page, 'lines' | 'groups'>): boolean {
	for (const lines of linesOf(page))
		if (cutLines(lines.map(({ text }) => text)).some(({ cut }) => cut)) return true;
	return false;
}

/**
 * The page for a running text: a word that is cut stands whole in the line that it begins in, and a line that had only
 * the rest of it is there no more. It is for reading alone, since what is known of the lines' words is that of the page.
 */
export function withWholeWords(page: Page): Page {
	const texts = new Map<number, string>();
	for (const lines of linesOf(page)) {
		const cuts = cutLines(lines.map(({ text }) => text));
		for (const [i, { goesOnWith, cut }] of cuts.entries()) {
			const { id, text } = lines[i]!;
			if (!goesOnWith && !cut) continue;
			const goesOnFrom = goesOnWith ? text.indexOf(firstWord(text)) + firstWord(text).length : 0;
			// All of it is the middle of a word.
			const isWithin = goesOnWith && cut && cut.from < goesOnFrom;
			const end = cut ? cut.from : text.length;
			const rest = isWithin ? '' : text.slice(goesOnFrom, end) + (cut?.word ?? '');
			texts.set(id, goesOnWith ? rest.trimStart() : rest);
		}
	}
	if (texts.size === 0) return page;
	const lines = page.lines.map((line) =>
		texts.has(line.id) ? { ...line, text: texts.get(line.id)! } : line,
	);
	return { ...page, lines };
}
