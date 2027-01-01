/** ALTO 4.4 (https://www.loc.gov/standards/alto/), the libraries' format for text with its place on the page. */
import { blockRect, ESTIMATED, isPicture, modelsOf, onScan, type WrittenLine } from '../blocks.ts';
import type { Page, Rect } from '../page.ts';
import { cutLinesOf, type CutLine } from '../whole-words.ts';
import { attributes, escapeXml } from '../xml.ts';

const position = (rect: Rect | null | undefined): string =>
	rect ? attributes({ HPOS: rect.x, VPOS: rect.y, WIDTH: rect.w, HEIGHT: rect.h }) : '';

/** ALTO's word for a page of an opening. */
const POSITION = { left: 'Left', right: 'Right' } as const;

/** No class can have this name: theirs begin with `class_`. */
const ESTIMATED_ID = 'estimated_place';

const tagId = (cls: string) => `class_${cls.replace(/[^A-Za-z0-9_.-]/g, '_')}`;

/** A piece of a line, and the whole word that it is the first or the second part of. */
interface AltoString {
	text: string;
	part?: 'HypPart1' | 'HypPart2';
	word?: string | undefined;
}

/** The line with a string of its own for each part of a word that is cut, and what stands between them. */
function piecesOf(text: string, { goesOnWith, cut }: CutLine): AltoString[] {
	const stop = cut?.mark ?? text.length;
	const start = goesOnWith ? Math.min(/^\s*\S+/.exec(text)![0].length, stop) : 0;
	// One word that goes over both ends of its line is a second part, and no first one.
	const from = cut && cut.from >= start ? cut.from : stop;
	const all: AltoString[] = [
		{ text: text.slice(0, start), part: 'HypPart2', word: goesOnWith },
		{ text: text.slice(start, from) },
		{ text: text.slice(from, stop), part: 'HypPart1', word: cut?.word },
	];
	return goesOnWith || cut
		? all
				.map((piece) => ({ ...piece, text: piece.text.trim() }))
				.filter((piece) => piece.text !== '')
		: [{ text }];
}

function textLine(line: WrittenLine, id: string, own: CutLine = {}): string {
	const { text, place, confidence } = line;
	// A line's place is known, a word's is not: the line is one string, so that no word gets a box nobody measured. Where
	// a part of a word has to be one, none of them says where it stands, and the line still does.
	// Without a place there is nothing to keep apart, and the words are written as the strings they are, each as sure as
	// its line. Those of a table stay in one, with the tabs between its cells.
	const isOne = place || text.includes('\t');
	const sure = attributes({ WC: confidence?.toFixed(3) });
	const pieces = piecesOf(text, own);
	const strings = pieces
		.flatMap(({ text, part, word }) => {
			const about = word === undefined ? '' : attributes({ SUBS_TYPE: part, SUBS_CONTENT: word });
			const where = pieces.length === 1 ? position(place?.rect) : '';
			return (isOne ? [text] : text.split(/\s+/).filter(Boolean)).map(
				(words) => `<String${attributes({ CONTENT: words })}${where}${sure}${about}/>`,
			);
		})
		.join('<SP/>');
	const mark = own.cut ? `<HYP${attributes({ CONTENT: text.charAt(own.cut.mark) })}/>` : '';
	const shape = place?.polygon
		? `<Shape><Polygon POINTS="${place.polygon.map((p) => `${p.x},${p.y}`).join(' ')}"/></Shape>`
		: '';
	const about = attributes({ ID: id, TAGREFS: place?.isEstimate ? ESTIMATED_ID : null });
	return `          <TextLine${about}${position(place?.rect)}>${shape}${strings}${mark}</TextLine>`;
}

/** `wholeWords`: a word that is cut over two lines is named whole at both of its parts. */
export function writeAlto(page: Page, now: Date, wholeWords = false): string {
	const { size, area, turn, blocks } = onScan(page, { estimates: true });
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

	const hasEstimates = blocks.some(({ lines }) => lines.some(({ place }) => place?.isEstimate));
	const tags = [
		...classes.map((cls) => ({ ID: tagId(cls), LABEL: cls, TYPE: 'block class' })),
		...(hasEstimates ? [{ ID: ESTIMATED_ID, LABEL: ESTIMATED, TYPE: 'line position' }] : []),
	];

	const body = blocks.map((block, i) => {
		const place = `${attributes({ TAGREFS: block.cls ? tagId(block.cls) : null })}${position(blockRect(block))}`;
		if (block.lines.length === 0 && isPicture(block))
			return `        <Illustration ID="block_${i}"${place}/>`;
		const cuts = wholeWords ? cutLinesOf(block) : [];
		const lines = block.lines
			.map((line, l) => textLine(line, `block_${i}_line_${l}`, cuts[l]))
			.join('\n');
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
			}${
				// ALTO has no place for a title or a date.
				page.about?.reference
					? `\n      <documentIdentifier>${escapeXml(page.about.reference)}</documentIdentifier>`
					: ''
			}
    </sourceImageInformation>
${processing.join('\n')}
  </Description>
${
	tags.length
		? `  <Tags>\n${tags.map((tag) => `    <OtherTag${attributes(tag)}/>`).join('\n')}\n  </Tags>\n`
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
