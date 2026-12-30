/** What a person has drawn over in the text beside the page, as letters of its lines. */
import type { Range } from '@ra-atr/document';

/** Its text in the row, which has a number, marks and tools beside it. */
const textIn = (line: Element): Element => line.querySelector('[data-line-text]') ?? line;

/** How many letters of a line stand before that place of the document. */
function lettersBefore(line: Element, node: Node, offset: number): number {
	const before = (from: Element): number => {
		const range = document.createRange();
		range.selectNodeContents(from);
		range.setEnd(node, offset);
		return range.toString().length;
	};
	const cell = (node instanceof Element ? node : node.parentElement)?.closest('[data-cell]');
	if (!cell || !line.contains(cell)) return before(textIn(line));
	// The cells of a table are drawn apart from each other, and a tab stands between them in the text.
	const cells = [...line.querySelectorAll('[data-cell]')];
	const earlier = cells.slice(0, cells.indexOf(cell));
	return earlier.reduce((sum, { textContent }) => sum + textContent.length + 1, 0) + before(cell);
}

/**
 * The lines with the letters that are drawn over in each; none where nothing is. Null where the selection is elsewhere, as
 * in a field, and says nothing of this text.
 */
export function drawnIn(
	list: Element,
	selection: Selection | null,
): { line: number; range: Range }[] | null {
	const drawn = selection?.rangeCount ? selection.getRangeAt(0) : null;
	if (!drawn || !list.contains(drawn.commonAncestorContainer)) return null;
	if (drawn.collapsed) return [];
	const { startContainer, startOffset, endContainer, endOffset } = drawn;
	return [...list.querySelectorAll('[data-line]')].flatMap((line) => {
		if (!drawn.intersectsNode(line)) return [];
		const from = line.contains(startContainer)
			? lettersBefore(line, startContainer, startOffset)
			: 0;
		const to = line.contains(endContainer)
			? lettersBefore(line, endContainer, endOffset)
			: Infinity;
		return from < to ? [{ line: Number(line.getAttribute('data-line')), range: [from, to] }] : [];
	});
}

/** Draws over these words of a line, as a person would with the mouse. */
export function drawOver(line: Element, text: string, [from, to]: Range): void {
	const words = [...text.matchAll(/\S+/g)];
	const [first, last] = [words[from], words[to - 1]];
	if (!first || !last) return;
	const start = placeAt(line, first.index);
	const end = placeAt(line, last.index + last[0].length);
	if (start && end) getSelection()?.setBaseAndExtent(...start, ...end);
}

/** The place in the document that so many letters of the line stand before. */
function placeAt(line: Element, letters: number): [node: Node, offset: number] | null {
	const texts = document.createTreeWalker(textIn(line), NodeFilter.SHOW_TEXT);
	let left = letters;
	for (let node = texts.nextNode(); node; node = texts.nextNode()) {
		const { length } = node.textContent!;
		if (left <= length) return [node, left];
		left -= length;
	}
	return null;
}
