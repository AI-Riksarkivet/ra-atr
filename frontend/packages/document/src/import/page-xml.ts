/** Reads PAGE XML, all versions of it: what Transkribus, eScriptorium and other transcription tools write. */
import { classKey, ESTIMATED, isPicture } from '../blocks.ts';
import { type Point, type Rect } from '../page.ts';
import { tagKind, withTag, wordsTouched, type Tag } from '../tags.ts';
import {
	pageOf,
	placeIn,
	pointsIn,
	type ReadBlock,
	type ReadLine,
	sizeIn,
	type Transcription,
} from './blocks.ts';
import { all, first, numberIn, type XmlNode } from './xml.ts';

/** What PAGE calls the kinds of region, by this app's names. The others keep their own. */
const CLASSES: Readonly<Record<string, string>> = {
	paragraph: 'Text',
	heading: 'Section-Header',
	header: 'Page-Header',
	footer: 'Page-Footer',
	caption: 'Caption',
	footnote: 'Footnote',
	'toc-entry': 'TOC',
};
/** These say nothing. */
const NONE = ['', 'default', 'other'];

export function readPageXml(file: XmlNode): Transcription[] {
	const page = first(file, 'Page');
	if (!page) return [];
	const models = all(first(file, 'Metadata'), 'MetadataItem').flatMap(({ attributes }) =>
		attributes['type'] === 'processingStep' ? [attributes['value'] ?? ''] : [],
	);
	const model = models.length === 1 ? models[0] || null : null;
	return [
		{
			format: 'page',
			picture: page.attributes['imageFilename']?.trim() || null,
			number: null,
			size: sizeIn(page, 'imageWidth', 'imageHeight'),
			...pageOf(inOrder(page).flatMap((region) => blocksIn(region, model))),
		},
	];
}

/** Which place in the order the custom attribute of a region or a line gives it. */
const indexIn = ({ attributes }: XmlNode): number | undefined => {
	const [, index] = /readingOrder\s*\{[^}]*?index:\s*(\d+)/.exec(attributes['custom'] ?? '') ?? [];
	return index === undefined ? undefined : Number(index);
};

/** The page's regions, in the order that the file gives, and those that it leaves out after them as they come. */
function inOrder(page: XmlNode): XmlNode[] {
	const named: string[] = [];
	const walk = (node: XmlNode): void => {
		const ref = node.attributes['regionRef'];
		if (ref) named.push(ref);
		const isIndexed = node.children.every((child) => numberIn(child, 'index') !== undefined);
		const children = isIndexed
			? node.children.toSorted((a, b) => numberIn(a, 'index')! - numberIn(b, 'index')!)
			: node.children;
		children.forEach(walk);
	};
	const order = first(page, 'ReadingOrder');
	if (order) walk(order);
	const place = new Map(named.map((id, i) => [id, i]));
	const regions = page.children.filter(({ name }) => name.endsWith('Region'));
	const placeOf = (region: XmlNode): number =>
		place.get(region.attributes['id'] ?? '') ?? (order ? Infinity : (indexIn(region) ?? Infinity));
	return regions.toSorted((a, b) =>
		placeOf(a) < placeOf(b) ? -1 : placeOf(a) > placeOf(b) ? 1 : 0,
	);
}

function blocksIn(region: XmlNode, model: string | null): ReadBlock[] {
	const rect = placeIn(outlineOf(region))?.rect ?? null;
	const inner = region.children.filter(({ name }) => name.endsWith('Region'));
	if (region.name === 'TableRegion')
		return [{ cls: 'Table', rect, model, lines: rowsIn([...all(region, 'TableCell'), ...inner]) }];
	if (region.name !== 'TextRegion')
		return [
			...(/^(Image|Graphic|Map)Region$/.test(region.name)
				? [{ cls: pictureIn(region), rect, model, lines: [] }]
				: []),
			...inner.flatMap((child) => blocksIn(child, model)),
		];
	const lines = linesIn(region);
	// Lines without places are written as the text of their region, one below the other. Its outline is then the page's.
	const isWhole = lines.length === 0;
	const own = isWhole
		? textOf(region)
				.split('\n')
				.map((text, i, all): ReadLine => {
					const start = all.slice(0, i).reduce((sum, { length }) => sum + length + 1, 0);
					return { text, place: null, confidence: null, tags: tagsIn(region, text, start) };
				})
		: lines;
	return [
		{ cls: classIn(region), rect: isWhole && isSomewhere(region) ? null : rect, model, lines: own },
		...inner.flatMap((child) => blocksIn(child, model)),
	];
}

function classIn({ attributes }: XmlNode): string | null {
	const [, said] = /structure\s*\{[^}]*?type:\s*([^;}]*)/.exec(attributes['custom'] ?? '') ?? [];
	const word = (said ?? attributes['type'] ?? '').replace(/\\u([\da-f]{4})/gi, ' ').trim();
	return NONE.includes(classKey(word)) ? null : (CLASSES[classKey(word)] ?? word);
}

