/** Pages as a file to save: `exportPages` for the file, `previewPage` for a look at it. */
import type { Zippable } from 'fflate';
import { pageName, plainName, type Page } from './page.ts';
import { writeAlto } from './formats/alto.ts';
import { joinCsv, joinJson, writeCsv, writeJson } from './formats/data.ts';
import { documentParts, writeDocx, type DocumentPart } from './formats/docx.ts';
import { joinHocr } from './formats/hocr.ts';
import { writePageXml } from './formats/page-xml.ts';
import { writePdf, type PageImage } from './formats/pdf.ts';
import { joinTei } from './formats/tei.ts';
import { hasTables, joinTables, writeTables } from './formats/tables.ts';
import { joinMarkdown, joinText, writeMarkdown, writeText } from './formats/text.ts';
import { sheetsOf, writeXlsx, type Sheet } from './formats/xlsx.ts';
import { zipped } from './formats/zip.ts';
import { withWholeWords } from './whole-words.ts';

export type FormatId =
	| 'docx'
	| 'pdf'
	| 'txt'
	| 'md'
	| 'xlsx'
	| 'tables'
	| 'csv'
	| 'alto'
	| 'page'
	| 'hocr'
	| 'tei'
	| 'json';

type Bytes = Uint8Array<ArrayBuffer>;

/** What a file holds that is no text: a document's parts, or the sheets of a workbook. */
export type Outline = { parts: DocumentPart[] } | { sheets: Sheet[] };

/** What a file is for: for a person to read and to write in, for a spreadsheet, or for other programs. */
export type FormatUse = 'reading' | 'spreadsheet' | 'exchange';

interface Format {
	/** What follows the page's name, with the dot. */
	extension: string;
	type: string;
	use: FormatUse;
	/** One page; none for the PDF, for which the page's picture has to be fetched. */
	write?(page: Page, now: Date, wholeWords: boolean): string | Bytes;
	/** Several pages in one file, for a format that can hold them. */
	join?(pages: readonly Page[], name: string, now: Date, wholeWords: boolean): string | Bytes;
	/** What stands in a file that is no text, for a page alone or as one of several. */
	outline?(page: Page, isAlone: boolean): Outline;
	/** Whether there is something for it on the page. A format without this takes every page. */
	has?(page: Page): boolean;
	/**
	 * How it can have a word whole that is cut over two lines: written in one of them, in running text, or `marked` as one
	 * word where the format has a way to say so and its lines stay as they are. Without this each line is for itself.
	 */
	words?: 'moved' | 'marked';
}

const XML = 'application/xml';
const OFFICE = 'application/vnd.openxmlformats-officedocument';
const WRITERS: Readonly<Record<FormatId, Format>> = {
	docx: {
		extension: '.docx',
		type: `${OFFICE}.wordprocessingml.document`,
		use: 'reading',
		write: (page, now) => writeDocx([page], plainName(pageName(page)), true, now),
		join: (pages, name, now) => writeDocx(pages, name, false, now),
		outline: (page, isAlone) => ({ parts: documentParts(page, isAlone) }),
		words: 'moved',
	},
	pdf: { extension: '.pdf', type: 'application/pdf', use: 'reading' },
	txt: {
		extension: '.txt',
		type: 'text/plain',
		use: 'reading',
		write: writeText,
		join: joinText,
		words: 'moved',
	},
	md: {
		extension: '.md',
		type: 'text/markdown',
		use: 'reading',
		write: writeMarkdown,
		join: joinMarkdown,
		words: 'moved',
	},
	xlsx: {
		extension: '.xlsx',
		type: `${OFFICE}.spreadsheetml.sheet`,
		use: 'spreadsheet',
		write: (page, now) => writeXlsx([page], plainName(pageName(page)), true, now),
		join: (pages, name, now) => writeXlsx(pages, name, false, now),
		outline: (page, isAlone) => ({ sheets: sheetsOf([page], isAlone) }),
	},
	tables: {
		extension: '.tables.csv',
		type: 'text/csv',
		use: 'spreadsheet',
		write: writeTables,
		join: joinTables,
		has: hasTables,
	},
	csv: {
		extension: '.csv',
		type: 'text/csv',
		use: 'spreadsheet',
		write: writeCsv,
		join: joinCsv,
	},
	alto: {
		extension: '.alto.xml',
		type: XML,
		use: 'exchange',
		write: writeAlto,
		words: 'marked',
	},
	page: { extension: '.page.xml', type: XML, use: 'exchange', write: writePageXml },
	hocr: {
		extension: '.hocr',
		type: 'text/html',
		use: 'exchange',
		write: (page) => joinHocr([page], pageName(page)),
		join: joinHocr,
	},
	tei: {
		extension: '.tei.xml',
		type: XML,
		use: 'exchange',
		write: (page, now, wholeWords) => joinTei([page], pageName(page), now, wholeWords),
		join: joinTei,
		words: 'marked',
	},
	json: {
		extension: '.json',
		type: 'application/json',
		use: 'exchange',
		write: writeJson,
		join: joinJson,
	},
};

export interface ExportFormat {
	id: FormatId;
	extension: string;
	type: string;
	use: FormatUse;
	/** One file can hold several pages. */
	joins: boolean;
	/** Every export is one file: there is no choice of a file for each page. */
	alwaysJoined: boolean;
	/** It can have a word in one piece that is cut over two lines. */
	joinsWords: boolean;
}

