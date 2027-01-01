/** Pages as a file to save: `exportPages` for the file, `previewPage` for a look at it. */
import type { Zippable } from 'fflate';
import { pageName, plainName, type Page } from './page.ts';
import { writeAlto } from './formats/alto.ts';
import { cutOutAll, namedOnly, type Cutouts } from './formats/cutouts.ts';
import { joinCsv, joinJson, writeCsv, writeJson } from './formats/data.ts';
import { documentParts, writeDocx, type DocumentPart } from './formats/docx.ts';
import { joinHocr } from './formats/hocr.ts';
import { writePageXml } from './formats/page-xml.ts';
import { writePdf, type PageImage } from './formats/pdf.ts';
import { joinTei } from './formats/tei.ts';
import { hasTables, joinTables, writeTables } from './formats/tables.ts';
import { joinMarkdown, joinText, PICTURES, writeMarkdown, writeText } from './formats/text.ts';
import { sheetsOf, writeXlsx, type Sheet } from './formats/xlsx.ts';
import {
	hasPairs,
	writeList,
	trainingFiles,
	type Cut,
	type PackedFile,
} from './formats/training.ts';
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
	| 'json'
	| 'training';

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
	/** One page; none for a file with pictures, which have to be fetched. */
	write?(page: Page, now: Date, wholeWords: boolean, cutouts?: Cutouts): string | Bytes;
	/** Several pages in one file, for a format that can hold them. */
	join?(
		pages: readonly Page[],
		name: string,
		now: Date,
		wholeWords: boolean,
		cutouts?: Cutouts,
	): string | Bytes;
	/** What such a file says in words. */
	words?(page: Page): string;
	/** What stands in a file that is no text, for a page alone or as one of several. */
	outline?(page: Page, isAlone: boolean, hasPictures: boolean): Outline;
	/** Whether there is something for it on the page. A format without this takes every page. */
	has?(page: Page): boolean;
	/**
	 * How it can have a word whole that is cut over two lines: written in one of them, in running text, or `marked` as one
	 * word where the format has a way to say so and its lines stay as they are. Without this each line is for itself.
	 */
	cutWords?: 'moved' | 'marked';
	/** It can show the pictures of a page among its text: they lie `inside` the file, or `beside` it in a ZIP. */
	cutouts?: 'inside' | 'beside';
	/** It says where each line stands, also where that is an estimate from the places of its words. */
	placesLines?: true;
}

const XML = 'application/xml';
const OFFICE = 'application/vnd.openxmlformats-officedocument';
const WRITERS: Readonly<Record<FormatId, Format>> = {
	docx: {
		extension: '.docx',
		type: `${OFFICE}.wordprocessingml.document`,
		use: 'reading',
		write: (page, now, _, cutouts) =>
			writeDocx([page], plainName(pageName(page)), true, now, cutouts),
		join: (pages, name, now, _, cutouts) => writeDocx(pages, name, false, now, cutouts),
		outline: (page, isAlone, hasPictures) => ({
			parts: documentParts(page, isAlone, hasPictures),
		}),
		cutWords: 'moved',
		cutouts: 'inside',
	},
	pdf: { extension: '.pdf', type: 'application/pdf', use: 'reading' },
	txt: {
		extension: '.txt',
		type: 'text/plain',
		use: 'reading',
		write: writeText,
		join: joinText,
		cutWords: 'moved',
	},
	md: {
		extension: '.md',
		type: 'text/markdown',
		use: 'reading',
		write: (page, _, __, cutouts) => writeMarkdown(page, cutouts),
		join: (pages, _, __, ___, cutouts) => joinMarkdown(pages, cutouts),
		cutWords: 'moved',
		cutouts: 'beside',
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
		placesLines: true,
		cutWords: 'marked',
	},
	page: {
		extension: '.page.xml',
		type: XML,
		use: 'exchange',
		write: writePageXml,
		placesLines: true,
	},
	hocr: {
		extension: '.hocr',
		type: 'text/html',
		use: 'exchange',
		write: (page) => joinHocr([page], pageName(page)),
		join: joinHocr,
		placesLines: true,
	},
	tei: {
		extension: '.tei.xml',
		type: XML,
		use: 'exchange',
		write: (page, now, wholeWords) => joinTei([page], pageName(page), now, wholeWords),
		join: joinTei,
		cutWords: 'marked',
	},
	json: {
		extension: '.json',
		type: 'application/json',
		use: 'exchange',
		write: writeJson,
		join: joinJson,
	},
	training: {
		extension: '.training.zip',
		type: 'application/zip',
		use: 'exchange',
		words: (page) => writeList(page, fileName(pageName(page))),
		has: hasPairs,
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
	/** It has pictures, which take a while to fetch. */
	hasPictures: boolean;
	/** It can show the pictures of a page among its text, in the file or beside it in a ZIP; null for one that cannot. */
	cutouts: 'inside' | 'beside' | null;
	/** It can have a word in one piece that is cut over two lines. */
	joinsWords: boolean;
	/** It says where each line stands, for which the words of every page have to be found first. */
	placesLines: boolean;
}

/** Every format. Those for the same use stand together. */
export const EXPORT_FORMATS: readonly ExportFormat[] = (Object.keys(WRITERS) as FormatId[]).map(
	(id) => {
		const { extension, type, use, write, join, cutWords } = WRITERS[id];
		const { cutouts = null, placesLines = false } = WRITERS[id];
		const hasPictures = !write;
		return {
			id,
			extension,
			type,
			use,
			joins: join !== undefined || hasPictures,
			alwaysJoined: hasPictures,
			hasPictures,
			cutouts,
			joinsWords: cutWords !== undefined,
			placesLines,
		};
	},
);

export interface ExportOptions {
	/** Training data has a way of its own: `exportTraining`. */
	format: Exclude<FormatId, 'training'>;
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
	/** The page with the places of its words, asked for one page at a time by the formats that say where text stands. */
	placed?(page: Page): Promise<Page>;
	/** The pictures of some places of a page, for a format that shows them among the text; without it there are none. */
	cut?: Cut | undefined;
	/** Called after each page of a file with pictures, and of one that says where its lines stand. */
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

/** The pages with a name for the files of each. */
function namedApart(pages: readonly Page[]): [base: string, page: Page][] {
	const taken = new Set<string>();
	/** A name as Windows and macOS compare it, where one of two files that share it would replace the other. */
	const compared = (name: string): string => name.normalize().toLowerCase();
	return pages.map((page) => {
		const base = fileName(pageName(page));
		let unique = base;
		for (let n = 2; taken.has(compared(unique)); n++) unique = `${base}-${n}`;
		taken.add(compared(unique));
		return [unique, page];
	});
}

/** The page as the format takes it when it is asked for whole words. */
const forWords = (page: Page, format: FormatId, wholeWords: boolean): Page =>
	wholeWords && WRITERS[format].cutWords === 'moved' ? withWholeWords(page) : page;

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
		cut,
		onPage,
		now = new Date(),
	}: ExportOptions,
): Promise<ExportedFile> {
	const { extension, type, write, join, placesLines, cutouts: where } = WRITERS[format];
	const pages = given
		.filter((page) => hasContentFor(page, format))
		.map((page) => forWords(page, format, wholeWords));
	const whole = fileName(pages.length === 1 ? pageName(pages[0]!) : name);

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
	if (placesLines && placed)
		for (const [i, page] of pages.entries()) {
			pages[i] = await placed(page);
			onPage?.(i + 1);
		}
	const file = (written: string | Bytes): ExportedFile => ({
		name: `${whole}${extension}`,
		type,
		bytes: bytesOf(written),
	});
	const named = namedApart(pages);
	const cutouts = where && cut ? await cutOutAll(named, cut, onPage) : undefined;
	const beside = where === 'beside' && cutouts ? [...cutouts.values()].flat() : [];
	const isPacked = beside.length > 0 || zip;
	const [only] = pages;
	if (pages.length === 1 && only && !isPacked) return file(write(only, now, wholeWords, cutouts));
	const together =
		joined && join && pages.length > 1 ? join(pages, name, now, wholeWords, cutouts) : null;
	if (together && !isPacked) return file(together);

	const files: Zippable = {};
	if (together) files[`${whole}${extension}`] = bytesOf(together);
	else
		for (const [base, page] of named)
			files[`${base}${extension}`] = bytesOf(write(page, now, wholeWords, cutouts));
	// A JPEG gets no smaller.
	for (const { name, jpeg } of beside) files[`${PICTURES}/${name}`] = [jpeg, { level: 0 }];
	return { name: `${whole}.zip`, type: 'application/zip', bytes: zipped(files, now) };
}

