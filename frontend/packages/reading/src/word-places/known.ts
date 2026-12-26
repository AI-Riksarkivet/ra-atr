/** What is known of where a page's words stand before they are laid on its ink, and the words with what came of it. */
import {
	cellOfWords,
	classKey,
	type Line,
	type LineGroup,
	type LineWord,
	type Page,
	type Rect,
} from '@ra-atr/document';
import { carry, NO_PLACE, wordsIn } from '../carry.ts';
import type { LineToPlace } from './page.ts';

const drawn = ({ w, h }: { w: number; h: number }) => w > 0 && h > 0;

/** What is known of a line; null where nothing is: a block read by a server that says no more. */
function lineToPlace(line: Line, group: LineGroup): LineToPlace | null {
	if (!line.complete || line.text.trim() === '') return null;
	const { x, y, w, h, polygon } = line.bbox;
	if (!group.reader && drawn(line.bbox)) {
		const corners = [
			{ x, y },
			{ x: x + w, y },
			{ x: x + w, y: y + h },
			{ x, y: y + h },
		];
		return { words: wordsIn(line.text), outline: polygon?.length ? polygon : corners };
	}
	const near = carry(line.text, line.words ?? []).map(({ bbox }) => (drawn(bbox) ? bbox : null));
	if (!near.some(Boolean)) return null;
	const kind = classKey(group.blockClass);
	// What is written in a picture may stand anywhere in it: how large the picture is says nothing of it.
	const block = kind !== 'picture' &&
		group.rect && {
			id: group.id,
			rect: group.rect,
			lines: group.lineIds.length,
			table: kind === 'table',
		};
	const columns = block && block.table && { columns: cellOfWords(line.text) };
	return { words: wordsIn(line.text), near, ...(block && { block }), ...columns };
}

/** The page's lines whose words could be placed, with what is known of them. */
export const placeable = ({ groups, lines }: Pick<Page, 'groups' | 'lines'>) => {
	const byId = new Map(lines.map((line) => [line.id, line]));
	return groups.flatMap((group) =>
		group.lineIds.flatMap((id) => {
			const line = byId.get(id);
			const known = line && lineToPlace(line, group);
			return known ? [{ line, known }] : [];
		}),
	);
};

/** The line's words, each in its box; null for one that has no place. */
export const boxed = (
	{ text, words = [] }: Pick<Line, 'text' | 'words'>,
	boxes: readonly (Rect | null)[],
): LineWord[] =>
	carry(text, words).map((word, i) => ({ ...word, bbox: boxes[i] ?? { ...NO_PLACE } }));
