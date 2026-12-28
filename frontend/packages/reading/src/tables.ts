/**
 * Tables as models write them, by their rows and cells:
 *
 * - LaTeX's `tabular`, which the page readers write: `&` between the cells of a row and `\\` at its end;
 * - HTML, with merged cells;
 * - OTSL, a token before every cell (`<fcel>`, `<ecel>`, …) and `<nl>` at a row's end;
 * - Markdown, `|` around every cell and a row of dashes under the first one;
 * - JSON, a list for each row (`json.ts`), with a sign of ours before each cell.
 *
 * A cell that is merged over several stands at the first of them, and the others are empty.
 */
import { gone } from './marks.ts';

/** From where to where something stands in a text. */
export type Part = readonly [from: number, to: number];

/** A row of a table by its cells, null for one that another reaches over; or the lines beside a table. */
export type Piece = { row: readonly (Part | null)[] } | { lines: Part };

export interface Tables {
	/** The text without the marks of its tables, as long as it was. */
	bare: string;
	pieces: Piece[];
}

type Read = (table: string) => { bare: string; rows: (Part | null)[][] };

/** Before the first cell of a row and before each other one: signs that no model can write in JSON, and no page has. */
export const NEW_ROW = '\u001E';
export const NEW_CELL = '\u001F';
/** Its rows are all in one line. */
const SEPARATED = new RegExp(`(${NEW_ROW})([^\\n]*)`, 'g');

const BRACES = String.raw`\{(?:[^{}]|\{[^{}]*\})*\}`;
/** The mark at a table's end. Some name the columns behind it once more. */
const ENDED = String.raw`\\end\{?(?:tabular)+\}?(?:\{[clr|]*\})?`;
/** A table with its marks, one that is still being written included. */
const TABULAR = new RegExp(
	String.raw`(\\begin\{tabular\}(?:${BRACES}|\{[^{}\n]*$)?)([\s\S]*?)(?:(?:${ENDED}\s*)+|$)`,
	'g',
);
/** Behind a table's end stand more of its rows: in a wide one a reader ends it too early, and writes on. */
const GOES_ON = /&/;
const HTML = /(<table\b[^>]*>?)([\s\S]*?)(?:<\/table\s*>|$)/gi;
const OTSL = /<([felux]cel|ched|rhed|srow)>/g;
const PIPED = /()(^[^\S\n]*\|.*\n[^\S\n]*\|[ \t:|-]*-[ \t:|-]*(?:\n[^\S\n]*\|.*)*)/gm;

/**
 * What shows nothing in a table: the rules between its rows, a beginning or an end that stands among them, as where a
 * model loses its place in a wide one, and a blank, `\ `.
 */