/** What a picture is said to be. */
function pictureIn(region: XmlNode): string {
	const cls = classIn(region);
	if (cls && isPicture({ cls })) return cls;
	return region.name === 'MapRegion' ? 'Map' : 'Picture';
}

/** Its outline is that of what it is somewhere in: where it stands itself was not known when the file was written. */
const isSomewhere = (node: XmlNode): boolean => first(node, 'Coords')?.attributes['conf'] === '0';

/** The words that a tool has tagged in a text, which begins at the letter `start` of what the element has. */
function tagsIn({ attributes }: XmlNode, text: string, start = 0): Tag[] | undefined {
	let tags: Tag[] | undefined;
	for (const [, name, said] of (attributes['custom'] ?? '').matchAll(/([^\s{}]+)\s*\{([^}]*)\}/g)) {
		const [offset, length] = ['offset', 'length'].map((of) =>
			Number(new RegExp(`(?:^|[\\s;])${of}:\\s*(\\d+)`).exec(said!)?.[1] ?? NaN),
		);
		const kind = tagKind(name!.replaceAll('_', ' '));
		if (!kind || !(length! > 0) || !(offset! >= 0)) continue;
		const [from, to] = [offset! - start, offset! - start + length!];
		const words = to > 0 && from < text.length ? wordsTouched(text, [from, to]) : null;
		if (words) tags = withTag({ text, tags }, words, kind);
	}
	return tags;
}

/** Only this app's own guess. Where somebody has given the line a baseline since, they have seen to its place. */
const isEstimate = (line: XmlNode): boolean =>
	line.attributes['comments'] === ESTIMATED &&
	!line.children.some(({ name }) => name === 'Baseline');

function linesIn(region: XmlNode): ReadLine[] {
	const lines = all(region, 'TextLine');
	const isIndexed = lines.every((line) => indexIn(line) !== undefined);
	return (isIndexed ? lines.toSorted((a, b) => indexIn(a)! - indexIn(b)!) : lines).map((line) => {
		const text = textOf(line).replaceAll('\n', ' ');
		return {
			text,
			place: isSomewhere(line) ? null : placeOf(line),
			confidence: numberIn(bestIn(line), 'conf') ?? null,
			tags: tagsIn(line, text),
		};
	});
}

/** The rows of a table, a tab between two cells. */
function rowsIn(cells: readonly XmlNode[]): ReadLine[] {
	const rows: { texts: string[]; places: Rect[] }[] = [];
	for (const cell of cells) {
		const role = first(cell, 'Roles', 'TableCellRole');
		const row = numberIn(cell, 'row') ?? numberIn(role, 'rowIndex') ?? 0;
		const column = numberIn(cell, 'col') ?? numberIn(role, 'columnIndex') ?? 0;
		const lines = linesIn(cell);
		const text = lines.length > 0 ? lines.map((line) => line.text).join(' ') : textOf(cell);
		const { texts, places } = (rows[row] ??= { texts: [], places: [] });
		texts[column] = text.replace(/\s+/g, ' ').trim();
		const place = placeIn(outlineOf(cell));
		if (place) places.push(place.rect);
	}
	return rows.flatMap(({ texts, places }): ReadLine[] => {
		const corners = places.flatMap(({ x, y, w, h }) => [
			{ x, y },
			{ x: x + w, y: y + h },
		]);
		const rect = placeIn(corners)?.rect;
		const text = Array.from(texts, (cell) => cell ?? '').join('\t');
		return [{ text, place: rect ? { rect, polygon: null } : null, confidence: null }];
	});
}

function pointsOf(node: XmlNode | undefined): Point[] {
	const points = pointsIn(node?.attributes['points']);
	// As it was written until 2013.
	return points.length > 0
		? points
		: all(node, 'Point').map((point) => ({
				x: numberIn(point, 'x') ?? 0,
				y: numberIn(point, 'y') ?? 0,
			}));
}

const outlineOf = (node: XmlNode): Point[] => pointsOf(first(node, 'Coords'));

/** Where a line stands, and what its letters stand on. */
function placeOf(line: XmlNode): ReadLine['place'] {
	const place = placeIn(outlineOf(line));
	const baseline = pointsOf(first(line, 'Baseline'));
	return (
		place && {
			...place,
			...(baseline.length > 1 && { baseline }),
			...(isEstimate(line) && { isEstimate: true }),
		}
	);
}

/** Of several readings of the same line, the one that the file puts first. */
const bestIn = (node: XmlNode): XmlNode | undefined =>
	all(node, 'TextEquiv').toSorted(
		(a, b) => (numberIn(a, 'index') ?? 0) - (numberIn(b, 'index') ?? 0),
	)[0];

function textOf(node: XmlNode): string {
	const best = bestIn(node);
	const text = first(best, 'Unicode')?.text || first(best, 'PlainText')?.text;
	return (
		text ??
		all(node, 'Word')
			.map((word) => textOf(word).trim())
			.join(' ')
	);
}
