/**
 * Answers in JSON, with an object for each region of the page: what the app asks a model of any maker for (`regions.ts`),
 * and what dots.ocr writes by itself.
 *
 * - `{"regions": [{"kind": "Text", "box": [100, 200, 900, 400], "lines": ["A line", "the next"]}]}`, and in place of the
 *   lines `"rows": [["År", "Summa"], ["1734", "12"]]` for a table;
 * - `[{"bbox": [139, 144, 721, 171], "category": "Text", "text": "A line\nthe next"}]`, in pixels of the picture.
 *
 * `JSON.parse` takes neither an answer that is still being written nor one with a fault in it. And not every server holds a
 * model to the form: the keys may come in any order, with others among them. So an answer is gone through sign by sign.
 */
import type { Size } from '@ra-atr/document';
import { asHeading, classOf } from './classes.ts';
import { type Body, boxOf, type Found } from './found.ts';
import { inOurMarks, left } from './markdown.ts';
import { GONE, gone } from './marks.ts';
import { NEW_CELL, NEW_ROW } from './tables.ts';

/** From where to where a text stands in the answer, without its quotation marks. */
type Span = readonly [from: number, to: number];

/** The text of a region: its lines, each in a row of its own, or the rows of a table by their cells. */
export interface Text {
	isTable: boolean;
	rows: Span[][];
	/** The model has ended it. */
	isWhole: boolean;
}

export interface Region extends Text {
	kind: string;
	/** What it says of its place: four numbers, if all is well. */
	numbers: number[];
	/** They are pixels of the picture, not thousandths of it. */
	isInPixels: boolean;
}

