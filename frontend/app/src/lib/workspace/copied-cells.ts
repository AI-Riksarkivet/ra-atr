/** Cells as they are copied from a spreadsheet, or from a table elsewhere, and given to one: row by row. */

/** Where the text of a cell goes on in a new line: nothing else stands between the words there. */
const BREAKS = 'br, p, div, li, tr';

/** The cells of the first table in it; null where there is none. One that goes over several has its text in the first. */
function cellsInHtml(html: string): string[][] | null {
	// Nothing in such a document is run or fetched.
	const table = new DOMParser().parseFromString(html, 'text/html').querySelector('table');
	if (!table) return null;
	const rows: string[][] = Array.from(table.rows, () => []);
	Array.from(table.rows).forEach((row, r) => {
		for (const cell of row.cells) {
			for (const line of cell.querySelectorAll(BREAKS)) line.after(' ');
			// Not in a place that a cell further up reaches down to.
			let at = 0;
			while (rows[r][at] !== undefined) at++;
			for (const own of rows.slice(r, r + cell.rowSpan))
				for (let i = 0; i < cell.colSpan; i++) own[at + i] = '';
			rows[r][at] = cell.textContent;
		}
	});
	return rows.map((row) => Array.from(row, (text) => text ?? ''));
}

/** Text as such a program gives it to others: a tab stands between two cells, and a line end behind each row. */
export function cellsInText(text: string): string[][] {
	if (text === '') return [];
	return text
		.replace(/(?:\r\n|\r|\n)$/, '')
		.split(/\r\n|\r|\n/)
		.map((row) => row.split('\t'));
}

/**
 * The cells that were copied; none where nothing was that has a text. A table is taken where there is one: in plain text
 * a cell with a line end in it stands in quotes, and nobody can tell these from ditto marks.
 */
export const copiedCells = (copied: Pick<DataTransfer, 'getData'>): string[][] =>
	cellsInHtml(copied.getData('text/html')) ?? cellsInText(copied.getData('text/plain'));

/** Such a program takes a cell for one that has these in it only where it stands in quotes. */
const PARTS = /["\t\r\n]/;

/** Cells as text, as `cellsInText` has it. */
export const cellsAsText = (rows: readonly (readonly string[])[]): string =>
	rows
		.map((row) =>
			row.map((text) => (PARTS.test(text) ? `"${text.replaceAll('"', '""')}"` : text)).join('\t'),
		)
		.join('\n');

const escaped = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/** Cells as a table, which needs no quotes: ditto marks come back from it as they were. */
export const cellsAsHtml = (rows: readonly (readonly string[])[]): string => {
	const cells = (row: readonly string[]) => row.map((text) => `<td>${escaped(text)}</td>`).join('');
	return `<table>${rows.map((row) => `<tr>${cells(row)}</tr>`).join('')}</table>`;
};