/** Every format. Those for the same use stand together. */
export const EXPORT_FORMATS: readonly ExportFormat[] = (Object.keys(WRITERS) as FormatId[]).map(
	(id) => {
		const { extension, type, use, join, words } = WRITERS[id];
		const isPdf = id === 'pdf';
		return {
			id,
			extension,
			type,
			use,
			joins: join !== undefined || isPdf,
			alwaysJoined: isPdf,
			joinsWords: words !== undefined,
		};
	},
);

export interface ExportOptions {
	format: FormatId;
	/** What the pages are together: the file's name when there are several, without an extension. */
	name: string;
	/** Several pages in one file where the format can hold them, instead of a ZIP with a file for each. */
	joined?: boolean;
	/** A ZIP also where only one page has something for the format: the file was given its name before that was known. */
	zip?: boolean;
	/** A word that is cut over two lines in one piece, where the format can have it so. */
	wholeWords?: boolean;
	/** A page's image, asked for by the PDF only, one page at a time. Without it the PDF's pages are white. */
	image?(page: Page): Promise<PageImage | null>;
	/** The page with the places of its words, asked for by the PDF only, together with its image. */
	placed?(page: Page): Promise<Page>;
	/** Called after each page of a PDF. */
	onPage?(done: number): void;
	/** The time written into the files; now, unless a test says otherwise. */
	now?: Date;
}

export interface ExportedFile {
	name: string;
	type: string;
	bytes: Bytes;
}

/** A name that every file system takes, without the image's own extension. */
export function fileName(name: string): string {
	// oxlint-disable-next-line no-control-regex -- these are the characters a file name cannot hold
	const plain = plainName(name).replace(/[\u0000-\u001f<>:"/\\|?*]+/g, '_');
	// No dots and blanks around it.
	return /[^. ](?:[^]*[^. ])?/.exec(plain)?.[0] ?? 'page';
}

const encoder = new TextEncoder();
const bytesOf = (written: string | Bytes): Bytes =>
	typeof written === 'string' ? encoder.encode(written) : written;

/** The page as the format takes it when it is asked for whole words. */
const forWords = (page: Page, format: FormatId, wholeWords: boolean): Page =>
	wholeWords && WRITERS[format].words === 'moved' ? withWholeWords(page) : page;

/** Whether the file would hold anything of the page: a page without a table has none for the tables alone. */
export const hasContentFor = (page: Page, format: FormatId): boolean =>
	WRITERS[format].has?.(page) ?? true;

/**
 * `given` in one file to save: the page's own file for a single page, one file for several when they are `joined`
 * (a PDF always is), otherwise a ZIP with a file for each. Pages are written in the order they are given; those that
 * have nothing for the format are left out.
 */
export async function exportPages(
	given: readonly Page[],
	{
		format,
		name,
		joined = false,
		zip = false,
		wholeWords = false,
		image,
		placed,
		onPage,
		now = new Date(),
	}: ExportOptions,
): Promise<ExportedFile> {
	const { extension, type, write, join } = WRITERS[format];
	const pages = given
		.filter((page) => hasContentFor(page, format))
		.map((page) => forWords(page, format, wholeWords));
	const [first] = pages;
	const whole = fileName(pages.length === 1 && first ? pageName(first) : name);

	if (!write) {
		const bytes = await writePdf(pages, {
			name: whole,
			now,
			image: image ?? (() => Promise.resolve(null)),
			placed: placed ?? ((page) => Promise.resolve(page)),
			onPage,
		});
		return { name: `${whole}${extension}`, type, bytes };
	}
	const file = (written: string | Bytes): ExportedFile => ({
		name: `${whole}${extension}`,
		type,
		bytes: bytesOf(written),
	});
	if (pages.length === 1 && first && !zip) return file(write(first, now, wholeWords));
	if (joined && join) return file(join(pages, name, now, wholeWords));

	const files: Zippable = {};
	const taken = new Set<string>();
	/** A name as Windows and macOS compare it, where one of two files that share it would replace the other. */
	const compared = (name: string): string => name.normalize().toLowerCase();
	for (const page of pages) {
		const base = fileName(pageName(page));
		let unique = base;
		for (let n = 2; taken.has(compared(unique)); n++) unique = `${base}-${n}`;
		taken.add(compared(unique));
		files[`${unique}${extension}`] = bytesOf(write(page, now, wholeWords));
	}
	return { name: `${whole}.zip`, type: 'application/zip', bytes: zipped(files, now) };
}

/** What a file is asked for that is looked at before it is saved. */
export interface PreviewOptions extends Pick<ExportOptions, 'wholeWords'> {
	/** The name of the file of several pages, of which this is the first. */
	joined?: string | undefined;
}

/** What a page's file will hold, as text, or how that of several begins; null for a format that is not text. */
export function previewPage(
	page: Page,
	format: FormatId,
	now = new Date(),
	{ joined, wholeWords = false }: PreviewOptions = {},
): string | null {
	const { write, join, outline } = WRITERS[format];
	if (outline || !write) return null;
	const own = forWords(page, format, wholeWords);
	const written =
		joined !== undefined && join
			? join([own], joined, now, wholeWords)
			: write(own, now, wholeWords);
	return typeof written === 'string' ? written : null;
}

/** The same for a format that is no text but can be shown: Word's and Excel's; null for all others. */
export const outlinePage = (
	page: Page,
	format: FormatId,
	{ joined, wholeWords = false }: PreviewOptions = {},
): Outline | null =>
	WRITERS[format].outline?.(forWords(page, format, wholeWords), joined === undefined) ?? null;
