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
	ESTIMATED,
} from '../blocks.ts';
import type { Page, Point, Rect } from '../page.ts';
import { taggedIn } from '../tags.ts';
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
const pairs = (points: readonly Point[]) => points.map((p) => `${p.x},${p.y}`).join(' ');
const coords = (points: readonly Point[], conf?: number) =>
	`<Coords${attributes({ points: pairs(points), conf })}/>`;

const textEquiv = (text: string, confidence: number | null, indent: string) =>
	`${indent}<TextEquiv${attributes({ conf: confidence?.toFixed(3) })}>
${indent}  <Unicode>${escapeXml(text)}</Unicode>
${indent}</TextEquiv>`;

/** What a person has said of words, as Transkribus writes it: from which letter of the text on, and how many. */
function tagsIn(lines: readonly WrittenLine[]): string {
	let start = 0;
	return lines
		.flatMap((line) => {
			const own = taggedIn(line).map(
				({ kind, range: [from, to] }) =>
					` ${kind.replaceAll(' ', '_')} {offset:${start + from}; length:${to - from};}`,
			);
			start += line.text.length + 1;
			return own;
		})
		.join('');
}

/** `region` is the outline of a line whose place is not known: PAGE requires one, and it is somewhere in it. */
function textLine(line: WrittenLine, region: Rect, id: string, index: number): string {
	const { text, place, confidence } = line;
	const custom = `readingOrder {index:${index};}${tagsIn([line])}`;
	const comments = place?.isEstimate ? ESTIMATED : null;
	const outline = place ? coords(place.polygon ?? corners(place.rect)) : coords(corners(region), 0);
	const baseline = place?.baseline
		? `\n        <Baseline${attributes({ points: pairs(place.baseline) })}/>`
		: '';
	return `      <TextLine${attributes({ id, custom, comments })}>
        ${outline}${baseline}
${textEquiv(text, confidence, '        ')}
      </TextLine>`;
}

/** `page` is the outline of a block whose place is not known: PAGE requires one, and the text is somewhere in it. */
function region(block: WrittenBlock, page: Rect, i: number): string {
	const rect = blockRect(block);
	const outline = rect ? coords(corners(rect)) : coords(corners(page), 0);
	const hasPlaces = !!rect && block.lines.some(({ place }) => place);
	const custom = `readingOrder {index:${i};}${block.cls ? ` structure {type:${block.cls};}` : ''}${hasPlaces ? '' : tagsIn(block.lines)}`;
	if (block.lines.length === 0 && isPicture(block))
		return `    <ImageRegion${attributes({ id: `region_${i}`, custom })}>
      ${outline}
    </ImageRegion>`;
	// Where none of its lines has a place of its own, they are the region's text, a newline between two.
	const content = hasPlaces
		? block.lines.map((line, l) => textLine(line, rect, `line_r${i}_l${l}`, l)).join('\n')
		: textEquiv(blockText(block), null, '      ');
	return `    <TextRegion${attributes({ id: `region_${i}`, type: REGION_TYPE[classKey(block.cls)], custom })}>
      ${outline}
${content}
    </TextRegion>`;
}

export function writePageXml(page: Page, now: Date): string {
	const { size, area, turn, blocks } = onScan(page, { estimates: true });
	const about = attributes({
		imageFilename: page.name,
		imageWidth: size.width,
		imageHeight: size.height,
		// From -180 to 180.
		orientation: (turn > 180 ? turn - 360 : turn) || null,
	});
	const border = page.part
		? `    <Border>${coords(page.part.outline ?? corners(area))}</Border>\n`
		: '';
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
	const { title, date, reference } = page.about ?? {};
	const items = [
		...modelsOf(blocks).map((value) => ({
			type: 'processingStep',
			name: 'text recognition',
			value,
		})),
		...[
			{ type: 'other', name: 'title', value: title },
			{ type: 'other', name: 'date', value: date },
			{ type: 'other', name: 'reference code', value: reference },
		].filter(({ value }) => value),
	].map((item) => `\n    <MetadataItem${attributes(item)}/>`);

	return `<?xml version="1.0" encoding="UTF-8"?>
<PcGts xmlns="${NAMESPACE}"
       xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
       xsi:schemaLocation="${NAMESPACE} ${NAMESPACE}/pagecontent.xsd">
  <Metadata${attributes({ externalRef: page.source })}>
    <Creator>RA-ATR</Creator>
    <Created>${now.toISOString()}</Created>
    <LastChange>${now.toISOString()}</LastChange>${items.join('')}
  </Metadata>
  <Page${about}>
${border}${order}${note}${blocks.map((block, i) => region(block, area, i)).join('\n')}
  </Page>
</PcGts>
`;
}
