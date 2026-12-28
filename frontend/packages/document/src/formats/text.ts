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

const markdown = (page: Page, headings: number): string =>
	writtenBlocks(page)
		.filter((block) => block.lines.length > 0)
		.map((block) => markdownBlock(block, headings))
		.join('\n\n');

export const writeMarkdown = (page: Page): string => markdown(page, 1);

/** Several pages, each a chapter of its own: its name is the heading, and its own headings go one step down. */
export const joinMarkdown = (pages: readonly Page[]): string =>
	pages.map((page) => `# ${pageName(page)}\n\n${markdown(page, 2)}`).join('\n\n');
