/** PAGE XML 2019-07-15 (https://github.com/PRImA-Research-Lab/PAGE-XML), the format of transcription tools. */
import {
	blockRect,
	blockText,
	classKey,
	isPicture,
	modelsOf,
	onScan,
	type WrittenBlock,
	type WrittenLine,
} from '../blocks.ts';
import type { Page, Point, Rect } from '../page.ts';
import { attributes, escapeXml } from '../xml.ts';

const NAMESPACE = 'http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15';

/** The kinds of text region PAGE knows, by the page reader's classes. */
const REGION_TYPE: Readonly<Record<string, string>> = {
	text: 'paragraph',
	title: 'heading',
	'section-header': 'heading',
	caption: 'caption',
	footnote: 'footnote',
	marginalia: 'marginalia',
	'page-header': 'header',
	'page-footer': 'footer',
	'page-number': 'page-number',
	toc: 'TOC-entry',
};

const corners = ({ x, y, w, h }: Rect): Point[] => [
	{ x, y },
	{ x: x + w, y },
	{ x: x + w, y: y + h },
	{ x, y: y + h },
];
const coords = (points: readonly Point[], conf?: number) =>
	`<Coords${attributes({ points: points.map((p) => `${p.x},${p.y}`).join(' '), conf })}/>`;

const textEquiv = (text: string, confidence: number | null, indent: string) =>
	`${indent}<TextEquiv${attributes({ conf: confidence?.toFixed(3) })}>
${indent}  <Unicode>${escapeXml(text)}</Unicode>
${indent}</TextEquiv>`;

/** `region` is the outline of a line whose place is not known: PAGE requires one, and it is somewhere in it. */
function textLine(
	{ text, place, confidence }: WrittenLine,
	region: Rect,
	id: string,
	index: number,
): string {
	const outline = place ? coords(place.polygon ?? corners(place.rect)) : coords(corners(region), 0);
	return `      <TextLine id="${id}" custom="readingOrder {index:${index};}">
        ${outline}
${textEquiv(text, confidence, '        ')}
      </TextLine>`;
}

/** `page` is the outline of a block whose place is not known: PAGE requires one, and the text is somewhere in it. */
function region(block: WrittenBlock, page: Rect, i: number): string {
	const rect = blockRect(block);
	const outline = rect ? coords(corners(rect)) : coords(corners(page), 0);
	const custom = `readingOrder {index:${i};}${block.cls ? ` structure {type:${block.cls};}` : ''}`;
	if (block.lines.length === 0 && isPicture(block))
		return `    <ImageRegion${attributes({ id: `region_${i}`, custom })}>
      ${outline}
    </ImageRegion>`;
	// Where none of its lines has a place of its own, they are the region's text, a newline between two.
	const content =
		rect && block.lines.some(({ place }) => place)
			? block.lines.map((line, l) => textLine(line, rect, `line_r${i}_l${l}`, l)).join('\n')
			: textEquiv(blockText(block), null, '      ');
	return `    <TextRegion${attributes({ id: `region_${i}`, type: REGION_TYPE[classKey(block.cls)], custom })}>
      ${outline}
${content}
    </TextRegion>`;
}

export function writePageXml(page: Page, now: Date): string {
	const { size, area, turn, blocks } = onScan(page);
	const about = attributes({
		imageFilename: page.name,
		imageWidth: size.width,
		imageHeight: size.height,
		// From -180 to 180.
		orientation: (turn > 180 ? turn - 360 : turn) || null,
	});
	const border = page.part ? `    <Border>${coords(corners(area))}</Border>\n` : '';
	const unplaced = blocks.filter((block) => !blockRect(block)).length;

	const order = blocks.length
		? `    <ReadingOrder>
      <OrderedGroup id="reading_order">
${blocks.map((_, i) => `        <RegionRefIndexed index="${i}" regionRef="region_${i}"/>`).join('\n')}
      </OrderedGroup>
    </ReadingOrder>
`
		: '';
	const note = unplaced
		? `    <!-- Where the text of ${unplaced} region${unplaced === 1 ? '' : 's'} stands is not known: ${unplaced === 1 ? 'it has' : 'they have'} the outline of the page, with conf="0" -->\n`
		: '';
	const models = modelsOf(blocks).map(
		(model) =>
			`\n    <MetadataItem${attributes({ type: 'processingStep', name: 'text recognition', value: model })}/>`,
	);

	return `<?xml version="1.0" encoding="UTF-8"?>
<PcGts xmlns="${NAMESPACE}"
       xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
       xsi:schemaLocation="${NAMESPACE} ${NAMESPACE}/pagecontent.xsd">
  <Metadata${attributes({ externalRef: page.source })}>
    <Creator>RA-ATR</Creator>
    <Created>${now.toISOString()}</Created>
    <LastChange>${now.toISOString()}</LastChange>${models.join('')}
  </Metadata>
  <Page${about}>
${border}${order}${note}${blocks.map((block, i) => region(block, area, i)).join('\n')}
  </Page>
</PcGts>
`;
}
