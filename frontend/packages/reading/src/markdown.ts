/**
 * Text as other models write it, in Markdown or HTML, with the marks that the page readers' text has (`marks.ts`): so
 * one reading of lines, cells and words does for all of them.
 *
 * Every step leaves the text as long as it was, with `GONE` where a mark stood, as the steps there do. At the end that is
 * taken out, for those steps to find a heading at the beginning of its line, and a number in its mark.
 */
import type { Body } from './found.ts';
import { GONE, gone, only, shifted } from './marks.ts';

/** `said` where a mark stood that is as long, or longer. */
const instead = (mark: string, said: string): string =>
	said.slice(0, mark.length).padEnd(mark.length, GONE);

/** What is left of a text; `placeOf` says where each character of the text stands. */
export function left(text: string, placeOf: Body['placeOf'] = (at) => at): Body {
	const at: number[] = [];
	let bare = '';
	for (const { 0: run, index } of text.matchAll(/[^\uFFFF]+/g)) {
		bare += run;
		for (let i = 0; i < run.length; i++) at.push(index + i);
	}
	return { text: bare, placeOf: (i) => placeOf(at[i]!) };
}

/** A token of the model's own that a server has left in the text: `<|im_end|>`, `<｜end▁of▁sentence｜>`. */
const TOKEN = /<[|｜][^<>|｜\n]*[|｜]>/g;
const HIDDEN =
	/<!--[\s\S]*?(?:-->|$(?![\s\S]))|<(head|style|script)\b[\s\S]*?(?:<\/\1\s*>|$(?![\s\S]))/gi;
