/**
 * An answer that is only the text of a page, in Markdown or HTML: its blocks by its headings, its tables, its lists and
 * its empty lines. Where they stand on the page nobody knows.
 */
import type { Body, Found } from './found.ts';
import { inOurMarks } from './markdown.ts';

/** What the model thought before it answered, where the server does not keep that apart. */
const THOUGHT = /^[\s\S]*?<\/think(?:ing)?>/;
const THINKS = /^\s*<think/;
/** What some say of a page before its text, a line for each thing. */
const FRONT = /^\s*---[^\S\n]*\n(?:[\w-]+[^\S\n]*:.*\n)+---[^\S\n]*(?:\n|$)/;
const FRONT_BEGUN = /^\s*---[^\S\n]*\n(?:[\w-]+[^\S\n]*:.*\n)*(?:[\w-]*(?:[^\S\n]*:.*)?|-{1,3})$/;
/**
 * A beginning that may turn out to be a mark, or the header of a block (`headed.ts`): one that starts with a sign or is
 * a lone word, as long as nothing else has followed.
 */
const MAY_BE_MARK = /^\s*(?:`{3}\w*\s+)?(?:[<[{!`-][^\n]{0,100}|[a-z_]{1,20}(?:\[[\d\s,[\]]*)?)$/;

/** Where the text of the page begins. */
function startOf(answer: string): number {
	const thought = THOUGHT.exec(answer)?.[0].length ?? 0;
	return thought + (FRONT.exec(answer.slice(thought))?.[0].length ?? 0);
}

/** Tables and formulas with their marks, whatever lines are in them. */
const WHOLE =
	/<table\b[\s\S]*?(?:<\/table\s*>|$(?![\s\S]))|\\begin\{tabular\}[\s\S]*?(?:\\end\{tabular\}|$(?![\s\S]))|^[^\S\n]*(?:\$\$[\s\S]*?(?:\$\$|$(?![\s\S]))|\\\[[\s\S]*?(?:\\\]|$(?![\s\S])))/gim;
const IS_TABLE = /^(?:<table|\\begin)/i;
const HEADING = /^[^\S\n]*(#{1,6})[^\S\n]+\S/;
const ROW = /^[^\S\n]*\|/;
const ITEM = /^[^\S\n]*(?:[-*+•]|\d{1,3}[.)])[^\S\n]+\S/;
/** The beginning of one: until its text comes nobody knows whether the list goes on with it. */
const ITEM_BEGUN = /(?<=\n)[^\S\n]*(?:[-*+•]|\d{1,3}[.)]?)[^\S\n]*$/;

interface Part {
	cls: string;
	from: number;
	to: number;
}

function partsOf(text: string): Part[] {
	const parts: Part[] = [];
	/** The class of the last part, while its next line may still belong to it. */
	let goesOn: string | null = null;
	/** The items of each list. */
	const items = new Map<Part, number>();
	const add = (cls: string, from: number, to: number, isWhole = false): void => {
		if (goesOn === cls && !isWhole) parts.at(-1)!.to = to;
		else parts.push({ cls, from, to });
		goesOn = cls;
	};
	const addLines = (from: number, to: number): void => {
		for (const line of text.slice(from, to).split('\n')) {
			const end = from + line.length;
			const heading = HEADING.exec(line)?.[1];
			if (line.trim() === '') goesOn = null;
			else if (heading) {
				const isTitle = heading === '#' && !parts.some(({ cls }) => cls === 'Title');
				add(isTitle ? 'Title' : 'Section-header', from, end, true);
			} else if (ROW.test(line)) add('Table', from, end);
			else if (ITEM.test(line)) {
				// There may be an empty line between two items.
				if (parts.at(-1)?.cls === 'List-item') goesOn = 'List-item';
				add('List-item', from, end);
				const list = parts.at(-1)!;
				items.set(list, (items.get(list) ?? 0) + 1);
			} else add(goesOn === 'List-item' ? goesOn : 'Text', from, end);
			from = end + 1;
		}
	};
	let from = 0;
	for (const { 0: whole, index } of text.matchAll(WHOLE)) {
		addLines(from, index);
		from = index + whole.length;
		add(IS_TABLE.test(whole) ? 'Table' : 'Formula', index, from, true);
	}
	addLines(from, text.length);
	// "21. Om": what looks like one item alone is a number, or a heading, or a dash on the page.
	return parts.map((part) => (items.get(part) === 1 ? { ...part, cls: 'Text' } : part));
}

/** `isOpen`: the model is still writing, or did not end. */
export function plainBlocks(answer: string, isOpen: boolean): Found[] {
	const start = startOf(answer);
	const written = answer.slice(start);
	if (isOpen && [THINKS, FRONT_BEGUN, MAY_BE_MARK].some((begun) => begun.test(written))) return [];
	const { text: all, placeOf } = inOurMarks(written, isOpen);
	const text = isOpen ? all.replace(ITEM_BEGUN, '') : all;
	const parts = partsOf(text);
	return parts.map(({ cls, from, to }, i): Found => {
		const body: Body = {
			text: text.slice(from, to),
			placeOf: (at) => start + placeOf(from + at),
		};
		return { cls, box: null, isOpen: isOpen && i === parts.length - 1, body };
	});
}
