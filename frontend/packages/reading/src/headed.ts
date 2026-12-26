/**
 * Answers in which each block has a header with what it is and where it stands, and then its text. Every model writes
 * that header in its own way. The ways that are known are those of answers that models gave to real pages, which are not
 * always those that their descriptions show.
 */
import type { Size } from '@ra-atr/document';
import { classOf } from './classes.ts';
import type { Body, Box, Found } from './found.ts';
import { inOurMarks, left } from './markdown.ts';
import { gone, only } from './marks.ts';
import { plainBlocks } from './plain.ts';

interface Header {
	/** What the model calls the block. */
	kind: string;
	/** All of the header, from where to where it stands in the answer. */
	mark: string;
	at: number;
	end: number;
	/** The numbers that say where the block stands: four, or four for each part of it. */
	numbers: number[];
}

/** Where the text of a block ends, and where the block does. */
type Ends = readonly [text: number, block: number];

interface Way {
	/** A header, with its `kind` and its `box`. */
	header: RegExp;
	/** How far its numbers count across a page; unset: they are pixels of the picture. */
	across?: number;
	/** A header that is only begun, at the end of an answer. */
	begun?: RegExp;
	/** Where a block with a mark at its end ends; undefined while that has not come. Unset: at the next header. */
	endOf?: (answer: string, header: Header) => Ends | undefined;
	/** Whether a header is of something inside a block that has not ended. */
	isInside?: (inner: Header, outer: Header) => boolean;
	/** The header is a mark of the text too: a heading's, or a table's. */
	isInText?: boolean;
	/** The text without what only this way of writing has. As long as it was. */
	bare?: (text: string, header?: Header) => string;
	/** What stands between two blocks is no text. */
	isTight?: boolean;
	className?: (header: Header) => string | undefined;
}

const NUMBERS = String.raw`\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?){3}`;

/** `![text](93,70,516,109) The text`: LightOnOCR. */
const LIKE_PICTURES: Way = {
	header: new RegExp(String.raw`^[^\S\n]*!\[(?<kind>[\w +-]+)\]\(\s*(?<box>${NUMBERS})\s*\)`, 'gm'),
	across: 1000,
	begun: /\n[^\S\n]*!(?:\[[^\]\n]*(?:\](?:\([^()\n]*)?)?)?$/,
	// Of a picture it says what it is, and in quotation marks what is written on it.
	bare: (text, header) =>
		header?.kind?.endsWith('image')
			? text.replace(/^(\s*[a-z][a-z ]* ")([^"\n]*)"\s*$/, (all, before: string, inside: string) =>
					only(all, inside, before.length),
				)
			: text,
};

