import { describe, expect, it } from 'vitest';
import { exportPages, previewPage } from '../export.ts';
import { everyKind, linePage, partPages, readerPage, writtenPage } from '../fixtures.ts';
import type { Page } from '../page.ts';
import type { Transcription } from './blocks.ts';
import { readTranscription } from './import.ts';

const NOW = new Date('2026-12-26T10:00:00Z');
const read = (text: string): Transcription[] => readTranscription(new TextEncoder().encode(text));
const one = (text: string): Transcription => {
	const [page, ...others] = read(text);
	if (!page || others.length > 0) throw new Error(`${others.length + Number(!!page)} pages`);
	return page;
};
const textsIn = ({ groups, lines }: Pick<Page, 'groups' | 'lines'>): string[][] =>
	groups.map(({ lineIds }) => lineIds.map((id) => lines.find((line) => line.id === id)!.text));

const alto = (page: string, unit = 'pixel') => `<?xml version="1.0" encoding="UTF-8"?>
<alto xmlns="http://www.loc.gov/standards/alto/ns-v2#"><Description><MeasurementUnit>${unit}</MeasurementUnit>
<sourceImageInformation><fileName>sida 1.tif</fileName></sourceImageInformation></Description>
<Layout>${page}</Layout></alto>`;
const pageXml = (inside: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2013-07-15"><Metadata><Creator>prov</Creator></Metadata>
<Page imageFilename="0001.jpg" imageWidth="1000" imageHeight="2000">${inside}</Page></PcGts>`;
const line = (text: string, { index = 0, points = '10,20 110,20 110,60 10,60' } = {}) =>
	`<TextLine id="l${index}" custom="readingOrder {index:${index};}"><Coords points="${points}"/>
	<Baseline points="10,50 110,50"/><TextEquiv><Unicode>${text}</Unicode></TextEquiv></TextLine>`;

/** A page of a page reader, and the words of its second line found on the ink. */
const foundPage = (): Page => {
	const page = readerPage();
	page.lines[1]!.placed = true;
	return page;
};

/** A page whose block is a table: a row for flour, one for salt, and these between them. */
const tablePage = (...between: string[]): Page => {
	const page = readerPage();
	page.groups[1]!.blockClass = 'Table';
	page.lines[1]!.text = 'Mjöl\t\t12';
	page.lines[2]!.text = 'Salt\t3\t';
	const ids = between.map((_, i) => 10 + i);
	page.groups[1]!.lineIds.splice(1, 0, ...ids);
	page.lines.push(...between.map((text, i) => ({ ...page.lines[1]!, id: ids[i]!, text })));
	return page;
};

describe('what this app has written itself', () => {
	const pages: Record<string, Page> = {
		'a page of a line model': linePage(),
		'a page of a page reader': readerPage(),
		'a page of a page reader whose words were found': foundPage(),
		'a page with a block of every kind': everyKind(),
		'a page with lines that only a person has written': writtenPage(),
		'a table': tablePage(),
		'a table with an empty row': tablePage('\t\t'),
		'the right page of an opening': partPages().right,
		'a page that lay on its side': partPages().turned,
	};
	/** What is written: lines that were not read to their end are not, nor blocks without text. */
	const written = (page: Page): string[][] =>
		textsIn({
			lines: page.lines,
			groups: page.groups.map((group) => ({
				...group,
				lineIds: group.lineIds.filter((id) => page.lines.find((its) => its.id === id)!.complete),
			})),
		});

	it.each(Object.entries(pages))('%s comes back from ALTO and from PAGE XML', (_name, page) => {
		for (const format of ['alto', 'page'] as const) {
			const found = one(previewPage(page, format, NOW)!);
			expect(found.format).toBe(format);
			expect(found.picture).toBe(page.name);
			expect(found.size).toEqual(page.part?.scan ?? page.imageSize);
			expect(textsIn(found)).toEqual(written(page));
			expect(found.groups.map(({ blockClass }) => blockClass)).toEqual(
				page.groups.map(({ blockClass }) => blockClass),
			);
			expect(found.groups.map(({ reader = false }) => reader)).toEqual(
				page.groups.map(({ reader = false }) => reader),
			);
		}
	});

	it('has nowhere a place that was only an estimate, as if it had been measured', () => {
		for (const format of ['alto', 'page'] as const) {
			const file = previewPage(foundPage(), format, NOW)!;
			expect(file).toContain('estimated place');
			expect(one(file).lines[1]!.bbox).toMatchObject({ x: 100, y: 400, w: 800, confidence: 0 });
		}
	});

	it('looks for the words again from where they were thought to be', () => {
		for (const format of ['alto', 'page'] as const) {
			const { lines, groups } = one(previewPage(foundPage(), format, NOW)!);
			const [line, other] = ['Kära Syster', /^(?!Kära Syster).+/].map((text) =>
				lines.find((each) => each.text.match(text)),
			);
			expect(groups.every(({ reader }) => reader)).toBe(true);
			expect(line).not.toHaveProperty('placed');
			expect(line!.words).toEqual([
				{ text: 'Kära', bbox: { x: 123, y: 456, w: 109, h: 90 } },
				{ text: 'Syster', bbox: { x: 259, y: 456, w: 164, h: 90 } },
			]);
			expect(other).not.toHaveProperty('words');
		}
	});

	it('has an estimated place that somebody has given a baseline to in another program', () => {
		const file = previewPage(foundPage(), 'page', NOW)!.replace(
			/(comments="estimated place">\s*<Coords [^>]*>)/,
			'$1<Baseline points="123,530 423,532"/>',
		);
		const line = one(file).lines.find(({ text }) => text === 'Kära Syster');
		expect(line?.bbox).toMatchObject({ x: 123, y: 456, w: 300, h: 90 });
	});

	it('has each line at its place, with how sure the model was', () => {
		for (const format of ['alto', 'page'] as const) {
			const { lines, groups } = one(previewPage(linePage(), format, NOW)!);
			expect(lines).toEqual([
				{
					id: 0,
					bbox: {
						x: 0,
						y: 5,
						w: 400,
						h: 40,
						confidence: 1,
						polygon: linePage().lines[1]!.bbox.polygon,
					},
					text: 'första raden',
					confidence: 0.9,
					complete: true,
				},
				{
					id: 1,
					bbox: { x: 0, y: 50, w: 400, h: 40, confidence: 1 },
					text: 'andra raden',
					confidence: 0.8,
					complete: true,
				},
			]);
			expect(groups).toMatchObject([{ id: 'group-1', model: 'Swedish Lion', lineIds: [0, 1] }]);
		}
	});

	it('has the places of a block’s lines also where one of them has none', () => {
		for (const format of ['alto', 'page'] as const) {
			const { lines, groups } = one(previewPage(writtenPage(), format, NOW)!);
			expect(groups[0]!.reader).toBeUndefined();
			expect(lines.map(({ bbox }) => bbox.confidence)).toEqual([1, 1, 1, 0]);
			expect(lines[1]!.bbox).toMatchObject({ x: 0, y: 50, w: 400, h: 40 });
			// Nobody knows where the last one is: it is thought to stand after the others.
			expect(lines[3]!.bbox.y).toBeGreaterThanOrEqual(140);
		}
	});

	it('has the place of a block, and none for one whose place was never known', () => {
		for (const format of ['alto', 'page'] as const) {
			const { groups, lines } = one(previewPage(readerPage(), format, NOW)!);
			expect(groups.map(({ rect }) => rect)).toEqual([
				{ x: 100, y: 100, w: 800, h: 100 },
				{ x: 100, y: 400, w: 800, h: 400 },
				{ x: 100, y: 900, w: 500, h: 500 },
				undefined,
			]);
			expect(lines[1]!.bbox).toEqual({ x: 100, y: 400, w: 800, h: 400, confidence: 0 });
			expect(lines[3]!.bbox).toEqual({ x: 0, y: 0, w: 0, h: 0, confidence: 0 });
		}
	});

	it('comes back from a text file, alone and with the volume’s other pages', async () => {
		const table = tablePage();
		const alone = one(previewPage(table, 'txt', NOW)!);
		// There a line with nothing in it is the end of a block. The table stays in one piece without its empty rows.
		expect(textsIn(one(previewPage(tablePage('\t\t'), 'txt', NOW)!))).toEqual(textsIn(alone));
		expect(textsIn(alone)).toEqual(textsIn(table).filter((lines) => lines.length > 0));
		expect(alone.groups.map(({ blockClass }) => blockClass)).toEqual([
			undefined,
			'Table',
			undefined,
		]);
		expect(alone).toMatchObject({ format: 'txt', picture: null, size: null });

		const { bytes } = await exportPages([linePage(), readerPage(), partPages().right], {
			format: 'txt',
			name: 'Volym',
			joined: true,
			now: NOW,
		});
		const pages = readTranscription(bytes);
		expect(pages.map(({ format, picture, number }) => [format, picture, number])).toEqual([
			['txt', 'page.jpg', 1],
			['txt', 'A&B.jpg', 2],
			['txt', 'page_right.jpg', 3],
		]);
		expect(textsIn(pages[0]!)).toEqual([['första raden', 'andra raden']]);
		expect(textsIn(pages[1]!)).toEqual([
			['Bref <1882>'],
			['Kära Syster', 'och Svåger'],
			['afbrutet'],
		]);
	});
});

describe('PAGE XML of other programs', () => {
	it('gives the regions and lines in the order that the file says', () => {
		const { groups, lines, picture, size } = one(
			pageXml(`<ReadingOrder><OrderedGroup id="ro"><RegionRefIndexed index="1" regionRef="r1"/>
				<RegionRefIndexed index="0" regionRef="r2"/></OrderedGroup></ReadingOrder>
				<TextRegion id="r0" type="marginalia"><Coords points="1,1 9,9"/>${line('Not.')}</TextRegion>
				<TextRegion id="r1" type="paragraph" custom="readingOrder {index:1;} structure {type:heading;}">
				<Coords points="0,0 500,0 500,90 0,90"/>${line('tvenne', { index: 1 })}${line('Rubrik på')}
				<TextEquiv><Unicode>Rubrik på&#13;\ntvenne</Unicode></TextEquiv></TextRegion>
				<TextRegion id="r2" custom="structure {type:default;}">${line('Först')}</TextRegion>`),
		);
		expect({ picture, size }).toEqual({ picture: '0001.jpg', size: { width: 1000, height: 2000 } });
		expect(textsIn({ groups, lines })).toEqual([['Först'], ['Rubrik på', 'tvenne'], ['Not.']]);
		expect(groups.map(({ blockClass }) => blockClass)).toEqual([
			undefined,
			'Section-Header',
			'marginalia',
		]);
		expect(groups[1]!.rect).toEqual({ x: 0, y: 0, w: 500, h: 90 });
		// Without an outline of its own it is where its lines are.
		expect(groups[0]!.rect).toEqual({ x: 10, y: 20, w: 100, h: 40 });
	});

	it('gives a table by its cells', () => {
		const cell = (row: number, col: number, inside: string) =>
			`<TableCell row="${row}" col="${col}"><Coords points="${col * 100},${row * 50} ${col * 100 + 100},${row * 50 + 50}"/>
			${inside}<CornerPts>0 1 2 3</CornerPts></TableCell>`;
		const { groups, lines } = one(
			pageXml(`<TableRegion id="t"><Coords points="0,0 300,0 300,100 0,100"/>
				${cell(0, 0, line('Namn'))}${cell(0, 2, line('Summa'))}
				${cell(1, 0, line('Persson', { index: 1 }) + line('Anders'))}${cell(1, 1, line('i Näs'))}${cell(1, 2, line('12'))}
				</TableRegion>`),
		);
		expect(textsIn({ groups, lines })).toEqual([['Namn\t\tSumma', 'Anders Persson\ti Näs\t12']]);
		expect(groups[0]).toMatchObject({ blockClass: 'Table', rect: { x: 0, y: 0, w: 300, h: 100 } });
		expect(lines[1]!.bbox).toEqual({ x: 0, y: 50, w: 300, h: 50, confidence: 1 });
	});

	it('gives a table of the newer kind, and regions in regions', () => {
		const role = (row: number, column: number) =>
			`<Roles><TableCellRole rowIndex="${row}" columnIndex="${column}"/></Roles>`;
		const { groups, lines } = one(
			pageXml(`<TableRegion id="t"><Coords points="0,0 9,9"/><TextRegion id="c1">${role(0, 1)}${line('b')}</TextRegion>
				<TextRegion id="c0">${role(0, 0)}${line('a')}</TextRegion></TableRegion>
				<TextRegion id="r"><Coords points="0,0 9,9"/>${line('ytterst')}<TextRegion id="i">${line('inuti')}</TextRegion></TextRegion>
				<ImageRegion id="p"><Coords points="5,5 25,5 25,45"/></ImageRegion><SeparatorRegion id="s"><Coords points="0,0 9,9"/></SeparatorRegion>`),
		);
		expect(textsIn({ groups, lines })).toEqual([['a\tb'], ['ytterst'], ['inuti'], []]);
		expect(groups[3]).toMatchObject({ blockClass: 'Picture', rect: { x: 5, y: 5, w: 20, h: 40 } });
	});

	it('takes the first of several readings, and the words of a line that has only those', () => {
		const { lines } = one(
			pageXml(`<TextRegion id="r"><TextLine id="a"><Coords><Point x="1" y="2"/><Point x="31" y="2"/><Point x="31" y="12"/></Coords>
				<TextEquiv index="1" conf="0.4"><Unicode>andra</Unicode></TextEquiv><TextEquiv index="0" conf="0.7"><Unicode>första</Unicode></TextEquiv></TextLine>
				<TextLine id="b"><Coords points="1,20 31,20 31,32"/><Word id="w1"><TextEquiv><Unicode>Kära</Unicode></TextEquiv></Word>
				<Word id="w2"><TextEquiv><PlainText>Syster</PlainText></TextEquiv></Word></TextLine></TextRegion>`),
		);
		expect(lines.map(({ text, confidence }) => [text, confidence])).toEqual([
			['första', 0.7],
			['Kära Syster', 0],
		]);
		expect(lines[0]!.bbox).toMatchObject({ x: 1, y: 2, w: 30, h: 10 });
	});
});

describe('ALTO of other programs', () => {
	it('gives the words of a line with what stands between them', () => {
		const { lines, picture } = one(
			alto(`<Page WIDTH="2100" HEIGHT="2970"><TopMargin><TextBlock><TextLine HPOS="5" VPOS="5" WIDTH="50" HEIGHT="9">
				<String CONTENT="17"/></TextLine></TextBlock></TopMargin><PrintSpace><ComposedBlock TYPE="column"><TextBlock HPOS="10" VPOS="20" WIDTH="300" HEIGHT="80">
				<TextLine HPOS="10" VPOS="20" WIDTH="300" HEIGHT="40"><String CONTENT="Stock" WC="0.8"/><String CONTENT="den" WC="0.6"/><SP/><String CONTENT="åter"/><HYP CONTENT="­"/></TextLine>
				<TextLine HPOS="10" VPOS="60" WIDTH="300" HEIGHT="40"><Shape><Polygon POINTS="10 60 310 62 310 100 10 98"/></Shape><String CONTENT="funnits &amp; &lt;så&gt;"/></TextLine>
				</TextBlock></ComposedBlock></PrintSpace></Page>`),
		);
		expect(picture).toBe('sida 1.tif');
		expect(lines.map(({ text }) => text)).toEqual(['17', 'Stock den åter\u00ad', 'funnits & <så>']);
		expect(lines[1]!.confidence).toBeCloseTo(0.7);
		expect(lines[2]!.bbox.polygon).toEqual([
			{ x: 10, y: 60 },
			{ x: 310, y: 62 },
			{ x: 310, y: 100 },
			{ x: 10, y: 98 },
		]);
	});

	it('gives the size that its places are measured in, whatever the unit', () => {
		const page = `<Page WIDTH="2100" HEIGHT="2970"><PrintSpace><TextBlock><TextLine HPOS="1.5" VPOS="2" WIDTH="30" HEIGHT="4"><String CONTENT="a"/></TextLine></TextBlock></PrintSpace></Page>`;
		const { size, lines } = one(alto(page, 'mm10'));
		expect(size).toEqual({ width: 2100, height: 2970 });
		expect(lines[0]!.bbox).toMatchObject({ x: 1.5, w: 30 });
	});

	it('gives each page of a file that has several', () => {
		const page = (n: number) =>
			`<Page PHYSICAL_IMG_NR="${n}"><PrintSpace><TextBlock><TextLine><String CONTENT="sida ${n}"/></TextLine></TextBlock></PrintSpace></Page>`;
		const pages = read(alto(page(4) + page(5)));
		expect(pages.map(({ number, lines, size }) => [number, lines[0]!.text, size])).toEqual([
			[4, 'sida 4', null],
			[5, 'sida 5', null],
		]);
		expect(pages[0]!.groups[0]).toMatchObject({ reader: true });
	});
});

describe('plain text', () => {
	it('is cut into blocks at its blank lines', () => {
		const { groups, lines } = one('Kära Syster\r\n\r\n  \r\nTack för brefvet\r\nsom kom i går\r\n');
		expect(textsIn({ groups, lines })).toEqual([
			['Kära Syster'],
			['Tack för brefvet', 'som kom i går'],
		]);
		expect(groups[0]).toEqual({
			id: 'group-1',
			name: '',
			lineIds: [0],
			collapsed: false,
			reader: true,
		});
	});

	it('is one page where a word in brackets stands above it', () => {
		expect(textsIn(one('[Sigill]\n\nVi Gustaf'))).toEqual([['[Sigill]'], ['Vi Gustaf']]);
		expect(read('[sida 1.jpg]\n\nVi Gustaf')).toMatchObject([{ picture: 'sida 1.jpg', number: 1 }]);
	});

	it('has a table where every row has cells, and no table at an indented paragraph', () => {
		const { groups, lines } = one('\t12\nMjöl\t17\n\n\tTack för\n\tbrefvet\n\nNamn\tÅr\nutan cell');
		expect(groups.map(({ blockClass }) => blockClass)).toEqual(['Table', undefined, undefined]);
		expect(textsIn({ groups, lines })).toEqual([
			['\t12', 'Mjöl\t17'],
			['Tack för', 'brefvet'],
			['Namn\tÅr', 'utan cell'],
		]);
	});

	it('has nothing on an empty page', () => {
		expect(one('')).toMatchObject({ groups: [], lines: [] });
	});
});

describe('files as they come', () => {
	const bytes = (text: string, width: 1 | 2): Uint8Array => {
		const codes = Uint16Array.from({ length: text.length }, (_, i) => text.charCodeAt(i));
		return width === 1 ? Uint8Array.from(codes) : new Uint8Array(codes.buffer);
	};
	const swedish = pageXml(`<TextRegion id="r">${line('på ängen')}</TextRegion>`);

	it.each([
		['UTF-8 with a mark before it', new TextEncoder().encode(`\ufeff${swedish}`)],
		['UTF-16', bytes(`\ufeff${swedish.replace('UTF-8', 'UTF-16')}`, 2)],
		['Latin-1, as it says', bytes(swedish.replace('UTF-8', 'ISO-8859-1'), 1)],
		['Latin-1, though it says something else', bytes(swedish, 1)],
		['an encoding that nobody knows', new TextEncoder().encode(swedish.replace('UTF-8', 'x-ours'))],
	])('are read in %s', (_name, file) => {
		expect(readTranscription(file)[0]!.lines[0]!.text).toBe('på ängen');
	});

	it('are plain text in an old encoding, too', () => {
		expect(readTranscription(bytes('på ängen', 1))[0]!.lines[0]!.text).toBe('på ängen');
	});

	it('may say nothing of a page', () => {
		expect(
			read('<?xml version="1.0"?><mets:mets xmlns:mets="m"><mets:dmdSec/></mets:mets>'),
		).toEqual([]);
		expect(read('<PcGts><Metadata/></PcGts>')).toEqual([]);
	});

	it('may be damaged', () => {
		const broken = [
			swedish.slice(0, -20),
			swedish.replace('</TextRegion>', ''),
			swedish.replace('</Metadata>', '</Meta>'),
			`${swedish}<`,
			'<?xml version="1.0"?>',
			'<!-- <alto/>',
		];
		for (const text of broken) expect(() => read(text)).toThrow('no whole XML');
	});

	it('use the whole of XML', () => {
		const odd = `<?xml version='1.0'?><!DOCTYPE p:PcGts [<!ENTITY a "b">]><!-- a > b --><p:PcGts xmlns:p='x'>
			<p:Page imageFilename='a "b" &#x26; &gt;.jpg' imageWidth = "10" imageHeight="20"><p:TextRegion id="r"><p:TextEquiv>
			<p:Unicode><![CDATA[a < b]]> &amp; c &#229;&unknown;</p:Unicode></p:TextEquiv></p:TextRegion></p:Page></p:PcGts><!-- end -->`;
		const { picture, lines } = one(odd);
		expect(picture).toBe('a "b" & >.jpg');
		expect(lines[0]!.text).toBe('a < b & c å&unknown;');
	});
});

