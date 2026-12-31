/**
 * Reads a list of what the pictures of a folder are, as CSV or JSON. People and programs write their own: which column is
 * which is told by the words in its head, in English or Swedish.
 */
import type { About } from '../page.ts';
import { textIn } from './letters.ts';

/** The endings of the files that can be one. */
export const PICTURE_LISTS = ['.csv', '.tsv', '.json'] as const;

export interface ListedPicture {
	/** What its file is called, maybe with the folders that it is in, and maybe without its ending. */
	file: string;
	about: About;
}

/** What a column can be called, without what stands between its words; the likeliest first. */
const WORDS = {
	file: 'file filename fil filnamn image imagefile imagename bild bildfil bildnamn picture scan name namn',
	title: 'title titel rubrik heading',
	date: 'date datum datering dating year år',
	reference: 'referencecode referenskod reference referens signum shelfmark refcode ref',
} as const;

type Columns = Record<keyof typeof WORDS, number>;

/** Which column is which, -1 for one that is not there; null where that is no list of pictures. */
function columnsIn(names: readonly string[]): Columns | null {
	const plain = names.map((name) =>
		name
			.normalize('NFC')
			.toLowerCase()
			.replace(/[^\p{L}]/gu, ''),
	);
	const at = (words: string): number =>
		plain.indexOf(words.split(' ').find((word) => plain.includes(word)) ?? '-');
	const columns = {
		file: at(WORDS.file),
		title: at(WORDS.title),
		date: at(WORDS.date),
		reference: at(WORDS.reference),
	};
	const saysNothing = Math.max(columns.title, columns.date, columns.reference) < 0;
	return columns.file < 0 || saysNothing ? null : columns;
}

/** No title is longer, in characters: this is shown in the app, and written into every file. */
const LONGEST = 1000;

/** In one line. A number is as good; anything else says nothing. */
const valueOf = (value: unknown): string =>
	typeof value === 'string' || typeof value === 'number'
		? String(value).replace(/\s+/g, ' ').trim().slice(0, LONGEST)
		: '';

function pictureIn(cells: readonly unknown[], columns: Columns): ListedPicture[] {
	const { file, title, date, reference } = {
		file: valueOf(cells[columns.file]),
		title: valueOf(cells[columns.title]),
		date: valueOf(cells[columns.date]),
		reference: valueOf(cells[columns.reference]),
	};
	if (!file || !(title || date || reference)) return [];
	return [
		{
			file,
			about: { ...(title && { title }), ...(date && { date }), ...(reference && { reference }) },
		},
	];
}

/** The pictures that the list names, with what it says of each; null for a file that is no such list. */
export function readPictureList(bytes: Uint8Array): ListedPicture[] | null {
	const text = textIn(bytes).replace(/^\ufeff/, '');
	return /^\s*[[{]/.test(text) ? inJson(text) : inCsv(text);
}

function inCsv(text: string): ListedPicture[] | null {
	// So Excel is told what stands between two cells.
	const table = text.replace(/^sep=.\r?\n/i, '');
	for (const between of [',', ';', '\t']) {
		let columns: Columns | null = null;
		const all: ListedPicture[] = [];
		for (const cells of rowsOf(table, between)) {
			if (columns) all.push(...pictureIn(cells, columns));
			else if (cells.some((cell) => cell.trim() !== '')) {
				columns = columnsIn(cells);
				if (!columns) break;
			}
		}
		if (columns) return all;
	}
	return null;
}

/** The rows of a table, one by one. A cell in quotes may have all that stands between others, and two of them are one. */
function* rowsOf(text: string, between: string): Generator<string[]> {
	const end = new RegExp(`[${between}\r\n]`, 'g');
	let row: string[] = [];
	let at = 0;
	while (at < text.length || row.length > 0) {
		let cell = '';
		if (text[at] === '"') {
			do {
				const from = at + 1;
				const to = text.indexOf('"', from);
				// It is never closed.
				at = to < 0 ? text.length : to + 1;
				cell += `${text.slice(from, to < 0 ? undefined : to)}${text[at] === '"' ? '"' : ''}`;
			} while (text[at] === '"');
		}
		end.lastIndex = at;
		const stop = end.exec(text)?.index ?? text.length;
		row.push(cell + text.slice(at, stop));
		at = stop + (text.startsWith('\r\n', stop) ? 2 : 1);
		if (text[stop] === between) continue;
		yield row;
		row = [];
	}
}

type Fields = [name: string, value: unknown][];

const isObject = (value: unknown): value is object =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** A list of them, in something else or by itself; or each by the name of its file. */
function inJson(text: string): ListedPicture[] | null {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		return null;
	}
	const list = Array.isArray(value)
		? value
		: isObject(value) && Object.values(value).find((each) => Array.isArray(each));
	const rows: Fields[] = Array.isArray(list)
		? list.filter(isObject).map((row) => Object.entries(row))
		: isObject(value)
			? Object.entries(value).flatMap(([file, row]) =>
					isObject(row) ? [[['file', file], ...Object.entries(row)] as Fields] : [],
				)
			: [];
	let isList = false;
	const all = rows.flatMap((row) => {
		const columns = columnsIn(row.map(([name]) => name));
		if (columns) isList = true;
		return columns
			? pictureIn(
					row.map(([, cell]) => cell),
					columns,
				)
			: [];
	});
	return isList ? all : null;
}
