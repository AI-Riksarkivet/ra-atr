/** From the blocks that a file has to a page: the other way round from `writtenBlocks`. */
import { placeBetween } from '../between.ts';
import { classKey, isRead, keptLines, type WrittenBlock, type WrittenLine } from '../blocks.ts';
import {
	boundsOf,
	type Line,
	type LineGroup,
	type LineWord,
	type Point,
	type Rect,
	type Size,
} from '../page.ts';
import { numberIn, type XmlNode } from './xml.ts';

/** A page's text as it was found in a file. */
export interface Transcription {
	/** What the file is written in, by the name that the format has for an export. */
	format: 'page' | 'alto' | 'txt' | 'pdf';
	/** The file name of the picture that it says it was written from. */
	picture: string | null;
	/** Which page it is, in a file with several. */
	number: number | null;
	/** The size of the picture that its places are given for; null where it does not say. */
	size: Size | null;
	/** In reading order. A block without places for its single lines is one of a page reader's. */
	groups: LineGroup[];
	lines: Line[];
}

export type ReadLine = Omit<WrittenLine, 'id'>;
export type ReadBlock = Omit<WrittenBlock, 'name' | 'lines'> & { lines: ReadLine[] };

/**
 * The words of a line in a box, side by side, each as wide as its letters make it. This is where to look for them: where
 * they stand, the picture tells.
 */
function sideBySide(text: string, { x, w, ...row }: Rect): LineWord[] {
	const letter = w / Math.max(1, text.length);
	return [...text.matchAll(/\S+/g)].map(({ 0: word, index }) => ({
		text: word,
		bbox: { ...row, x: Math.round(x + index * letter), w: Math.round(word.length * letter) },
	}));
}

/** The groups and lines for these blocks. One without text is left out, but for a picture. */
export function pageOf(blocks: readonly ReadBlock[]): Pick<Transcription, 'groups' | 'lines'> {
	const lines: Line[] = [];
	const groups = blocks.flatMap((block): LineGroup[] => {
		const isTable = classKey(block.cls) === 'table';
		const written = isTable ? keptLines(block.lines) : block.lines.filter(isRead);
		const isPicture = classKey(block.cls) === 'picture' && block.rect !== null;
		if (written.length === 0 && !isPicture) return [];
		// Where none of its lines has a place, the file says at most where the block is.
		const placeOf = ({ place }: ReadLine) => (place?.isEstimate ? null : place);
		const isWhole = !written.some(placeOf);
		const rect =
			block.rect ?? boundsOf(written.flatMap(({ place }) => (place ? [place.rect] : [])));
		const own = written.map((line, i): Line => {
			const { text, confidence, tags } = line;
			const place = placeOf(line);
			return {
				id: lines.length + i,
				bbox: {
					...(place?.rect ?? rect ?? { x: 0, y: 0, w: 0, h: 0 }),
					confidence: place ? 1 : 0,
					...(place?.polygon && { polygon: place.polygon }),
					...(place?.baseline && { baseline: place.baseline }),
				},
				text: isTable ? text.replace(/^ +| +$/g, '') : text.trim(),
				confidence: confidence ?? 0,
				complete: true,
				...(tags?.length && { tags }),
				...(line.place?.isEstimate && { words: sideBySide(text, line.place.rect) }),
			};
		});
		const group: LineGroup = {
			id: '',
			name: '',
			lineIds: own.map(({ id }) => id),
			collapsed: false,
			...(isWhole && { reader: true }),
			...(rect && { rect }),
			...(block.cls && { blockClass: block.cls }),
			...(block.model && { model: block.model }),
		};
		// One without a place stands somewhere between those beside it.
		for (const { id, bbox } of own)
			if (!isWhole && bbox.confidence === 0)
				Object.assign(bbox, placeBetween({ lines: own }, group, id));
		lines.push(...own);
		return [group];
	});
	return { groups: groups.map((group, i) => ({ ...group, id: `group-${i + 1}` })), lines };
}

/** `x,y x,y` as today, and `x y x y` as in older files. */
export function pointsIn(text: string | undefined): Point[] {
	const numbers = (text?.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
	return Array.from({ length: numbers.length >> 1 }, (_, i) => ({
		x: numbers[2 * i]!,
		y: numbers[2 * i + 1]!,
	}));
}

/** Where a line with this outline stands: the outline itself only where it is more than a box. */
export function placeIn(points: readonly Point[]): ReadLine['place'] {
	const rect = boundsOf(points.map((point) => ({ ...point, w: 0, h: 0 })));
	if (!rect || rect.w <= 0 || rect.h <= 0) return null;
	const isBox = points.every(
		({ x, y }) =>
			(x === rect.x || x === rect.x + rect.w) && (y === rect.y || y === rect.y + rect.h),
	);
	return { rect, polygon: isBox || points.length < 3 ? null : [...points] };
}

/** The size that these two attributes give. */
export function sizeIn(node: XmlNode, width: string, height: string): Size | null {
	const [w, h] = [numberIn(node, width), numberIn(node, height)];
	return w && h ? { width: w, height: h } : null;
}

export const hasArea = (rect: Rect | null): rect is Rect => !!rect && rect.w > 0 && rect.h > 0;
