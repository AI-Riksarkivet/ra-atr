/**
 * The marks that page readers write into their text, taken out of it: what is left is what stands on the page.
 *
 * - Markdown: `# ` before a heading, `**strong**`, `_slanted_`, `~~struck out~~`, and `\` before a letter that is no mark;
 * - HTML: `<u>`, `<sup>`, `<br>` and their like, and letters by their names (`&amp;`);
 * - LaTeX, in the cells of a table: `\thead{…}` and its like, and letters by their names (`\textless{}`).
 *
 * A formula (`\(…\)`, `\[…\]`) stays as it is written.
 *
 * Every step leaves the text as long as it was, with `GONE` where a mark stood. So a character stays where the model
 * wrote it, which tells the tokens it came from; `standing` gathers what is left, with those places.
 *
 * All of this is done anew with every few letters that a model writes, and some write a blank or a figure without end.
 * So an expression that looks back over any number of characters asks first whether its mark is there at all, `(?=\*)`:
 * otherwise it looks back from every one of them.
 */

/** Stands where a mark stood. It is no character, so no text has it. */
export const GONE = '\uFFFF';
/** Stands for one that is no mark whatever is beside it, until all marks are gone. */
const HELD = '\uFFFE';

export const gone = (mark: string): string => GONE.repeat(mark.length);
/** `marked` with only `inside` left of it, `at` characters into it. */
export const only = (marked: string, inside: string, at: number): string =>
	gone(marked.slice(0, at)) + inside + gone(marked.slice(at + inside.length));

/** Text, and where each of its characters stands in what the model wrote. */
export interface Placed {
	text: string;
	at: number[];
}

