/** Reads ALTO, versions 2 to 4: what libraries and text recognition programs write. */
import { ESTIMATED } from '../blocks.ts';
import { type Rect } from '../page.ts';
import {
	hasArea,
	pageOf,
	placeIn,
	pointsIn,
	type ReadBlock,
	type ReadLine,
	sizeIn,
	type Transcription,
} from './blocks.ts';
import { all, first, numberIn, type XmlNode } from './xml.ts';

/** Its places are in tenths of a millimetre, 1200ths of an inch or pixels: all as parts of the page's size. */
export function readAlto(alto: XmlNode): Transcription[] {
	const description = first(alto, 'Description');
	const picture = first(description, 'sourceImageInformation', 'fileName')?.text.trim() || null;
	const model = modelIn(description);
	const labels = new Map(
		first(alto, 'Tags')?.children.map(({ attributes }) => [attributes['ID'], attributes['LABEL']]),
	);
	const pages = all(first(alto, 'Layout'), 'Page');
	return pages.map((page) => ({
		format: 'alto',
		picture,
		number: pages.length > 1 ? (numberIn(page, 'PHYSICAL_IMG_NR') ?? null) : null,
		size: sizeIn(page, 'WIDTH', 'HEIGHT'),
		...pageOf(blocksIn(page, labels, model)),
	}));
}

/** The model that a file of this app's own names, where there was one. */
function modelIn(description: XmlNode | undefined): string | null {
	const steps = all(description, 'Processing').filter(
		(step) => first(step, 'processingSoftware', 'softwareName')?.text.trim() === 'RA-ATR',
	);
	return steps.length === 1 ? first(steps[0], 'processingStepSettings')?.text.trim() || null : null;
}

/** Margins, the space between them and blocks of blocks have no text of their own. */
function blocksIn(
	node: XmlNode,
	labels: ReadonlyMap<string | undefined, string | undefined>,
	model: string | null,
): ReadBlock[] {
	const labelsOf = ({ attributes }: XmlNode) =>
		(attributes['TAGREFS']?.split(/\s+/) ?? []).flatMap((id) => labels.get(id) || []);
	const readLine = (node: XmlNode): ReadLine => {
		const line = lineIn(node);
		if (!line.place || !labelsOf(node).includes(ESTIMATED)) return line;
		return { ...line, place: { ...line.place, isEstimate: true } };
	};
	return node.children.flatMap((child): ReadBlock[] => {
		const [cls] = labelsOf(child);
		const about = { cls: cls ?? null, rect: rectIn(child), model };
		if (child.name === 'TextBlock')
			return [{ ...about, lines: all(child, 'TextLine').map(readLine) }];
		if (child.name === 'Illustration') return [{ ...about, cls: cls ?? 'Picture', lines: [] }];
		return blocksIn(child, labels, model);
	});
}

function lineIn(line: XmlNode): ReadLine {
	let text = '';
	const sure: number[] = [];
	for (const { name, attributes } of line.children) {
		if (name === 'SP') text += ' ';
		else if (name === 'HYP') text += attributes['CONTENT'] ?? '-';
		else if (name === 'String') {
			// Some programs leave the blank between two words out.
			if (text && !/\s$/.test(text)) text += ' ';
			text += attributes['CONTENT'] ?? '';
			const certainty = Number(attributes['WC']);
			if (attributes['WC'] && certainty >= 0 && certainty <= 1) sure.push(certainty);
		}
	}
	const rect = rectIn(line);
	const outline = placeIn(pointsIn(first(line, 'Shape', 'Polygon')?.attributes['POINTS']));
	return {
		text,
		place: rect ? { rect, polygon: outline?.polygon ?? null } : outline,
		confidence: sure.length > 0 ? sure.reduce((sum, value) => sum + value, 0) / sure.length : null,
	};
}

function rectIn(node: XmlNode): Rect | null {
	const [x, y, w, h] = ['HPOS', 'VPOS', 'WIDTH', 'HEIGHT'].map((name) => numberIn(node, name));
	const rect = { x: x ?? NaN, y: y ?? NaN, w: w ?? 0, h: h ?? 0 };
	return hasArea(rect) && rect.x === rect.x && rect.y === rect.y ? rect : null;
}
