/**
 * Pages as a Word file: headings that are Word's own, paragraphs whose lines end where they do on the page, and tables.
 *
 * What Word does that the standard does not say is taken from Microsoft's notes on it
 * (https://learn.microsoft.com/openspecs/office_standards/ms-oi29500/).
 */
import { blockRows, classKey, modelsOf, writtenBlocks, type WrittenBlock } from '../blocks.ts';
import { pageName, plainName, type Page } from '../page.ts';
import { officeFile, WORD } from './office.ts';
import { escapeXml } from '../xml.ts';

/** A style that a paragraph can have besides the headings; without one it is plain text. */
type TextStyle = 'ListParagraph' | 'Caption' | 'Small' | 'Code';

/** What a page has in the file, one below the other. */
export type DocumentPart =
	| { kind: 'heading'; level: 1 | 2 | 3; text: string }
	| { kind: 'text'; style?: TextStyle; lines: string[] }
	| { kind: 'table'; rows: string[][] };

/** Lengths are in twentieths of a point, 567 to the centimetre. */
const A4 = { width: 11_906, height: 16_838 };
const MARGIN = 1_134;
const roomOn = (isLying: boolean): number => (isLying ? A4.height : A4.width) - 2 * MARGIN;

/** Word takes a file for a broken one if a row of a table in it has more cells than this. */
const MOST_COLUMNS = 63;

const STYLES: ReadonlyMap<string, TextStyle> = new Map([
	['list-item', 'ListParagraph'],
	['caption', 'Caption'],
	['footnote', 'Small'],
	['marginalia', 'Small'],
	['page-header', 'Small'],
	['page-footer', 'Small'],
	['page-number', 'Small'],
	['code', 'Code'],
]);

/** The sign or the number that an entry of a list begins with. */
const ENTRY = /^(?:[-–—*•◦▪·]|\(?(?:\d{1,3}|[a-z])[.)])\s/i;

/** The lines of a list by its entries: a line without a sign goes on with the entry before it. */
function entriesOf(lines: readonly string[]): string[][] {
	const entries: string[][] = [];
	for (const line of lines) {
		const last = entries.at(-1);
		if (last && !ENTRY.test(line)) last.push(line);
		else entries.push([line]);
	}
	return entries;
}

const LEVELS = [1, 2, 3] as const;

/** `below`: how many steps the page's own headings stand below its name. */
function partsOf(block: WrittenBlock, below: 0 | 1): DocumentPart[] {
	const lines = block.lines.map(({ text }) => text);
	const rows = blockRows(block);
	if (rows && rows[0]!.length <= MOST_COLUMNS) return [{ kind: 'table', rows }];
	const kind = classKey(block.cls);
	if (kind === 'title' || kind === 'section-header') {
		const level = LEVELS[(kind === 'title' ? 0 : 1) + below]!;
		return [{ kind: 'heading', level, text: lines.join(' ') }];
	}
	const style = STYLES.get(kind);
	return (style === 'ListParagraph' ? entriesOf(lines) : [lines]).map((own) => ({
		kind: 'text',
		...(style && { style }),
		lines: own,
	}));
}

/** What a page has in the file. Together with others it begins with its name. */
export function documentParts(page: Page, isAlone: boolean): DocumentPart[] {
	const own = writtenBlocks(page)
		.filter(({ lines }) => lines.length > 0)
		.flatMap((block) => partsOf(block, isAlone ? 0 : 1));
	return isAlone ? own : [{ kind: 'heading', level: 1, text: plainName(pageName(page)) }, ...own];
}

