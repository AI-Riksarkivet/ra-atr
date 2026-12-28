/**
 * What was read as an Excel file: the tables in rows and columns, and a row for every line. Unlike a CSV file, it says of
 * each cell whether it is a number or a text, so that Excel makes no date of `12/2` and no sum of `=1+1`.
 *
 * What Excel does that the standard does not say is taken from Microsoft's notes on it
 * (https://learn.microsoft.com/openspecs/office_standards/ms-oi29500/) and from its list of limits
 * (https://support.microsoft.com/office/1672b34d-7043-467e-8e27-269d656771c3).
 */
import type { Page } from '../page.ts';
import { linesInRows, type Value } from './data.ts';
import { originOf } from './docx.ts';
import { EXCEL, officeFile } from './office.ts';
import { hasTables, tablesInRows, tablesOf } from './tables.ts';
import { attributes, escapeXml } from '../xml.ts';

export interface Sheet {
	name: string;
	/** The first row names the columns. */
	hasHead: boolean;
	/** The column whose numbers are shares of one, which are shown as percentages. */
	shares?: number;
	rows: readonly (readonly Value[])[];
}

/** What a sheet and a cell can hold. */
const MOST_ROWS = 1_048_576;
const MOST_SIGNS = 32_767;

/** The sheet, and more of its kind where one cannot hold all rows. */
export function sheetsFor(sheet: Sheet, most = MOST_ROWS): Sheet[] {
	const { name, hasHead, rows } = sheet;
	const head = hasHead ? rows.slice(0, 1) : [];
	const own = rows.slice(head.length);
	const each = most - head.length;
	const sheets: Sheet[] = [];
	for (let from = 0; from === 0 || from < own.length; from += each)
		sheets.push({
			...sheet,
			name: from === 0 ? name : `${name} ${from / each + 1}`,
			rows: [...head, ...own.slice(from, from + each)],
		});
	return sheets;
}

/** A whole number that looks the same as one, for Excel shows up to eleven digits as they are. All else stays a text. */
const NUMBER = /^(?:0|[1-9]\d{0,10})$/;
const cellOf = (value: Value): Value =>
	typeof value === 'string' && NUMBER.test(value.trim()) ? Number(value) : value;

/**
 * The sheets of a file. A page alone has each of its tables as it stands there. Several pages have theirs below each
 * other, with the place that each row is from.
 */
export function sheetsOf(pages: readonly Page[], isAlone: boolean): Sheet[] {
	const tables = isAlone
		? tablesAlone(pages)
		: pages.some(hasTables)
			? [tablesTogether(pages)]
			: [];
	return [...tables, linesOf(pages)].flatMap((sheet) => sheetsFor(sheet));
}

function linesOf(pages: readonly Page[]): Sheet {
	const rows = linesInRows(pages);
	return { name: 'Lines', hasHead: true, shares: rows[0]!.indexOf('confidence'), rows };
}

const tablesAlone = (pages: readonly Page[]): Sheet[] =>
	pages.flatMap(tablesOf).map((rows, i, { length }) => ({
		name: length > 1 ? `Table ${i + 1}` : 'Table',
		hasHead: false,
		rows: rows.map((row) => row.map(cellOf)),
	}));

function tablesTogether(pages: readonly Page[]): Sheet {
	const rows = tablesInRows(pages);
	// What stands before the cells is known, and a page can be called `12`.
	const own = rows[0]!.indexOf('column 1');
	return {
		name: 'Tables',
		hasHead: true,
		rows: rows.map((row) => row.map((value, c) => (c < own ? value : cellOf(value)))),
	};
}

/** What Excel calls a column: `A` to `Z`, then `AA`. */
function columnName(column: number): string {
	const letter = String.fromCharCode(65 + (column % 26));
	return column < 26 ? letter : columnName(Math.floor(column / 26) - 1) + letter;
}

/** The last cell of a sheet, `H12`. */
function endOf({ rows }: Sheet): { column: string; row: number } {
	const widest = rows.reduce((most, row) => Math.max(most, row.length), 1);
	return { column: columnName(widest - 1), row: rows.length };
}

/** The formats of cells, by their numbers in `styles`. */
const [PLAIN, HEAD, SHARE] = [0, 1, 2];