/** The line before and the line after a text that is marked as Markdown, HTML or code. */
const FENCE = /^[^\S\n]*(?:`{3,}|~{3,})[\w+-]*[^\S\n]*$/gm;
/** A line that only divides the text, or underlines a heading. */
const DIVIDER = /^[^\S\n]*([-*=])(?:[^\S\n]*\1){2,}[^\S\n]*$/gm;
/** A picture by a name for its file, with words about it: nothing that stands on the page. */
const PICTURE = /!\[[^\]\n]{0,2000}\]\([^()\n]{0,2000}\)/g;
const LINK = /\[([^\][\n]+)\]\((?:https?:|mailto:|[/#])[^()\s]*\)/g;

const LIST = /<(\/?)(ol|ul)\b([^<>]*)>|<li\b[^<>]*>/gi;
const HEADING = /<h([1-6])\b[^<>]*>/gi;
const ITEM_END = /<\/li\s*>/gi;
/** Tags around a part of the page that stands by itself. */
const PART =
	/<\/?(?:html|body|page|div|p|h[1-6]|section|article|aside|header|footer|main|nav|figure|figcaption|blockquote|pre|address|center|form|fieldset|dl|dt|dd|hr|output|doctag|page_break)\b[^<>]*>/gi;
/** Tags inside a line, besides those that `marks.ts` knows. */
const INLINE =
	/<\/?(?:a|img|input|label|button|select|option|textarea|big|code|chem|font|cite|q|abbr|time|tt|kbd|samp|var|dfn|bdi|bdo|wbr|svg|path|source)\b[^<>]*>/gi;
const MATH_TAG = /<(\/?)math\b[^<>]*>/gi;

/**
 * A formula in a line, and the blanks beside it. Models write as formulas what a printer raises above the line, and
 * figures with a sign behind them: `Salman $^{1}$ , Dasgupta`, `$37.1 \%$`.
 */
const FORMULA =
	/((?<=[\p{L}\p{N})\]”*])[^\S\n]+)?(?:(\$\$?)([^$\n]{1,200}?)\2|\\\(([^\n]{1,200}?)\\\))([^\S\n]+(?=[,.;:)]))?/gu;
/** What only a formula has: an amount in dollars has none of it. */
const IS_FORMULA = /[\\^_{]/;
const SAID =
	/\\(?:text|mathrm|mathbf|mathit|mathsf|textbf|textit|textrm|operatorname|boldsymbol|rm)(?![a-z])\s*/g;
const FRACTION = /(\d)?\\[dt]?frac\s*\{\s*(\d+)\s*\}\s*\{\s*(\d+)\s*\}/g;
const FRACTIONS: Readonly<Record<string, string>> = {
	'1/2': '½',
	'1/3': '⅓',
	'2/3': '⅔',
	'1/4': '¼',
	'3/4': '¾',
	'1/5': '⅕',
	'2/5': '⅖',
	'3/5': '⅗',
	'4/5': '⅘',
	'1/6': '⅙',
	'5/6': '⅚',
	'1/8': '⅛',
	'3/8': '⅜',
	'5/8': '⅝',
	'7/8': '⅞',
};
const SIGN = /\\([a-z]+)(?![a-z])/gi;
const GREEK =
	'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho  sigma tau upsilon phi chi psi omega';
const CAPITALS = 'Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega';
const SIGNS: ReadonlyMap<string, string> = new Map([
	...GREEK.split(' ').map((name, i) => [name, String.fromCodePoint(0x3b1 + i)] as const),
	...CAPITALS.split(' ').map((name, i) => [name, 'ΓΔΘΛΞΠΣΦΨΩ'[i]!] as const),
	...Object.entries({
		dagger: '†',
		ddagger: '‡',
		ast: '*',
		star: '*',
		prime: '′',
		circ: '°',
		degree: '°',
		cdot: '·',
		times: '×',
		pm: '±',
		leq: '≤',
		geq: '≥',
		approx: '≈',
		neq: '≠',
		odot: '⊙',
		copyright: '©',
		checkmark: '✓',
		pounds: '£',
		ldots: '…',
		dots: '…',
		quad: ' ',
	}),
]);
/** Raised or lowered in a formula: one sign, or what stands in braces. */
const SHIFT = /([\^_])([\s\uFFFF]*)(\{(?:[^{}]|\{[^{}]*\})*\}|[^\s{}\\\uFFFF])/g;

/** A formula by the letters and figures that stand on the page; null where it says more than those. */
function spelled(formula: string): string | null {
	const bare = formula
		.replace(SAID, gone)
		.replace(FRACTION, (all: string, whole = '', over: string, under: string) =>
			instead(all, whole + (FRACTIONS[`${over}/${under}`] ?? `${whole && ' '}${over}/${under}`)),
		)
		.replace(SIGN, (all: string, name: string) => {
			const sign = SIGNS.get(name);
			return sign ? instead(all, sign) : all;
		})
		.replace(/\\([%#&$])/g, (_, sign: string) => GONE + sign)
		.replace(/\\[,;:! ]|~/g, (all) => instead(all, ' '))
		.replace(
			SHIFT,
			(_, way: string, between: string, inside: string) =>
				gone(way + between) + shifted(inside.replace(/[{}\s]/g, GONE), way === '^'),
		)
		.replace(/[{}]/g, GONE)
		.replace(/^[\s\uFFFF]+|[\s\uFFFF]+$/g, gone);
	return /[\\^_]/.test(bare) ? null : bare;
}

function withoutFormulas(text: string): string {
	return text.replace(
		FORMULA,
		(
			all: string,
			before = '',
			marks = '\\(',
			dollars: string | undefined,
			brackets: string | undefined,
			after = '',
			at: number,
		): string => {
			const inside = (dollars ?? brackets)!;
			const said = IS_FORMULA.test(inside) || brackets ? spelled(inside) : null;
			if (said === null) return all;
			// What is raised belongs to the word before it. A fraction does not: "7 3/16" is no "73/16".
			const isRaised = /^[\s{}\uFFFF]*\^/.test(inside);
			const isApart =
				/^\uFFFF*\d+\//.test(said) && /\d\uFFFF*$/.test(text.slice(Math.max(0, at - 40), at));
			return (
				(isRaised ? gone(before) : before) +
				(isApart ? instead(marks, ' ') : gone(marks)) +
				said +
				gone(marks) +
				gone(after)
			);
		},
	);
}

/** A formula on lines of its own, and half the marks of one: while more may come, those at the end of a line. */
const APART = /^([^\S\n]*)\$\$([\s\S]*?)\$\$(?=[^\S\n]*$)/gm;
const HALF_APART = /\$\$/g;
const HALF_SO_FAR = /(?=\$)(?<=\S[^\S\n]*)\$\$(?=[^\S\n]*\n)/g;

/** A table that is written as a formula. Both marks are as long as those of a `tabular`. */
const ARRAY = /\$\$\\begin\{array\}([\s\S]*?)(?:\\end\{array\}\$\$|$(?![\s\S]))/g;
/** What of it is written as in any formula: a word in braces, and what is raised or lowered. */
const IN_CELL = /\\(?:text|mathrm|mathbf)\s*\{[^{}]*\}|[\^_]\s*\{[^{}]*\}/g;
/** A letter that is written by its name once too often: `&amp;lt;`. */
const TWICE = /&amp;(?=(?:lt|gt|amp|quot|apos|nbsp|#\d+);)/gi;

/** Slanted and strong at once, and slanted, by asterisks; those of a figure or a note stand on the page. */
const BOTH =
	/(?=\*)(?<![\p{L}\p{N}*]\uFFFF*)\*{3}(?=[^\s*])([^*\n]*?[^\s*])\*{3}(?!\uFFFF*[\p{L}\p{N}*])/gu;
const SLANTED =
	/(?=\*)(?<![\p{L}\p{N}*]\uFFFF*)\*(?=[^\s*])((?:[^*\n]|\*\*(?=\S)[^*\n]*?\*\*)*?[^\s*])\*(?!\uFFFF*[\p{L}\p{N}*])/gu;
/** What Markdown writes behind a `\`, besides what `marks.ts` knows; and a line's end by one. */
const ESCAPED = /\\([.!+`-])|(?<!\\)\\(?=\n)/g;

