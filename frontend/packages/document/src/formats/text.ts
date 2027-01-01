/** The words alone: plain text and Markdown. A table's cells are a tab apart in plain text, as a spreadsheet takes them. */
import {
	blockRows,
	blockText,
	classKey,
	isRead,
	writtenBlocks,
	type WrittenBlock,
} from '../blocks.ts';
import { pageName, type Page } from '../page.ts';
import { pictureBlocks, type Cutouts } from './cutouts.ts';

/** The blocks in reading order, a blank line between two: a table's empty rows would cut it in pieces here. */
export function writeText(page: Page): string {
	return writtenBlocks(page)
		.filter((block) => block.lines.length > 0)
		.map((block) => blockText({ ...block, lines: block.lines.filter(isRead) }))
		.join('\n\n');
}

/** Several pages, each under its name in brackets. */
export const joinText = (pages: readonly Page[]): string =>
	pages.map((page) => `[${pageName(page)}]\n\n${writeText(page)}`).join('\n\n\n');

/** Markdown has no table without a heading row, so the first row stands there, whatever it is. */
function markdownTable([first, ...rows]: readonly string[][]): string {
	const row = (cells: readonly string[]) =>
		`| ${cells.map((cell) => cell.replaceAll('|', '\\|')).join(' | ')} |`;
	return [row(first ?? []), row((first ?? []).map(() => '---')), ...rows.map(row)].join('\n');
}

function markdownBlock(block: WrittenBlock, headings: number): string {
	const table = blockRows(block);
	if (table) return markdownTable(table);
	const text = blockText(block);
	// What the model wrote as Markdown already stays as it is.
	const marked = /^(#{1,6} |[-*] |\d+[.)] |```|\$\$|\|)/.test(text);
	if (marked) return text;
	const oneLine = block.lines.map((line) => line.text).join(' ');
	switch (classKey(block.cls)) {
		case 'title':
			return `${'#'.repeat(headings)} ${oneLine}`;
		case 'section-header':
			return `${'#'.repeat(headings + 1)} ${oneLine}`;
		case 'list-item':
			return `- ${text.replaceAll('\n', '\n  ')}`;
		case 'formula':
			return `$$\n${text}\n$$`;
		case 'code':
			return `\`\`\`\n${text}\n\`\`\``;
		default:
			return text;
	}
}

/** The folder beside the text that its pictures lie in. */
export const PICTURES = 'pictures';

/** Brackets would end the picture's text or its address, and blanks the address. */
const markdownPicture = (label: string, name: string): string =>
	`![${label.replaceAll(/[[\]\\]/g, '')}](${PICTURES}/${encodeURIComponent(name).replaceAll('(', '%28').replaceAll(')', '%29')})`;

function markdown(page: Page, headings: number, cutouts?: Cutouts): string {
	const blocks = writtenBlocks(page);
	const own = cutouts?.get(page) ?? [];
	const names = new Map(
		[...pictureBlocks(blocks)].map(([block, { label }], i) => [block, { label, file: own[i] }]),
	);
	return blocks
		.flatMap((block) => {
			const { label = '', file } = names.get(block) ?? {};
			return [
				...(file ? [markdownPicture(label, file.name)] : []),
				...(block.lines.length > 0 ? [markdownBlock(block, headings)] : []),
			];
		})
		.join('\n\n');
}

export const writeMarkdown = (page: Page, cutouts?: Cutouts): string => markdown(page, 1, cutouts);

/** Several pages, each a chapter of its own: its name is the heading, and its own headings go one step down. */
export const joinMarkdown = (pages: readonly Page[], cutouts?: Cutouts): string =>
	pages.map((page) => `# ${pageName(page)}\n\n${markdown(page, 2, cutouts)}`).join('\n\n');