/** How wide the letters of Times New Roman are at most, for its size. The first that fits holds. */
const LETTERS: readonly [RegExp, number][] = [
	[/[mwMWæÆœŒ@%&½¼¾—…]/, 1],
	[/[fijlrtI.,:;'’()/ -]/, 0.34],
	[/[\p{Lu}+=<>]/u, 0.73],
	[/./s, 0.51],
];
const known = new Map<string, number>();

/** How wide a text in a table is in one line. */
function widthOf(text: string): number {
	let sum = 0;
	for (const letter of text) {
		const width = known.get(letter) ?? LETTERS.find(([which]) => which.test(letter))![1];
		known.set(letter, width);
		sum += width;
	}
	return Math.ceil(sum * TABLE_TEXT * 10);
}

/** The size of a table's text in half points, and the room that a cell leaves round it. */
const TABLE_TEXT = 20;
const SIDE = 100;
const PADDING = 2 * SIDE + 30;
/** A column is at most so wide while others need room too, and a word counts at most as so wide. */
const MOST_WIDE = 2_800;
const MOST_WORD = 1_700;

/** How wide each column of a table would be. */
interface Needs {
	/** With each of its texts in one line. */
	whole: number[];
	/** The same, within what is fair to the others. */
	fair: number[];
	/** Without breaking a word. */
	least: number[];
}

function needsOf(rows: readonly (readonly string[])[]): Needs {
	const widest = (texts: readonly string[]) =>
		texts.reduce((most, text) => Math.max(most, widthOf(text)), 100);
	const columns = rows[0]!.map((_, c) => {
		const texts = rows.map((row) => row[c]!);
		return { text: widest(texts), word: widest(texts.flatMap((text) => text.split(/\s+/))) };
	});
	return {
		whole: columns.map(({ text }) => text + PADDING),
		fair: columns.map(({ text }) => Math.min(text, MOST_WIDE) + PADDING),
		least: columns.map(({ word }) => Math.min(word, MOST_WORD) + PADDING),
	};
}

const sum = (all: readonly number[]): number => all.reduce((whole, part) => whole + part, 0);

/** The widths of a table's columns in `room`. Those with long texts give what is missing, and get what is left. */
function widthsOf(rows: readonly (readonly string[])[], room: number): number[] {
	const { whole, fair, least } = needsOf(rows);
	const between = (narrow: readonly number[], wide: readonly number[]) => {
		const share = (room - sum(narrow)) / (sum(wide) - sum(narrow));
		return narrow.map((width, c) => Math.floor(width + (wide[c]! - width) * share));
	};
	if (sum(whole) <= room) return whole;
	if (sum(fair) <= room) return between(fair, whole);
	if (sum(least) < room) return between(least, fair);
	return least.map((width) => Math.floor((width * room) / sum(least)));
}

/** On an upright sheet hardly any of its columns could have more than a word in a line. */
const isWide = (part: DocumentPart): boolean =>
	part.kind === 'table' && sum(needsOf(part.rows).least) > 0.75 * roomOn(false);

const textOf = (line: string): string =>
	line
		.split('\t')
		.map((words) => `<w:t xml:space="preserve">${escapeXml(words)}</w:t>`)
		.join('<w:tab/>');

interface Paragraph {
	style?: string;
	lines: readonly string[];
	/** It begins a new sheet of paper. */
	isFirst?: boolean;
	/** It is the last on sheets that lie or stand as this says. */
	section?: string;
}

function paragraph({ style, lines, isFirst, section = '' }: Paragraph): string {
	const about = `${style ? `<w:pStyle w:val="${style}"/>` : ''}${isFirst ? '<w:pageBreakBefore/>' : ''}${section}`;
	const text = lines.length > 0 ? `<w:r>${lines.map(textOf).join('<w:br/>')}</w:r>` : '';
	return `<w:p>${about && `<w:pPr>${about}</w:pPr>`}${text}</w:p>`;
}

function table(rows: readonly (readonly string[])[], room: number): string {
	const widths = widthsOf(rows, room);
	const cell = (text: string, c: number) =>
		`<w:tc><w:tcPr><w:tcW w:w="${widths[c]}" w:type="dxa"/></w:tcPr>${paragraph({ style: 'TableText', lines: text ? [text] : [] })}</w:tc>`;
	return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${sum(widths)}" w:type="dxa"/></w:tblPr><w:tblGrid>${widths
		.map((width) => `<w:gridCol w:w="${width}"/>`)
		.join('')}</w:tblGrid>${rows
		.map((row) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${row.map(cell).join('')}</w:tr>`)
		.join('')}</w:tbl>`;
}

function sectionOf(isLying: boolean): string {
	const [width, height] = isLying ? [A4.height, A4.width] : [A4.width, A4.height];
	return `<w:sectPr><w:pgSz w:w="${width}" w:h="${height}"${isLying ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;
}

/** A sheet of paper for each page, or more. It lies where a table needs the width. */
function bodyOf(pages: readonly DocumentPart[][]): string {
	const sheets = pages.map((parts) => ({ parts, isLying: parts.some(isWide) }));
	const written = sheets.map(({ parts, isLying }, i) => {
		const goesOn = i > 0 && sheets[i - 1]!.isLying === isLying;
		const isLast = i === sheets.length - 1;
		const turns = !isLast && sheets[i + 1]!.isLying !== isLying;
		const all = parts.flatMap((part): (Paragraph | string)[] => {
			// Two tables without a paragraph between them are one to Word.
			if (part.kind === 'table') return [table(part.rows, roomOn(isLying)), { lines: [] }];
			if (part.kind === 'heading') return [{ style: `Heading${part.level}`, lines: [part.text] }];
			return [part];
		});
		if (all.length === 0) all.push({ lines: [] });
		return all
			.map((one, n) =>
				typeof one === 'string'
					? one
					: paragraph({
							...one,
							isFirst: n === 0 && goesOn,
							section: turns && n === all.length - 1 ? sectionOf(isLying) : undefined,
						}),
			)
			.join('');
	});
	return written.join('') + sectionOf(sheets.at(-1)?.isLying ?? false);
}

const NAMESPACE = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

interface Style {
	id: string;
	/** Word knows its own styles by their names. */
	name: string;
	isOwn?: boolean;
	paragraph?: string;
	text?: string;
}

const heading = (level: 1 | 2 | 3, size: number, before: number): Style => ({
	id: `Heading${level}`,
	name: `heading ${level}`,
	paragraph: `<w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="120"/><w:outlineLvl w:val="${level - 1}"/>`,
	text: `<w:b/><w:bCs/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`,
});

const PARAGRAPHS: readonly Style[] = [
	heading(1, 34, 0),
	heading(2, 28, 240),
	heading(3, 24, 200),
	{
		id: 'ListParagraph',
		name: 'List Paragraph',
		paragraph: '<w:spacing w:after="60"/><w:ind w:left="284" w:hanging="284"/>',
	},
	{ id: 'Caption', name: 'caption', text: '<w:i/><w:iCs/><w:sz w:val="22"/><w:szCs w:val="22"/>' },
	{ id: 'Small', name: 'Small text', isOwn: true, text: '<w:sz w:val="20"/><w:szCs w:val="20"/>' },
	{
		id: 'Code',
		name: 'Code',
		isOwn: true,
		text: '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/><w:sz w:val="20"/><w:szCs w:val="20"/>',
	},
	{
		id: 'TableText',
		name: 'Table text',
		isOwn: true,
		paragraph: '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>',
		text: `<w:sz w:val="${TABLE_TEXT}"/><w:szCs w:val="${TABLE_TEXT}"/>`,
	},
];

/** Every computer has it or, on Linux, one with letters of the same widths: the columns of tables count on them. */
const FONT = 'Times New Roman';

const line = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`;

const styles = `<w:styles ${NAMESPACE}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:eastAsia="${FONT}" w:cs="${FONT}"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="${SIDE}" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="${SIDE}" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>${PARAGRAPHS.map(
	({ id, name, isOwn, paragraph = '', text = '' }) =>
		`<w:style w:type="paragraph"${isOwn ? ' w:customStyle="1"' : ''} w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${id.startsWith('Heading') ? '<w:next w:val="Normal"/>' : ''}<w:qFormat/>${paragraph && `<w:pPr>${paragraph}</w:pPr>`}${text && `<w:rPr>${text}</w:rPr>`}</w:style>`,
).join(
	'',
)}<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(line).join('')}</w:tblBorders></w:tblPr></w:style></w:styles>`;

/** Old spelling would have a red line under every other word. And without its number, Word takes a file for an old one. */
const settings = `<w:settings ${NAMESPACE}><w:hideSpellingErrors/><w:hideGrammaticalErrors/><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

/** Where a file for Word or Excel says that its text comes from. */
export function originOf(pages: readonly Page[], now: Date): string {
	const models = modelsOf(pages.flatMap((page) => writtenBlocks(page)));
	const by = models.length > 0 ? ` (${models.join(', ')})` : '';
	return `Machine transcription written by RA-ATR on ${now.toISOString().slice(0, 10)}${by}`;
}

/** `isAlone`: a page's own file, which does not repeat its name. */
export const writeDocx = (
	pages: readonly Page[],
	title: string,
	isAlone: boolean,
	now: Date,
): Uint8Array<ArrayBuffer> =>
	officeFile({
		program: WORD,
		main: `<w:document ${NAMESPACE}><w:body>${bodyOf(pages.map((page) => documentParts(page, isAlone)))}</w:body></w:document>`,
		others: [
			{ path: 'styles.xml', is: 'styles', xml: styles },
			{ path: 'settings.xml', is: 'settings', xml: settings },
		],
		title,
		about: originOf(pages, now),
		now,
	});
