/** ALTO 4.4 (https://www.loc.gov/standards/alto/), the libraries' format for text with its place on the page. */
import { blockRect, isPicture, modelsOf, onScan, type WrittenLine } from '../blocks.ts';
import type { Page, Rect } from '../page.ts';
import { attributes, escapeXml } from '../xml.ts';

const position = (rect: Rect | null | undefined): string =>
	rect ? attributes({ HPOS: rect.x, VPOS: rect.y, WIDTH: rect.w, HEIGHT: rect.h }) : '';

/** ALTO's word for a page of an opening. */
const POSITION = { left: 'Left', right: 'Right' } as const;

const tagId = (cls: string) => `class_${cls.replace(/[^A-Za-z0-9_.-]/g, '_')}`;

function textLine(line: WrittenLine, id: string): string {
	const { text, place, confidence } = line;
	// A line's place is known, a word's is not: the line is one string, so that no word gets a box nobody measured.
	// Without a place there is nothing to keep apart, and the words are written as the strings they are, each as sure as
	// its line. Those of a table stay in one, with the tabs between its cells.
	const isOne = place || text.includes('\t');
	const sure = attributes({ WC: confidence?.toFixed(3) });
	const strings = isOne
		? `<String${attributes({ CONTENT: text })}${position(place?.rect)}${sure}/>`
		: text
				.split(/\s+/)
				.filter(Boolean)
				.map((word) => `<String${attributes({ CONTENT: word })}${sure}/>`)
				.join('<SP/>');
	const shape = place?.polygon
		? `<Shape><Polygon POINTS="${place.polygon.map((p) => `${p.x},${p.y}`).join(' ')}"/></Shape>`
		: '';
	return `          <TextLine ID="${id}"${position(place?.rect)}>${shape}${strings}</TextLine>`;
}

export function writeAlto(page: Page, now: Date): string {
	const { size, area, turn, blocks } = onScan(page);
	const side = page.part?.side;
	const about = attributes({
		ID: 'page_0',
		PHYSICAL_IMG_NR: page.pageNumber ?? 1,
		WIDTH: size.width,
		HEIGHT: size.height,
		POSITION: side && POSITION[side],
		// How far the writing is turned the other way.
		ROTATION: turn || null,
	});
	const classes = [...new Set(blocks.flatMap(({ cls }) => (cls ? [cls] : [])))];

	const body = blocks.map((block, i) => {
		const place = `${attributes({ TAGREFS: block.cls ? tagId(block.cls) : null })}${position(blockRect(block))}`;
		if (block.lines.length === 0 && isPicture(block))
			return `        <Illustration ID="block_${i}"${place}/>`;
		const lines = block.lines.map((line, l) => textLine(line, `block_${i}_line_${l}`)).join('\n');
		return `        <TextBlock ID="block_${i}"${place}>\n${lines}\n        </TextBlock>`;
	});

	const processing = [null, ...modelsOf(blocks)]
		.filter((model, _, all) => model !== null || all.length === 1)
		.map(
			(model, i) => `    <Processing ID="proc_${i}">
      <processingDateTime>${now.toISOString()}</processingDateTime>${
				model
					? `\n      <processingStepDescription>text recognition</processingStepDescription>\n      <processingStepSettings>${escapeXml(model)}</processingStepSettings>`
					: ''
			}
      <processingSoftware>
        <softwareName>RA-ATR</softwareName>
      </processingSoftware>
    </Processing>`,
		);

	return `<?xml version="1.0" encoding="UTF-8"?>
<alto xmlns="http://www.loc.gov/standards/alto/ns-v4#"
      xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
      xsi:schemaLocation="http://www.loc.gov/standards/alto/ns-v4# http://www.loc.gov/standards/alto/v4/alto-4-4.xsd">
  <Description>
    <MeasurementUnit>pixel</MeasurementUnit>
    <sourceImageInformation>
      <fileName>${escapeXml(page.name)}</fileName>${
				page.source ? `\n      <fileIdentifier>${escapeXml(page.source)}</fileIdentifier>` : ''
			}
    </sourceImageInformation>
${processing.join('\n')}
  </Description>
${
	classes.length
		? `  <Tags>\n${classes
				.map(
					(cls) =>
						`    <OtherTag${attributes({ ID: tagId(cls), LABEL: cls, TYPE: 'block class' })}/>`,
				)
				.join('\n')}\n  </Tags>\n`
		: ''
}  <Layout>
    <Page${about}>
      <PrintSpace${position(area)}>
${body.join('\n')}
      </PrintSpace>
    </Page>
  </Layout>
</alto>
`;
}
