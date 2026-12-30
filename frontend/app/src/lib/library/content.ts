/**
 * What was read on a page, apart from its picture: what a new reading takes the place of, and what brings it back. With
 * it goes the part of the scan that the page was, which the places of what was read are in.
 */
import type { ImageDocument, Line } from '#lib/types.ts';
import { plain } from './plain.ts';

export type Content = Pick<
	ImageDocument,
	| 'part'
	| 'imageSize'
	| 'groups'
	| 'groupCounter'
	| 'lines'
	| 'lineCounter'
	| 'reads'
	| 'readCounter'
	| 'nothingFound'
	| 'failure'
	| 'made'
	| 'arrangedByHand'
>;

/** Its lines as they are read: block by block. */
export function linesInOrder({ groups, lines }: Pick<Content, 'groups' | 'lines'>): Line[] {
	const byId = new Map(lines.map((line) => [line.id, line]));
	return groups.flatMap(({ lineIds }) => lineIds.flatMap((id) => byId.get(id) ?? []));
}

/** A copy of what is on the page. */
export const contentOf = ({
	part,
	imageSize,
	groups,
	groupCounter,
	lines,
	lineCounter,
	reads,
	readCounter,
	nothingFound,
	failure,
	made,
	arrangedByHand,
}: Content): Content =>
	plain({
		part,
		imageSize,
		groups,
		groupCounter,
		lines,
		lineCounter,
		reads,
		readCounter,
		nothingFound,
		failure,
		made,
		arrangedByHand,
	});

/**
 * Have the words and the outlines of these lines as lists that nothing changes (`frozen`). They are plain data, and not
 * yet on a page: nothing is copied here, as a volume may have a hundred thousand lines.
 */
export function freezeLists(lines: readonly Pick<Line, 'words' | 'bbox'>[]): void {
	for (const { words, bbox } of lines) {
		Object.freeze(words);
		Object.freeze(bbox.polygon);
		Object.freeze(bbox.baseline);
	}
}

/** Put it on the page again, in place of what is there. */
export function putBack(page: Content, content: Content): void {
	const copy = plain(content);
	freezeLists(copy.lines);
	Object.assign(page, copy);
}