/** `<|ref|>text<|/ref|><|det|>[[90, 138, 834, 192]]<|/det|>`, or without its tokens: DeepSeek-OCR. */
const BY_REFERENCE: Way = {
	header: new RegExp(
		String.raw`^[^\S\n]*(?:<\|ref\|>)?(?<kind>[a-z][a-z_]*)(?:<\|\/ref\|><\|det\|>)?\[(?<box>\[\s*${NUMBERS}\s*\](?:\s*,\s*\[\s*${NUMBERS}\s*\])*)\](?:<\|\/det\|>)?`,
		'gm',
	),
	across: 999,
	begun: /\n[^\S\n]*(?:<\|[^\n]*|[a-z_]{1,20}(?:\[[\d\s,[\]]*)?)$/,
};

/** `<|det|>text [94, 72, 516, 86]<|/det|>The text`: the first Unlimited-OCR. */
const DETECTED: Way = {
	header: new RegExp(
		String.raw`<\|det\|>\s*(?<kind>[a-z][a-z_]*)\s*\[(?<box>\s*${NUMBERS}\s*)\]<\|\/det\|>`,
		'g',
	),
	across: 999,
	begun: /\s*<(?:\|(?:\w{0,3}\|?|det\|>(?:(?!<\|\/det\|>)[^\n])*))?$/,
	bare: (text) => text.replace(/<PAGE>/g, gone),
};

/** `<BLOCK>title<LEVEL1>[91, 140, 836, 194]<FORK>The text`: Unlimited-OCR. */
const FORKED: Way = {
	header: new RegExp(
		String.raw`<BLOCK>(?<kind>\w+)(?:<LEVEL\d+>)?\[\s*(?<box>${NUMBERS})\s*\]<FORK>`,
		'g',
	),
	across: 1000,
	begun: /\s*<(?:BLOCK>(?:(?!<FORK>)[^\n])*|\/?[A-Z]{0,6})$/,
	className: ({ kind, mark }) => (/<LEVEL(?!1>)/.test(mark) ? 'Section-header' : classOf(kind)),
	bare: (text) => text.replace(/<\/?(?:PAGE|MERGE|LEVEL\d+)>/g, gone),
};

/** `<|Text|><|183|><|876|><|867|><|909|><p>The text</p>`: Surya. */
const IN_TOKENS: Way = {
	header: /<\|(?<kind>[A-Za-z][\w-]*)\|>(?<box>(?:<\|\d+\|>){4})/g,
	across: 1000,
	begun: /(?:<\|[^<>|\n]*\|>)*(?:<\|?[^<>|\n]*\|?)?$/,
};

/** `<text><loc_47><loc_71><loc_421><loc_97>The text</text>`: DocTags, of the Docling models. */
const OTSL_MARK = String.raw`(?:[felux]cel|ched|rhed|srow|nl)>`;
const DOCTAGS: Way = {
	header: /<(?<kind>[a-z]\w*)>(?<box>(?:<loc_\d+>){4})/g,
	across: 500,
	begun: new RegExp(String.raw`\s*<(?!${OTSL_MARK})[a-z]\w*(?:>(?:<loc_\d+>)*(?:<\w*)?)?$`),
	isInside: (inner, outer) =>
		/^(?:caption|footnote)$/.test(inner.kind) &&
		/^(?:otsl|picture|chart|code|formula)$/.test(outer.kind),
	bare: (text) =>
		text
			.replace(/<\/caption>/g, (mark) => `\n${gone(mark.slice(1))}`)
			.replace(new RegExp(String.raw`</?(?!${OTSL_MARK})[a-z_]\w*>`, 'g'), gone),
};

const TAGS_INSIDE = /^(?:img|table|thead|tbody|tr|t[dh]|caption|li|span|[abiu]|em|strong|su[bp])$/i;
const tagOf = ({ mark }: Header): string => /^<([a-z]\w*)/i.exec(mark)![1]!;

/** `<div data-bbox="89 252 915 293" data-label="Text"><p>The text</p></div>`: Chandra, and others that are asked for it. */
const HTML: Way = {
	header: /<(?<kind>[a-z][a-z0-9]*)\b(?=[^<>]*\sdata-bbox\s*=\s*["'](?<box>[^"'<>]*)["'])[^<>]*>/gi,
	across: 1000,
	endOf(answer, header) {
		const tag = tagOf(header);
		if (/^(?:img|hr|br)$/i.test(tag)) return [header.end, header.end];
		const marks = new RegExp(String.raw`<(/?)${tag}\b[^<>]*>`, 'gi');
		marks.lastIndex = header.end;
		for (let depth = 1, mark; (mark = marks.exec(answer));) {
			depth += mark[1] ? -1 : 1;
			if (depth === 0) return [marks.lastIndex, marks.lastIndex];
		}
		return undefined;
	},
	isInside: (inner) => TAGS_INSIDE.test(tagOf(inner)),
	isInText: true,
	className({ kind, mark }) {
		const [label, group] = ['data-label', 'class'].map(
			(name) => new RegExp(String.raw`\s${name}\s*=\s*["']([^"']*)`, 'i').exec(mark)?.[1],
		);
		return (label && (classOf(label) ?? label)) || classOf(group ?? '') || classOf(kind) || 'Text';
	},
};

const ESCAPES: Readonly<Record<string, string>> = { n: '\n', t: '\t', r: ' ', b: ' ', f: ' ' };

/** `{"bbox": [139, 144, 721, 171], "category": "Text", "text": "The text"}`: dots.ocr. */
const JSON_LIST: Way = {
	header: new RegExp(
		String.raw`\{\s*"bbox"\s*:\s*\[\s*(?<box>${NUMBERS})\s*\]\s*,\s*"category"\s*:\s*"(?<kind>[^"\n]*)"\s*(?:,\s*"text"\s*:\s*"|\})`,
		'g',
	),
	endOf(answer, { mark, end }) {
		if (mark.endsWith('}')) return [end, end];
		const text = /(?:[^"\\]|\\[\s\S])*"/y;
		text.lastIndex = end;
		return text.test(answer) ? [text.lastIndex - 1, text.lastIndex] : undefined;
	},
	bare: (text) =>
		text
			.replace(/\\(?:u([\da-f]{4})|([^u]))/gi, (all: string, code?: string, sign?: string) =>
				(code ? String.fromCharCode(Number.parseInt(code, 16)) : (ESCAPES[sign!] ?? sign!)).concat(
					gone(all.slice(1)),
				),
			)
			.replace(/\\(?:u[\da-f]{0,3})?$/i, gone),
	isTight: true,
};

const WAYS: readonly Way[] = [
	LIKE_PICTURES,
	BY_REFERENCE,
	DETECTED,
	FORKED,
	IN_TOKENS,
	DOCTAGS,
	JSON_LIST,
	HTML,
];

/** Pages with nothing on them. */
const EMPTY = /^blank[-_ ]?page$/i;
const HEADING = /^\s*(#{1,6})\s/;

function headerOf({ 0: mark, index: at, groups }: RegExpExecArray): Header {
	const { kind, box } = groups as { kind: string; box: string };
	const numbers = box.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
	return { kind, mark, at, end: at + mark.length, numbers };
}

/** The box around all that the numbers say; null for too few of them, or for pixels of a picture that is not known. */
function boxOf(numbers: readonly number[], across?: number, size?: Size): Box | null {
	const of = across ? { width: across, height: across } : size;
	if (numbers.length < 4 || !of) return null;
	const [x, y] = [0, 1].map((side) => numbers.filter((_, i) => i % 2 === side)) as [
		number[],
		number[],
	];
	const share = (value: number, all: number) => Math.min(1, Math.max(0, value / all));
	return [
		share(Math.min(...x), of.width),
		share(Math.min(...y), of.height),
		share(Math.max(...x), of.width),
		share(Math.max(...y), of.height),
	];
}

/**
 * The blocks of an answer with headers; null for one that has none. `isOpen`: the model is still writing, or did not end.
 * `size`: that of the picture which it was given.
 */
export function headedBlocks(answer: string, isOpen: boolean, size?: Size): Found[] | null {
	const way = WAYS.find(({ header }) => answer.search(header) >= 0);
	if (!way) return null;
	const { across, begun, endOf, isInside, isInText, bare = (text) => text, isTight } = way;
	const headers = Array.from(answer.matchAll(way.header), headerOf);
	const start = isOpen && begun ? answer.search(begun) : -1;
	/** Where the last block ends as far as it is written: before a header that is only begun. */
	const end = start < 0 ? answer.length : start;
	const blocks: Found[] = [];
	/** How much of the answer the blocks have. */
	let taken = 0;

	const bodyOf = (header: Header, to: number, goesOn: boolean): Body => {
		const from = isInText ? header.at : header.end;
		const own = left(bare(answer.slice(from, to), header), (at) => from + at);
		const { text, placeOf } = inOurMarks(own.text, goesOn);
		return { text, placeOf: (at) => own.placeOf(placeOf(at)) };
	};
	const addBeside = (to: number, goesOn: boolean): void => {
		if (isTight) return;
		const from = taken;
		for (const block of plainBlocks(bare(answer.slice(from, to)), goesOn)) {
			const { text, placeOf } = block.body;
			blocks.push({ ...block, body: { text, placeOf: (at) => from + placeOf(at) } });
		}
	};

	for (const [i, header] of headers.entries()) {
		if (header.at < taken) continue;
		addBeside(header.at, false);
		const ends = endOf?.(answer, header);
		const next = headers.slice(i + 1).find((other) => !isInside?.(other, header));
		const [textEnd, blockEnd] = ends ?? [next?.at ?? end, next?.at ?? Infinity];
		taken = blockEnd;
		const goesOn = isOpen && !ends && !next;
		const body = bodyOf(header, Math.max(textEnd, header.end), goesOn);
		let cls = (way.className ?? (({ kind }) => classOf(kind)))(header) ?? header.kind;
		if (EMPTY.test(cls)) continue;
		// Some call every heading a title, and others none: how large it is says its mark.
		const heading = /^(?:Title|Section-header)$/.test(cls) && HEADING.exec(body.text)?.[1];
		if (heading && heading !== '#') cls = 'Section-header';
		else if (heading && !blocks.some((block) => block.cls === 'Title')) cls = 'Title';
		blocks.push({
			cls,
			box: boxOf(header.numbers, across, size),
			isOpen: goesOn,
			body,
		});
	}
	addBeside(end, isOpen);
	return blocks;
}