/** A text with its quotation marks, the last one missing while it is written; a sign; or a figure or a word. */
const TOKEN = /"((?:[^"\\]|\\[\s\S])*)("|\\?$)|[{}[\],:]|[^\s"{}[\],:]+/g;
/** Where an object begins. */
const OBJECT = /\{\s*"/;
/** Where one of a region does. A text or a list before it that was never ended does not reach any further. */
const BEGINS = /\{\s*"(?:kind|category|b?box(?:_2d)?|lines|rows|text)"\s*:/g;
const IS_PLACE = /^b?box(?:_2d)?$/;
const IS_TEXT = /^(?:lines|rows|text)$/;
/** `null`, also while it is written. */
const IS_NOTHING = /^n(?:u|ull?)?$/;

/** An object of an answer, as far as it has been gone through: a region, if it has what one has. */
class Gathered {
	hasEnded = false;
	#kind: string | undefined;
	#numbers: number[] | undefined;
	#isInPixels = false;
	/** More than one where a model gives a table its lines as well. */
	readonly #texts: Text[] = [];
	/** The key whose value is being written, and the last text, which is a key if a colon follows. */
	#key = '';
	#said = '';
	/** How many lists inside the object have begun and not ended. */
	#depth = 0;

	/** The text that is being written. */
	get #text(): Text | undefined {
		return IS_TEXT.test(this.#key) ? this.#texts.at(-1) : undefined;
	}

	beginList(): void {
		this.#depth++;
		if (this.#depth === 2 && this.#text?.isTable) this.#text.rows.push([]);
	}

	endList(): void {
		this.#depth = Math.max(0, this.#depth - 1);
		if (this.#depth === 0 && this.#text) this.#text.isWhole = true;
	}

	/** At a colon. */
	beginValue(): void {
		if (this.#depth > 0) return;
		const key = this.#said;
		this.#key = key;
		if (key === 'category') this.#isInPixels = true;
		if (IS_PLACE.test(key)) this.#numbers = [];
		if (IS_TEXT.test(key)) this.#texts.push({ isTable: key === 'rows', rows: [], isWhole: false });
	}

	/** At a comma. */
	endValue(): void {
		if (this.#depth === 0) this.#key = '';
	}

	/** A text, or a figure without quotation marks, that stands at `at`. `hasEnded`: it has its last quotation mark. */
	add(said: string, at: number, isQuoted: boolean, hasEnded: boolean): void {
		// It is the next key where the comma before it was forgotten.
		if (this.#depth === 0) this.#said = said;
		const [key, text] = [this.#key, this.#text];
		if (key === 'kind' || key === 'category') this.#kind ??= isQuoted ? plain(said) : '';
		else if (IS_PLACE.test(key)) {
			const number = Number.parseFloat(said);
			if (Number.isFinite(number)) this.#numbers!.push(number);
		} else if (text && !text.isWhole) {
			const length = !isQuoted && IS_NOTHING.test(said) ? 0 : said.length;
			const span = [at, at + length] as const;
			// A row that is no list has one cell. And a text that is none may be missing.
			if (text.isTable && this.#depth > 1) text.rows.at(-1)!.push(span);
			else if (this.#depth > 0 || length > 0) text.rows.push([span]);
			if (this.#depth === 0) text.isWhole = hasEnded;
		}
	}

	get region(): Region | null {
		const [kind, numbers] = [this.#kind, this.#numbers];
		if (kind === undefined && !numbers) return null;
		const written = this.#texts.filter(({ rows }) => rows.length > 0);
		const text =
			written.find(({ isTable }) => isTable) ??
			written[0] ??
			this.#texts.at(-1) ??
			// Of a picture some say only where it stands.
			(kind && numbers && this.hasEnded ? { isTable: false, rows: [], isWhole: true } : null);
		return (
			text && { ...text, kind: kind ?? '', numbers: numbers ?? [], isInPixels: this.#isInPixels }
		);
	}
}

/** The regions that begin in a part of an answer, in the order in which they do. */
function regionsBetween(answer: string, from: number, to: number): Region[] {
	const all: Gathered[] = [];
	/** Those that have not ended, the innermost last. */
	const open: Gathered[] = [];
	for (const { 0: sign, 1: inside, 2: end, index } of answer.slice(from, to).matchAll(TOKEN)) {
		if (sign === '{') {
			const object = new Gathered();
			all.push(object);
			open.push(object);
			continue;
		}
		const object = open.at(-1);
		if (!object) continue;
		if (inside !== undefined) object.add(inside, from + index + 1, true, end === '"');
		else if (sign === '}') open.pop()!.hasEnded = true;
		else if (sign === '[') object.beginList();
		else if (sign === ']') object.endList();
		else if (sign === ':') object.beginValue();
		else if (sign === ',') object.endValue();
		else object.add(sign, from + index, false, true);
	}
	return all.flatMap(({ region }) => region ?? []);
}

/** The regions of an answer, the last one as far as it is written; none for one in another form. */
export function regionsIn(answer: string): Region[] {
	const first = answer.search(OBJECT);
	if (first < 0) return [];
	const starts = Array.from(answer.matchAll(BEGINS), ({ index }) => index);
	return [first, ...starts].flatMap((from, i) =>
		regionsBetween(answer, from, starts[i] ?? answer.length),
	);
}

const ESCAPES: Readonly<Record<string, string>> = { n: '\n', t: '\t', r: ' ', b: ' ', f: ' ' };

/** What stands between two quotation marks, by the letters that it is written for. As long as it was. */
const unescaped = (text: string): string =>
	text
		.replace(/\\(?:u([\da-f]{4})|([^u]))/gi, (all: string, code?: string, sign?: string) => {
			const letter = code ? String.fromCharCode(Number.parseInt(code, 16)) : ESCAPES[sign!];
			// Of the signs under the blank a page has none.
			const said = letter && letter < ' ' && letter !== '\n' ? ' ' : (letter ?? sign!);
			return said + gone(all.slice(1));
		})
		.replace(/\\(?:u[\da-f]{0,3})?$/i, gone);

const plain = (text: string): string => unescaped(text).replaceAll(GONE, '');

/** A region's text as it is written, line by line. */
export const linesOf = (answer: string, { rows }: Text): string[] =>
	rows.flat().map((span) => plain(answer.slice(...span)));

/** What a region's text says, with the marks that tell a table. `isOpen`: the model still writes it. */
function bodyOf(answer: string, { isTable, rows }: Text, isOpen: boolean): Body {
	let text = '';
	const places: number[] = [];
	const add = (said: string, placeOf: (at: number) => number): void => {
		for (let i = 0; i < said.length; i++) places.push(placeOf(i));
		text += said;
	};
	const textAt = ([from, to]: Span): Body =>
		left(unescaped(answer.slice(from, to)), (at) => from + at);
	if (!isTable) {
		for (const [i, span] of rows.flat().entries()) {
			// Behind a `\` that ends a line stands a blank: in Markdown it would be a mark.
			if (i > 0) add(text.endsWith('\\') ? ' \n' : '\n', () => span[0]);
			const { text: said, placeOf } = textAt(span);
			add(said, placeOf);
		}
		const { text: bare, placeOf } = inOurMarks(text, isOpen);
		return { text: bare, placeOf: (at) => places[placeOf(at)]! };
	}
	const last = rows.at(-1)?.at(-1);
	for (const row of rows) {
		for (const [c, span] of row.entries()) {
			const sign = c === 0 ? NEW_ROW : NEW_CELL;
			const { text: said, placeOf } = textAt(span);
			// Each cell by itself: an asterisk in one has nothing to do with that in the next. Behind the sign, dashes are
			// none that divide a page.
			const bare = inOurMarks(sign + said, isOpen && span === last);
			add(bare.text.replaceAll('\n', ' '), (at) =>
				at === 0 ? span[0] : placeOf(bare.placeOf(at) - 1),
			);
		}
	}
	return { text, placeOf: (at) => places[at]! };
}

/**
 * A small model may write shares of the page where it is asked to count to a thousand. Where it can write nothing but
 * whole numbers, only zeros and ones are left of them, and nobody knows any more where the region stands.
 */
function inThousandths(numbers: readonly number[]): readonly number[] {
	if (numbers.some((number) => number > 1)) return numbers;
	return numbers.every(Number.isInteger) ? [] : numbers.map((share) => share * 1000);
}

/** A page with nothing on it. */
const NO_REGIONS = /^\s*(?:`{3}\w*\s*)?\{\s*"regions"\s*:\s*\[\s*\]/;
/** An answer before its first text comes: nothing of it is one. What goes on for longer without any is something else. */
const BEGUN =
	/^\s*(?:`{3}\w*\s*)?[[{][[{\s]*(?:"(?:\w{0,8}|(?:regions|kind|category|b?box(?:_2d)?)"[^]{0,300}))?$/;

/**
 * The blocks of an answer in JSON; null for another one. `isOpen`: the model is still writing, or did not end. `size`:
 * that of the picture which it was given.
 */
export function jsonBlocks(answer: string, isOpen: boolean, size?: Size): Found[] | null {
	const regions = regionsIn(answer);
	if (regions.length === 0)
		return NO_REGIONS.test(answer) || (isOpen && BEGUN.test(answer)) ? [] : null;
	const blocks: Found[] = [];
	for (const [i, region] of regions.entries()) {
		const { kind, isTable, isWhole, numbers, isInPixels } = region;
		const goesOn = isOpen && !isWhole && i === regions.length - 1;
		const body = bodyOf(answer, region, goesOn);
		const cls = isTable ? 'Table' : (classOf(kind) ?? (kind || 'Text'));
		blocks.push({
			cls: asHeading(cls, body.text, blocks),
			box: boxOf(isInPixels ? numbers : inThousandths(numbers), isInPixels ? size : 1000),
			isOpen: goesOn,
			body,
		});
	}
	return blocks;
}