/** A formula, and a letter that is written by its name or behind a `\`. */
const AS_WRITTEN =
	/(?<!\\)\\(?:\([^]{0,2000}?\\\)|\[[^]{0,2000}?\\\]|text(backslash|asciitilde|asciicircum|less|greater)\{\}|([&%$#_*{}<>~^|]))|&(?:(amp|lt|gt|quot|apos|nbsp)|#(\d+)|#x([\da-f]+));/gi;
const NAMED: Readonly<Record<string, string>> = {
	backslash: '\\',
	asciitilde: '~',
	asciicircum: '^',
	less: '<',
	greater: '>',
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
};

/** A line's end inside a cell. The model garbles one in forty: `\linebreakbreak{}`, `\break{}`, `\line{}`, `\linebreak}`. */
const LINE_END = /<br\s*\/?>|\\(?:line|break)(?:line|break|bracket|back(?=\{))*(?:\{\}|\})?/gi;

/** Digits and signs have raised and lowered forms of their own. Letters stand as they are: `N:o`, `Dr`. */
const SHIFTED = /(<su([bp])>)([^<\n]*)(?=<\/su\2>|$)/gi;
const DIGITS = '0123456789+-=()';
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾';
const LOWERED = '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎';

/** Text that is raised above its line, or lowered under it. */
export const shifted = (text: string, isRaised: boolean): string =>
	text.replace(
		/[\d+\-−=()]/g,
		(c) => (isRaised ? RAISED : LOWERED)[DIGITS.indexOf(c === '−' ? '-' : c)]!,
	);

const TAG = /<\/?(?:su[bp]|[usib]|em|strong|del|ins|strike|mark|small|span|tbc)\b[^<>\n]*>/gi;

/** A command around some text, the innermost first; also one whose brace was not closed. */
const STYLED =
	/\\(?:multi(?:row|column)\{[^{}]*\}\{[^{}]*\}|thead|makecell|shortstack|mbox|text(?:bf|em|it|rm|sc|strong)|emph|underline|sout|hl)\{([^{}]*)(?:\}|$)/g;
/** So many of them inside one another are taken off. */
const DEEP = 8;

/** Strong text, of one line or more. It does not begin behind a number: `0.04**(0.01)` has asterisks of its own. */
const STRONG = /(?<![\d*])\*\*(?=[^\s*])((?:(?!\*\*)[^])*?[^\s*])\*\*(?!\*)/g;
/**
 * What has no other half: the beginning of a word, the end of one that is no number, two in one place, and lines of
 * nothing else. Asterisks that stand alone or behind a number are on the page: `** p < 0.05`, `0.039***`.
 */
const HALF_STRONG =
	/(?<![\d*])\*\*(?=[_\uFFFF]?(?:\p{L}{2}|\d|[(["'“”«»]\S))|(?=\*)(?<=\p{L}\p{N}*|[^\s\p{L}\p{N}*(["“«])\*\*(?=[\s),.;:\uFFFF]|$)|(?<!\*)\*{4}(?=[\p{L}\d])|^(?:[^\S\n]*(?<!\*)\*\*(?!\*))+[^\S\n]*$/gmu;
/**
 * Slanted text; a `_` that stands alone is a line to write on, and one inside a word belongs to it. It is no longer than
 * a long paragraph: else each `_` of a model that writes one after the other is looked for an end to the last.
 */
const SLANTED = /(?<![\p{L}\p{N}_])_(?=[^\s_])([^\n]{0,2000}?[^\s_])_(?![\p{L}\p{N}_])/gu;
const STRUCK = /~~(?=\S)([^\n]{0,2000}?\S)~~/g;
/** A hyphen that shows only at a line's end. */
const SOFT_HYPHEN = /\u00ad(?=([^\S\n]*(?:\n|$))?)/g;

/** `text` with `end` where a line's end is written by its name. */
export const withLineEnds = (text: string, end: ' ' | '\n'): string =>
	text.replace(LINE_END, (all) => only(all, end, 0));

/** `text` without its marks, as long as it was. */
export function unmarked(text: string): string {
	const held: [at: number, letters: string][] = [];
	let bare = text.replace(
		AS_WRITTEN,
		(all: string, latex?: string, escaped?: string, html?: string, ...more: unknown[]) => {
			const [decimal, hex, at] = more as [string | undefined, string | undefined, number];
			const code = decimal ?? hex;
			const named = latex ?? html;
			const letters =
				escaped ??
				(named && NAMED[named.toLowerCase()]) ??
				(code ? String.fromCodePoint(Number.parseInt(code, decimal ? 10 : 16)) : all);
			if (letters.trim() === '') return only(all, ' ', 0);
			held.push([at, letters]);
			return only(all, HELD.repeat(letters.length), 0);
		},
	);
	bare = bare
		.replace(SHIFTED, (_, tag: string, kind: string, inside: string, at: number) => {
			// The marks of a note.
			if (/^\*+$/.test(inside)) {
				held.push([at + tag.length, inside]);
				return gone(tag) + HELD.repeat(inside.length);
			}
			return gone(tag) + shifted(inside, kind.toLowerCase() === 'p');
		})
		.replace(TAG, gone);
	for (let [before, i] = ['', 0]; before !== bare && i < DEEP; i++) {
		before = bare;
		bare = bare.replace(STYLED, (all, inside: string) =>
			only(all, inside, all.length - inside.length - (all.endsWith('}') ? 1 : 0)),
		);
	}
	bare = bare
		.replace(STRONG, (all, inside: string) => only(all, inside, 2))
		.replace(HALF_STRONG, gone)
		.replace(SLANTED, (all, inside: string) => only(all, inside, 1))
		.replace(STRUCK, (all, inside: string) => only(all, inside, 2))
		.replace(SOFT_HYPHEN, (_, end?: string) => (end === undefined ? GONE : '-'));
	for (const [at, letters] of held)
		bare = bare.slice(0, at) + letters + bare.slice(at + letters.length);
	return bare;
}

/** What is left of `bare`, which begins at `from`: one space between two words and none around them. */
export function standing(bare: string, from: number): Placed {
	let text = '';
	const at: number[] = [];
	for (let i = 0; i < bare.length; i++) {
		if (bare[i] === GONE) continue;
		const space = /\s/.test(bare[i]!);
		if (space && (text === '' || text.endsWith(' '))) continue;
		text += space ? ' ' : bare[i];
		at.push(from + i);
	}
	if (!text.endsWith(' ')) return { text, at };
	return { text: text.slice(0, -1), at: at.slice(0, -1) };
}