/** The beginning of a mark, at the end of a text that is still being written. */
const BEGUN = [
	/<\/?(?:[a-z][^<>\n]*)?$/i,
	/<[|｜][^<>\n]*$/,
	/&(?:#x?[\da-f]*|[a-z]{0,6})$/i,
	/!(?:\[[^\]\n]*(?:\](?:\([^()\n]*)?)?)?$/,
	/(?<=^|\n)[^\S\n]*(?:#{1,6}|`{1,2})[^\S\n]*$/,
	/(?<![\p{L}\p{N}*])\*{1,3}(?=[^\s*][^*\n]{0,40}$)/u,
];
/** That of a formula, once those that are whole are gone: a sign of dollars that ends one begins none. */
const FORMULA_BEGUN =
	/(?<![^\S\n])[^\S\n]*(?:(?=\$)(?<!\$[^$\n]{1,200})\$\$?|\\\()[^\S\n]*(?:\{[^{}$\n]*(?:\}[^\S\n]*)?)?(?:[\^_][^$\n]{0,30})?$/;

/** The items of lists, each with its number or a dash. */
function withItems(text: string): string {
	/** Of each list that a place lies in, the number of its last item; null for a list without numbers. */
	const lists: (number | null)[] = [];
	return text.replace(
		LIST,
		(
			tag: string,
			closes?: string,
			kind?: string,
			marks?: string,
			...[at]: [number, ...unknown[]]
		) => {
			if (kind) {
				const start = Number(/\bstart\s*=\s*["']?(\d+)/i.exec(marks!)?.[1] ?? 1);
				if (closes) lists.pop();
				else lists.push(kind.toLowerCase() === 'ol' ? start - 1 : null);
				return instead(tag, '\n\n');
			}
			// Some write the number, or the dash, themselves.
			if (/^\s*(?:[-–•*]\s|\d+[.)]\s)/.test(text.slice(at + tag.length, at + tag.length + 12)))
				return instead(tag, '\n');
			const last = lists.at(-1);
			if (last === undefined || last === null) return instead(tag, '\n- ');
			lists[lists.length - 1] = last + 1;
			return instead(tag, `${last + 1 < 10 ? '\n' : ''}${last + 1}. `);
		},
	);
}

/** The text of a model by the marks of the page readers. `isOpen`: it is still being written. */
export function inOurMarks(text: string, isOpen: boolean): Body {
	let bare = text
		.replace(TOKEN, gone)
		.replace(HIDDEN, gone)
		.replace(TWICE, (all) => instead(all, '&'));
	if (isOpen) for (const begun of BEGUN) bare = bare.replace(begun, gone);
	bare = withItems(
		bare
			.replace(FENCE, gone)
			.replace(DIVIDER, gone)
			.replace(PICTURE, gone)
			.replace(LINK, (all: string, inside: string) => only(all, inside, 1))
			.replace(MATH_TAG, (all: string, closes: string) =>
				closes ? gone(all.slice(2)) + '\\)' : instead(all, '\\('),
			),
	)
		.replace(HEADING, (tag: string, level: string) =>
			instead(tag, level === '1' ? '\n# ' : '\n## '),
		)
		.replace(ITEM_END, (tag) => instead(tag, '\n'))
		.replace(PART, (tag) => instead(tag, '\n\n'))
		.replace(INLINE, gone)
		.replace(
			ARRAY,
			(all: string, inside: string) =>
				`\\begin{tabular}${inside.replace(IN_CELL, (it) => spelled(it) ?? it)}${all.endsWith('}$$') ? '\\end{tabular}' : ''}`,
		);
	bare = withoutFormulas(bare);
	if (isOpen) bare = bare.replace(FORMULA_BEGUN, gone);
	bare = bare
		.replace(APART, (_, before: string, inside: string) => `${before}\\[${inside}\\]`)
		.replace(isOpen ? HALF_SO_FAR : HALF_APART, gone)
		.replace(BOTH, (all: string, inside: string) => only(all, inside, 3))
		.replace(SLANTED, (all: string, inside: string) => only(all, inside, 1))
		.replace(ESCAPED, (all: string, sign = '') => sign.padStart(all.length, GONE));
	return left(bare);
}