const NOTHING = new RegExp(
	[
		String.raw`\\(?:hline|toprule|midrule|bottomrule)\b`,
		String.raw`\\c(?:line|midrule)${BRACES}`,
		String.raw`\\begin\{tabular\}(?:\[[a-z]\])?(?:${BRACES})?`,
		ENDED,
		String.raw`(?<!\\)\\(?=[^\S\n])`,
	].join('|'),
	'g',
);
/** More cells than this no row has on paper: in one that goes on the model has lost its place. */
export const MOST_CELLS = 100;
/** Over how many columns a cell reaches. */
const WIDE = /^\s*(?:\\multirow\{[^{}]*\}\{[^{}]*\}\{\s*)?\\multicolumn\{(\d+)\}/;

const isBlank = (text: string): boolean => text.trim() === '';

/** What stands in braces, up to three in one another; one that is not closed in its line is a letter like others. */
const GROUP = [1, 2].reduce(
	(inside) => String.raw`\{(?:[^{}\n\\]|\\.|${inside})*\}`,
	String.raw`\{(?:[^{}\n\\]|\\.)*\}`,
);
const END = new RegExp(String.raw`\\\\|${GROUP}|\\[\s\S]|[&\n]`, 'g');

/** Where the cells, the rows and the lines of a `tabular` end; a `&` or `\\\\` inside braces ends nothing. */
const endsOf = (table: string): { mark: string; at: number }[] => [
	...Array.from(table.matchAll(END), ({ 0: mark, index: at }) => ({ mark, at })).filter(
		({ mark }) => ['&', '\\\\', '\n'].includes(mark),
	),
	{ mark: '', at: table.length },
];

/** The number that is most often in a list, the smallest of several; 0 for an empty one. */
function most(numbers: readonly number[]): number {
	const times = [...Map.groupBy(numbers, (n) => n)].toSorted(
		([a, one], [b, other]) => other.length - one.length || a - b,
	);
	return times[0]?.[0] ?? 0;
}

/**
 * A row ends at `\\`, wherever its lines do: a long cell runs on in the next one. Only where the next line has the
 * cells of a row of its own was the end forgotten, and in a table that has no `\\` at all every line is a row.
 */
const tabular: Read = (table) => {
	const bare = table.replace(NOTHING, (mark) => ' '.repeat(mark.length));
	const rows: { cells: [number, number][]; open: boolean }[] = [];
	/** The pieces that lines and row ends divide the table into, and how many cells each whole row has. */
	const pieces: { cells: [number, number][]; end: string }[] = [];
	const widths: number[] = [];
	let cells: [number, number][] = [];
	let [from, first, width] = [0, 0, 1];
	for (const { mark, at } of endsOf(bare)) {
		cells.push([from, at]);
		from = at + mark.length;
		if (mark === '&') width++;
		else {
			pieces.push({ cells, end: mark });
			cells = [];
		}
		if (mark === '\\\\' || mark === '') {
			if (!isBlank(bare.slice(first, at))) widths.push(width);
			[first, width] = [from, 1];
		}
	}
	const usual = most(widths);
	const ended = pieces.some(({ end }) => end === '\\\\');
	for (const { cells, end } of pieces) {
		if (end === '\n' && isBlank(bare.slice(cells[0]![0], cells.at(-1)![1]))) continue;
		const open = ended && end !== '\\\\';
		const row = rows.at(-1);
		if (row?.open && (cells.length === 1 || row.cells.length + cells.length - 1 <= usual)) {
			row.cells.at(-1)![1] = cells[0]![1];
			row.cells.push(...cells.slice(1));
			row.open = open;
		} else rows.push({ cells, open });
	}
	return {
		bare,
		rows: rows.map(({ cells }) =>
			cells.flatMap((cell) => {
				const wide = Math.min(MOST_CELLS, Number(WIDE.exec(bare.slice(...cell))?.[1] ?? 1));
				return [cell, ...Array<null>(Math.max(0, wide - 1)).fill(null)];
			}),
		),
	};
};

const blank = (mark: string): string => ' '.repeat(mark.length);

/** Without its tags, one that is only begun included; raised and lowered letters keep theirs. */
const withoutTags = (markup: string): string =>
	markup
		.replace(/<br\s*\/?>/gi, blank)
		.replace(/<\/?(?!su[bp]\b)[a-z][^<>]*>|<\/?(?:[a-z]+(?:\s[^<>]*)?)?$/gi, gone);

/** Without the marks of tables that stand in a cell of another one: the cell has their words. */
function withoutInner(text: string): string {
	let isInCell = false;
	/** How many of them are open, one in the other. */
	let inner = 0;
	return text.replace(
		/<(\/?)(table|caption|t(?:head|body|foot|r|d|h))\b[^<>]*>/gi,
		(mark, end: string, tag: string) => {
			const name = tag.toLowerCase();
			if (inner > 0 || (isInCell && name === 'table' && !end)) {
				if (name === 'table') inner += end ? -1 : 1;
				return blank(mark);
			}
			isInCell = !end && (name === 'td' || name === 'th');
			return mark;
		},
	);
}

const CELL = /<t[dh]\b([^<>]*)>([\s\S]*?)(?=<\/t[dh]\s*>|<t[dh]\b|<\/tr\s*>|$)/gi;
const span = (marks: string, name: string): number =>
	Math.max(1, Number(new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, 'i').exec(marks)?.[1] ?? 1));
/** Over how many columns: only as many as a row may have. */
const columnsOf = (marks: string): number => Math.min(MOST_CELLS, span(marks, 'colspan'));

/**
 * The cells of each row where a browser would place them: past those that a cell of an earlier row reaches down to. What
 * stands beside the cells is a line of its own, after their row.
 */
const html: Read = (table) => {
	/** For each column, how many more rows the cell above it reaches down. */
	const reach: number[] = [];
	const starts = Array.from(table.matchAll(/<tr\b[^<>]*>/gi), ({ index }) => index);
	const rows = starts.flatMap((start, i) => {
		const cells: (Part | null)[] = [];
		const beside: Part[] = [];
		let last = start;
		const passCovered = () => {
			for (; reach[cells.length]! > 0; cells.push(null)) reach[cells.length]!--;
		};
		for (const { 0: all, 1: marks, 2: inside, index } of table
			.slice(start, starts[i + 1])
			.matchAll(CELL)) {
			passCovered();
			const down = span(marks!, 'rowspan') - 1;
			const end = start + index + all.length;
			beside.push([last, start + index]);
			last = end;
			for (let i = 0; i < columnsOf(marks!); i++) {
				reach[cells.length] = down;
				cells.push(i === 0 ? [end - inside!.length, end] : null);
			}
		}
		passCovered();
		beside.push([last, starts[i + 1] ?? table.length]);
		return [cells, ...beside.map((part) => [part])];
	});
	return { bare: withoutTags(table), rows: [[[0, starts[0] ?? table.length]], ...rows] };
};

