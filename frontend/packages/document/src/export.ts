/** Pages as a file to save: `exportPages` for the file, `previewPage` for a look at it. */
import type { Zippable } from 'fflate';
import { pageName, plainName, type Page } from './page.ts';
import { writeAlto } from './formats/alto.ts';
import { joinCsv, joinJson, writeCsv, writeJson } from './formats/data.ts';
import { joinHocr } from './formats/hocr.ts';
import { writePageXml } from './formats/page-xml.ts';
import { writePdf, type PageImage } from './formats/pdf.ts';
import { joinTei } from './formats/tei.ts';
import { hasTables, joinTables, writeTables } from './formats/tables.ts';
import { joinMarkdown, joinText, writeMarkdown, writeText } from './formats/text.ts';
import { zipped } from './formats/zip.ts';

export type FormatId =
	| 'txt'
	| 'md'
	| 'pdf'
	| 'tables'
	| 'alto'
	| 'page'
	| 'hocr'
	| 'tei'
	| 'csv'
	| 'json';

interface Format {
	/** What follows the page's name, with the dot. */
	extension: string;
	type: string;
	/** One page as text; none for the PDF, which is not text. */
	write?(page: Page, now: Date): string;
	/** Several pages in one file, for a format that can hold them. */
	join?(pages: readonly Page[], name: string, now: Date): string;
	/** Whether there is something for it on the page. A format without this takes every page. */
	has?(page: Page): boolean;
}

const XML = 'application/xml';
const WRITERS: Readonly<Record<FormatId, Format>> = {
	txt: { extension: '.txt', type: 'text/plain', write: writeText, join: joinText },
	md: { extension: '.md', type: 'text/markdown', write: writeMarkdown, join: joinMarkdown },
	pdf: { extension: '.pdf', type: 'application/pdf' },
	tables: {
		extension: '.tables.csv',
		type: 'text/csv',
		write: writeTables,
		join: joinTables,
		has: hasTables,
	},
	alto: { extension: '.alto.xml', type: XML, write: writeAlto },
	page: { extension: '.page.xml', type: XML, write: writePageXml },
	hocr: {
		extension: '.hocr',
		type: 'text/html',
		write: (page) => joinHocr([page], pageName(page)),
		join: joinHocr,
	},
	tei: {
		extension: '.tei.xml',
		type: XML,
		write: (page, now) => joinTei([page], pageName(page), now),
		join: joinTei,
	},
	csv: { extension: '.csv', type: 'text/csv', write: writeCsv, join: joinCsv },
	json: { extension: '.json', type: 'application/json', write: writeJson, join: joinJson },
};

export interface ExportFormat {
	id: FormatId;
	extension: string;
	/** One file can hold several pages. */
	joins: boolean;
	/** Every export is one file: there is no choice of a file for each page. */
	alwaysJoined: boolean;
}

/** Every format, those for reading first, then those that other programs take in. */
export const EXPORT_FORMATS: readonly ExportFormat[] = (Object.keys(WRITERS) as FormatId[]).map(
	(id) => {
		const { extension, join } = WRITERS[id];
		return { id, extension, joins: join !== undefined || id === 'pdf', alwaysJoined: id === 'pdf' };
	},
);

export interface ExportOptions {
	format: FormatId;
	/** What the pages are together: the file's name when there are several, without an extension. */
	name: string;
	/** Several pages in one file where the format can hold them, instead of a ZIP with a file for each. */
	joined?: boolean;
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
	bytes: Uint8Array<ArrayBuffer>;
}

/** A name that every file system takes, without the image's own extension. */
export function fileName(name: string): string {
	// oxlint-disable-next-line no-control-regex -- these are the characters a file name cannot hold
	const plain = plainName(name).replace(/[\u0000-\u001f<>:"/\\|?*]+/g, '_');
	// No dots and blanks around it.
	return /[^. ](?:[^]*[^. ])?/.exec(plain)?.[0] ?? 'page';
}

const encoder = new TextEncoder();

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
	{ format, name, joined = false, image, placed, onPage, now = new Date() }: ExportOptions,
): Promise<ExportedFile> {
	const { extension, type, write, join } = WRITERS[format];
	const pages = given.filter((page) => hasContentFor(page, format));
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
	const file = (text: string): ExportedFile => ({
		name: `${whole}${extension}`,
		type,
		bytes: encoder.encode(text),
	});
	if (pages.length === 1 && first) return file(write(first, now));
	if (joined && join) return file(join(pages, name, now));

	const files: Zippable = {};
	for (const page of pages) {
		const base = fileName(pageName(page));
		let unique = base;
		for (let n = 2; `${unique}${extension}` in files; n++) unique = `${base}-${n}`;
		files[`${unique}${extension}`] = encoder.encode(write(page, now));
	}
	return { name: `${whole}.zip`, type: 'application/zip', bytes: zipped(files, now) };
}

/**
 * What a page's file will hold, as text, or how the file of several pages `joined` under that name begins, of which this
 * is the first; null for a format that is not text.
 */
export function previewPage(
	page: Page,
	format: FormatId,
	now = new Date(),
	joined?: string,
): string | null {
	const { write, join } = WRITERS[format];
	if (joined !== undefined && join) return join([page], joined, now);
	return write?.(page, now) ?? null;
}