export interface TrainingOptions extends Pick<ExportOptions, 'name' | 'onPage'> {
	/** The pictures of some of a page's lines, asked for one page at a time. */
	cut: Cut;
	/** A ZIP of what comes. The pictures of a whole volume may be larger than the memory, so they are not kept here. */
	pack(files: AsyncIterable<PackedFile>): Promise<Blob>;
}

/** The lines that a person has seen to as pictures with their text, in one ZIP. */
export async function exportTraining(
	given: readonly Page[],
	{ name, cut, pack, onPage }: TrainingOptions,
): Promise<Omit<ExportedFile, 'bytes'> & { bytes: Blob }> {
	const { extension, type } = WRITERS.training;
	const pages = given.filter((page) => hasContentFor(page, 'training'));
	const [first] = pages;
	const whole = fileName(pages.length === 1 && first ? pageName(first) : name);
	const bytes = await pack(trainingFiles(namedApart(pages), cut, onPage));
	return { name: `${whole}${extension}`, type, bytes };
}

/** What a file is asked for that is looked at before it is saved. */
export interface PreviewOptions extends Pick<ExportOptions, 'wholeWords'> {
	/** The name of the file of several pages, of which this is the first. */
	joined?: string | undefined;
	/** With the pictures of the page, where the format can show them. */
	pictures?: boolean;
}

/** What a page's file will hold, as text, or how that of several begins; null for a format that is not text. */
export function previewPage(
	page: Page,
	format: FormatId,
	now = new Date(),
	{ joined, wholeWords = false, pictures = false }: PreviewOptions = {},
): string | null {
	const { write, join, outline, words } = WRITERS[format];
	if (words) return words(page);
	if (outline || !write) return null;
	const own = forWords(page, format, wholeWords);
	const cutouts = pictures ? namedOnly(own, fileName(pageName(own))) : undefined;
	const written =
		joined !== undefined && join
			? join([own], joined, now, wholeWords, cutouts)
			: write(own, now, wholeWords, cutouts);
	return typeof written === 'string' ? written : null;
}

/** The same for a format that is no text but can be shown: Word's and Excel's; null for all others. */
export const outlinePage = (
	page: Page,
	format: FormatId,
	{ joined, wholeWords = false, pictures = false }: PreviewOptions = {},
): Outline | null =>
	WRITERS[format].outline?.(forWords(page, format, wholeWords), joined === undefined, pictures) ??
	null;