/** The columns are as wide as their longest text, in letters, within bounds. */
function widthsOf({ rows }: Sheet): number[] {
	const widths: number[] = [];
	for (const row of rows)
		row.forEach((value, c) => {
			widths[c] = Math.max(widths[c] ?? 6, Math.min(String(value ?? '').length + 2, 60));
		});
	return widths;
}

/** `indexOf`: the number of a text in the list that all sheets share. */
export function sheetXml(sheet: Sheet, indexOf: (text: string) => number): string {
	const { rows, hasHead, shares } = sheet;
	const end = endOf(sheet);
	const area = `A1:${end.column}${end.row}`;
	const widths = widthsOf(sheet);
	const names = widths.map((_, c) => columnName(c));
	const written = rows.map((row, r) => {
		const isHead = hasHead && r === 0;
		const cells = row.map((value, c) => {
			if (value === null || value === undefined || value === '') return '';
			const about = `r="${names[c]}${r + 1}" s="${isHead ? HEAD : c === shares ? SHARE : PLAIN}"`;
			return typeof value === 'number'
				? `<c ${about}><v>${value}</v></c>`
				: `<c ${about} t="s"><v>${indexOf(value)}</v></c>`;
		});
		return `<row r="${r + 1}">${cells.join('')}</row>`;
	});
	const view = hasHead
		? '<sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>'
		: '<sheetView workbookViewId="0"/>';
	const columns = widths
		.map((width, c) => `<col min="${c + 1}" max="${c + 1}" width="${width}" customWidth="1"/>`)
		.join('');
	return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${area}"/><sheetViews>${view}</sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${columns}</cols><sheetData>${written.join('')}</sheetData>${hasHead ? `<autoFilter ref="${area}"/>` : ''}<ignoredErrors><ignoredError sqref="${area}" numberStoredAsText="1"/></ignoredErrors></worksheet>`;
}

/** Two fonts, and the two fills that Excel wants to be there. A share is shown as a percentage (its format 9). */
const styles = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** `_x0041_` is how Excel writes a sign that XML cannot hold: where that was read, its first sign is written so itself. */
function stringXml(text: string): string {
	const whole = text.length > MOST_SIGNS ? `${text.slice(0, MOST_SIGNS - 1)}…` : text;
	const keeps = /^\s|\s$/.test(whole) ? ' xml:space="preserve"' : '';
	return `<si><t${keeps}>${escapeXml(whole.replace(/_(?=x[\da-f]{4}_)/gi, '_x005F_'))}</t></si>`;
}

export function writeXlsx(
	pages: readonly Page[],
	title: string,
	isAlone: boolean,
	now: Date,
): Uint8Array<ArrayBuffer> {
	const sheets = sheetsOf(pages, isAlone);
	const texts = new Map<string, number>();
	const indexOf = (text: string): number => {
		const known = texts.get(text) ?? texts.size;
		texts.set(text, known);
		return known;
	};
	const written = sheets.map((sheet) => sheetXml(sheet, indexOf));

	const listed = sheets.map(
		({ name }, i) => `<sheet${attributes({ name, sheetId: i + 1, 'r:id': `rId${i + 1}` })}/>`,
	);
	// What a filter covers has a name of its own, as Excel writes it.
	const filtered = sheets.flatMap((sheet, i) => {
		if (!sheet.hasHead) return [];
		const { column, row } = endOf(sheet);
		const name = /\W/.test(sheet.name) ? `'${sheet.name}'` : sheet.name;
		return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${name}!$A$1:$${column}$${row}</definedName>`;
	});
	return officeFile({
		program: EXCEL,
		main: `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${listed.join('')}</sheets><definedNames>${filtered.join('')}</definedNames></workbook>`,
		others: [
			...written.map((xml, i) => ({
				path: `worksheets/sheet${i + 1}.xml`,
				is: 'worksheet' as const,
				xml,
			})),
			{ path: 'styles.xml', is: 'styles', xml: styles },
			{
				path: 'sharedStrings.xml',
				is: 'sharedStrings',
				xml: `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" uniqueCount="${texts.size}">${[...texts.keys()].map(stringXml).join('')}</sst>`,
			},
		],
		title,
		about: originOf(pages, now),
		now,
	});
}