const otsl: Read = (table) => {
	const rows: (Part | null)[][] = [];
	let from = 0;
	for (const row of table.split('<nl>')) {
		const marks = [...row.matchAll(OTSL)];
		// A heading may stand before the first cell.
		const first = marks[0]?.index ?? 0;
		if (!isBlank(row.slice(0, first))) rows.push([[from, from + first]]);
		const cells = marks.map(({ 0: mark, 1: kind, index }, i): Part | null =>
			// The cells of these kinds carry on the one to their left or above them, or are empty.
			/^[elux]cel$/.test(kind!)
				? null
				: [from + index + mark.length, from + (marks[i + 1]?.index ?? row.length)],
		);
		rows.push(cells.length > 0 ? cells : [[from, from + row.length]]);
		from += row.length + '<nl>'.length;
	}
	return { bare: withoutTags(table), rows };
};

/** The row under a table's first one, that says how its columns stand. */
const DASHES = /^[^\S\n]*\|(?:[^\S\n]*:?-{3,}:?[^\S\n]*(?:\||$))+[^\S\n]*$/;

const piped: Read = (table) => {
	const rows: Part[][] = [];
	let from = 0;
	for (const [i, line] of table.split('\n').entries()) {
		const bars = Array.from(line.matchAll(/(?<!\\)\|/g), ({ index }) => from + index);
		const cells = bars.map((bar, k): Part => [bar + 1, bars[k + 1] ?? from + line.length]);
		// Nothing stands behind the last bar, but where the row is still being written.
		if (cells.length > 1 && isBlank(table.slice(...cells.at(-1)!))) cells.pop();
		const isRule = DASHES.test(line) || (i === 1 && /^[ \t:|-]*$/.test(line));
		// A line without a bar stands there by itself.
		if (!isRule) rows.push(cells.length > 0 ? cells : [[from, from + line.length]]);
		from += line.length + 1;
	}
	return { bare: table, rows };
};

const separated: Read = (table) => {
	let from = 0;
	const rows = table.split(NEW_ROW).map((row) =>
		row.split(NEW_CELL).map((cell): Part => {
			const part = [from, from + cell.length] as const;
			from += cell.length + 1;
			return part;
		}),
	);
	return { bare: table, rows };
};

/**
 * The tables that `pattern` finds in a text, each behind the mark it begins with, and the lines around them. `goesOn`:
 * what shows that a table goes on behind its end.
 */
function around(text: string, pattern: RegExp, read: Read, goesOn?: RegExp): Tables {
	const pieces: Piece[] = [];
	let bare = '';
	/** Takes the rows that stand from where `bare` ends up to a place. */
	const rowsTo = (to: number): void => {
		const from = bare.length;
		const table = read(text.slice(from, to));
		pieces.push(
			...table.rows.map((row) => ({
				row: row
					.slice(0, MOST_CELLS)
					.map((cell) => cell && ([cell[0] + from, cell[1] + from] as const)),
			})),
		);
		bare += table.bare;
	};
	const besideTo = (to: number): void => {
		const beside = text.slice(bare.length, to);
		if (bare !== '' && goesOn?.test(beside)) return rowsTo(to);
		pieces.push({ lines: [bare.length, to] });
		bare += beside;
	};
	for (const { 0: all, 1: begin, 2: inside, index } of text.matchAll(pattern)) {
		besideTo(index);
		bare += begin;
		rowsTo(bare.length + inside!.length);
		bare += text.slice(bare.length, index + all.length);
	}
	besideTo(text.length);
	return { bare, pieces };
}

/** A text's tables and the lines around them. `known`: it is a table, whatever it is written in. */
export function tablesIn(text: string, known: boolean): Tables {
	if (text.includes(NEW_ROW)) return around(text, SEPARATED, separated);
	if (text.search(TABULAR) >= 0) return around(text, TABULAR, tabular, GOES_ON);
	if (text.search(HTML) >= 0) return around(withoutInner(text), HTML, html);
	if (text.search(OTSL) >= 0) return around(text, /()([\s\S]+)/g, otsl);
	if (text.search(PIPED) >= 0) return around(text, PIPED, piped);
	if (known) return around(text, /()([\s\S]+)/g, /^\s*\|/.test(text) ? piped : tabular);
	return { bare: text, pieces: [{ lines: [0, text.length] }] };
}
