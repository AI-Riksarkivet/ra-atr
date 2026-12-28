/**
 * The other texts of a page (`TextVersion`), by the text that stands in each: which of a scan's are a page's, and how one
 * stands on it, since the scan may have been made into other pages after it was read.
 */
import { isSamePart, isWorkedOn, partSize, wholeOf, type Part } from '@ra-atr/document';
import { titleOf } from '@ra-atr/reading';
import { moveText } from '#lib/scans/move-text.ts';
import type { ImageDocument, TextVersion } from '#lib/types.ts';
import { linesInOrder, type Content } from './content.ts';
import { plain } from './plain.ts';

const modelsIn = ({ groups }: Content): string[] => [
	...new Set(groups.flatMap(({ model }) => model ?? [])),
];

/** What is known of a text, as of the ones that are kept as versions. */
export const aboutText = (text: Content): Omit<TextVersion, 'id'> => ({
	...(text.part && { part: text.part }),
	...(text.made && { made: text.made }),
	models: modelsIn(text),
	lines: text.lines.length,
	seen: text.lines.filter(isWorkedOn).length,
});
export const versionOf = (text: Content, id: string): TextVersion => ({ id, ...aboutText(text) });

/**
 * Where the text of a page is from: the models that have read it, each in a line, or this. A model is told by what it is
 * called: it is the same one in the browser and on a server.
 */
export type Origin = string;
export const FROM_FILES: Origin = '\n';
/** What texts of several pages have in common: that the same models have read them, or that they were loaded. */
export const originOf = ({ made, models }: Pick<TextVersion, 'made' | 'models'>): Origin =>
	made?.file === undefined ? models.map(titleOf).join('\n') : FROM_FILES;

/** So much of a page a text is of that is one of the page's. That of one half of an opening is none of the whole. */
const COVERS = 2 / 3;

/** Whether a text of that part of the scan is one of the page's. */
export function isOn(part: Part | undefined, page: Pick<ImageDocument, 'part'>): boolean {
	if (!part || isSamePart(part, page.part)) return true;
	const [a, b] = [part.rect, (page.part ?? wholeOf(part.scan)).rect];
	const width = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
	const height = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
	return Math.max(0, width) * Math.max(0, height) >= COVERS * b.w * b.h;
}

/** The text as it is on the page: without the lines that stand on another one now. */
export function textOn(
	text: Content,
	page: Pick<ImageDocument, 'part' | 'imageSize' | 'arrangedByHand'>,
): Content {
	const { part, imageSize, arrangedByHand } = page;
	const own = plain({ part, imageSize, arrangedByHand });
	const scan = (text.part ?? own.part)?.scan;
	// Both are of the scan as it is, or of the same part of it.
	if (!scan || isSamePart(text.part, own.part))
		return { ...text, ...own, imageSize: own.imageSize ?? text.imageSize };
	const to = own.part ?? wholeOf(scan);
	const [moved] = moveText([{ ...text, part: text.part ?? wholeOf(scan) }], [to]);
	return { ...text, ...moved, ...own, imageSize: partSize(to) };
}

/** Whether the same models say the same again, as they do of the same picture. */
export function isSameAgain(...both: [one: Content, other: Content]): boolean {
	const [one, other] = both.map((text) =>
		JSON.stringify([modelsIn(text), linesInOrder(text).map(({ text }) => text)]),
	);
	return one === other;
}