describe('the baselines of a PAGE XML file', () => {
	const lines = (...own: string[]) =>
		one(
			pageXml(
				`<TextRegion id="r1"><Coords points="0,0 500,0 500,500 0,500"/>${own.join('')}</TextRegion>`,
			),
		);

	it('go with their lines, and are written again as they were', () => {
		const found = lines(
			line('första', { index: 0 }),
			`<TextLine id="l1" custom="readingOrder {index:1;}"><Coords points="10,80 110,85 110,120 10,120"/>
			<Baseline points="10,110 60,112 110,115"/><TextEquiv><Unicode>andra</Unicode></TextEquiv></TextLine>`,
		);
		expect(found.lines.map(({ bbox }) => bbox.baseline)).toEqual([
			[
				{ x: 10, y: 50 },
				{ x: 110, y: 50 },
			],
			[
				{ x: 10, y: 110 },
				{ x: 60, y: 112 },
				{ x: 110, y: 115 },
			],
		]);
		const page: Page = { name: '0001.jpg', imageSize: found.size!, ...found };
		const written = previewPage(page, 'page', NOW)!;
		expect(written).toContain(
			'<Coords points="10,20 110,20 110,60 10,60"/>\n        <Baseline points="10,50 110,50"/>\n        <TextEquiv>',
		);
		expect(written).toContain('<Baseline points="10,110 60,112 110,115"/>');
		expect(one(written).lines.map(({ bbox }) => bbox)).toEqual(found.lines.map(({ bbox }) => bbox));
		const [group] = JSON.parse(previewPage(page, 'json', NOW)!).groups;
		expect(group.lines[1].baseline).toHaveLength(3);
	});

	it('are none for a line without one, or with a single point, or whose place is not known', () => {
		const text = '<TextEquiv><Unicode>ord</Unicode></TextEquiv>';
		const found = lines(
			`<TextLine id="a"><Coords points="10,20 110,20 110,60 10,60"/>${text}</TextLine>`,
			`<TextLine id="b"><Coords points="10,20 110,20 110,60 10,60"/><Baseline points="10,50"/>${text}</TextLine>`,
			`<TextLine id="c"><Coords points="0,0 500,0 500,500 0,500" conf="0"/><Baseline points="10,50 110,50"/>${text}</TextLine>`,
		);
		for (const { bbox } of found.lines) expect(bbox).not.toHaveProperty('baseline');
	});

	it('stand on the scan where the page is a part of it', () => {
		const page = partPages().right;
		page.lines[1]!.bbox.baseline = [
			{ x: 0, y: 40 },
			{ x: 400, y: 41 },
		];
		expect(previewPage(page, 'page', NOW)).toContain('<Baseline points="1000,140 1400,141"/>');
	});
});
