/** Where on the page the places of a search stand, to be marked there as with a highlighter. */
import { boundsOf, readerLineIds, type Find, type Page } from '@ra-atr/document';
import type { Found } from './marks.ts';
import type { PageTarget } from './page-marks.ts';

/** The words of each find, or its line where no more is known. A line of a page reader's has no place of its own. */
export function foundOn(
	{ groups, lines }: Pick<Page, 'groups' | 'lines'>,
	finds: readonly Find[],
): Found[] {
	const byId = new Map(lines.map((line) => [line.id, line]));
	const placeless = readerLineIds(groups);
	return finds.flatMap((find): Found[] => {
		const line = byId.get(find.line);
		if (!line) return [];
		const drawn = (line.placed ? find.words : [])
			.map((word) => ({ rect: line.words![word]!.bbox, word: { line: line.id, word } }))
			.filter(({ rect }) => rect.w > 0);
		return drawn.length > 0 || placeless.has(line.id) ? drawn : [{ rect: line.bbox, word: null }];
	});
}

/** A line or a region that somebody else points out to the person: it is marked like what they search for. */
export function pointedOutOn(
	page: Pick<Page, 'groups' | 'lines'>,
	{ group: id, line: at }: PageTarget,
): Found[] {
	if (at !== null) {
		const words = page.lines.find((line) => line.id === at)?.words?.map((_, i) => i) ?? [];
		return foundOn(page, [{ group: id, line: at, range: [0, 0], words }]);
	}
	const group = page.groups.find((group) => group.id === id);
	const lines = page.lines.filter((line) => group?.lineIds.includes(line.id));
	const rect = group && (group.rect ?? boundsOf(lines.map(({ bbox }) => bbox)));
	return rect ? [{ rect, word: null, isRegion: true }] : [];
}
