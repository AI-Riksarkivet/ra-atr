/** The text of a file as the app keeps it: its places in the pixels of the scan, its blocks named as those that are read. */
import type { Size } from '@ra-atr/document';
import { t } from '#lib/i18n.svelte.ts';
import type { Content } from '#lib/library/content.ts';
import { readerName } from '#lib/reader-document.ts';
import type { BBox, Line, LineGroup, Made, Point, Rect } from '#lib/types.ts';
import type { FoundText } from './match.ts';

/** A smaller copy has another size. A picture that was cropped or turned has another shape, and its places say nothing. */
const SAME_SHAPE = 1.05;

export function isSameShape(one: Size, other: Size): boolean {
	const off = (one.width * other.height) / (other.width * one.height);
	return Math.max(off, 1 / off) <= SAME_SHAPE;
}

/** How the places in a picture of the one size are found in that of the other; null where it is another picture. */
function scaleFrom(from: Size | null, to: Size | null): [across: number, down: number] | null {
	if (!from || !to) return [1, 1];
	return isSameShape(from, to) ? [to.width / from.width, to.height / from.height] : null;
}

/**
 * These texts as one, the text of a whole scan of that `size`. Where the places in a file are those of another picture
 * the text comes without them, as plain text does.
 */
export function contentOfScan(texts: readonly FoundText[], size: Size | null, made: Made): Content {
	const groups: LineGroup[] = [];
	const lines: Line[] = [];
	for (const text of texts) {
		const scale = scaleFrom(text.size, size);
		const point = ({ x, y }: Point): Point => ({
			x: Math.round(x * (scale?.[0] ?? 0)),
			y: Math.round(y * (scale?.[1] ?? 0)),
		});
		const rect = ({ x, y, w, h }: Rect): Rect => {
			const [from, to] = [point({ x, y }), point({ x: x + w, y: y + h })];
			return { ...from, w: to.x - from.x, h: to.y - from.y };
		};
		const box = ({ polygon, baseline, ...bbox }: BBox): BBox => ({
			...bbox,
			...rect(bbox),
			...(scale
				? {
						...(polygon && { polygon: polygon.map(point) }),
						...(baseline && { baseline: baseline.map(point) }),
					}
				: { confidence: 0 }),
		});
		const first = lines.length;
		for (const { rect: where, ...group } of text.groups) {
			const n = groups.length + 1;
			const id = `group-${n}`;
			groups.push({
				...group,
				id,
				name: group.blockClass ? readerName(group.blockClass, id) : t('group.name', { n }),
				lineIds: group.lineIds.map((line) => first + line),
				...(scale ? where && { rect: rect(where) } : { reader: true }),
			});
		}
		lines.push(
			...text.lines.map(({ words, ...line }) => ({
				...line,
				id: first + line.id,
				bbox: box(line.bbox),
				// Where to look for them, and no more than that.
				...(scale && words && { words: words.map((word) => ({ ...word, bbox: rect(word.bbox) })) }),
			})),
		);
	}
	return {
		groups,
		lines,
		groupCounter: groups.length,
		lineCounter: lines.length,
		made,
		...(size && { imageSize: size }),
	};
}

/** Whether anything is known of where on the picture it stands. */
export const hasPlaces = ({ groups }: Pick<Content, 'groups'>): boolean =>
	groups.some(({ reader, rect }) => !reader || rect);
