import { unzipSync, unzlibSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import {
	EXPORT_FORMATS,
	exportPages,
	hasContentFor,
	previewPage,
	type ExportOptions,
	type FormatId,
} from './export.ts';
import { cutPage, linePage, partPages, readerPage, writtenPage } from './fixtures.ts';
import { csvOf } from './formats/data.ts';
import type { Looked, Page } from './page.ts';

const NOW = new Date('2026-12-22T10:00:00Z');
const written = (page: Page, format: FormatId) => previewPage(page, format, NOW) ?? '';
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
/** A line-pipeline page with a page-reader block after its own. */
function mixedPage(): Page {
	const [lines, reader] = [linePage(), readerPage()];
	const [, block] = reader.groups;
	if (!block) throw new Error('no block');
	const own = reader.lines.filter(({ id }) => block.lineIds.includes(id));
	return {
		...lines,
		lines: [...lines.lines, ...own.map((line) => ({ ...line, id: line.id + 10 }))],
		groups: [...lines.groups, { ...block, lineIds: block.lineIds.map((id) => id + 10) }],
	};
}

/** One region whose lines stand in two columns, and the order in which they are read. */
function twoColumns(): { page: Page; order: string[] } {
	const order = ['left 1', 'left 2', 'right 1', 'right 2'];
	const lines = order.map((text, id) => ({
		id,
		text,
		bbox: {
			x: id < 2 ? 0 : 500,
			y: 100 * (id % 2) + (id < 2 ? 0 : 5),
			w: 400,
			h: 40,
			confidence: 1,
		},
		confidence: 0.9,
		complete: true,
	}));
	const group = { id: 'group-1', name: 'Text', lineIds: [0, 1, 2, 3], collapsed: false };
	return { page: { ...linePage(), lines, groups: [group] }, order };
}

describe('the list of formats', () => {
	it('has those for the same use beside each other', () => {
		const uses = Map.groupBy(EXPORT_FORMATS, ({ use }) => use);
		expect([...uses].map(([use, formats]) => [use, formats.map(({ id }) => id)])).toEqual([
			['reading', ['docx', 'pdf', 'txt', 'md']],
			['spreadsheet', ['xlsx', 'tables', 'csv']],
			['exchange', ['alto', 'page', 'hocr', 'tei', 'json', 'training']],
		]);
		expect([...uses.values()].flat()).toEqual(EXPORT_FORMATS);
	});
	it('says which can hold several pages, and which always does', () => {
		const alone = EXPORT_FORMATS.filter(({ joins }) => !joins);
		expect(alone.map(({ id }) => id)).toEqual(['alto', 'page']);
		const together = EXPORT_FORMATS.filter(({ alwaysJoined }) => alwaysJoined);
		expect(together.map(({ id }) => id)).toEqual(['pdf', 'training']);
	});
});

describe('what every format keeps to', () => {
	// Those with pictures have tests of their own.
	const formats = EXPORT_FORMATS.filter(({ hasPictures }) => !hasPictures)
		.map(({ id }) => id)
		.filter((id) => id !== 'training');
	/** What the file says. Of a Word or an Excel file, which is a ZIP, without the parts that say how it looks. */
	async function said(page: Page, format: ExportOptions['format']): Promise<string> {
		const preview = previewPage(page, format, NOW);
		if (preview !== null) return preview;
		const { bytes } = await exportPages([page], { format, name: 'x', now: NOW });
		return Object.entries(unzipSync(bytes))
			.filter(([path]) => !/(styles|settings)\.xml$/.test(path))
			.map(([, part]) => text(part))
			.join('\n');
	}

	it.each(formats.filter((id) => id !== 'tables'))('%s: the text of the page', async (format) => {
		expect(await said(linePage(), format)).toContain('första raden');
	});

	const placing = EXPORT_FORMATS.filter(({ placesLines }) => placesLines).map(({ id }) => id);
	it('only three say where the line of a page reader is thought to stand, as they can call it an estimate', () => {
		expect(placing).toEqual(['alto', 'page', 'hocr']);
	});
	it.each(formats)('%s: nowhere a place that only the model looked at', async (format) => {
		// The block's own rectangle may stand in the file.
		expect(await said(readerPage(), format)).not.toMatch(/\b(123|345|456)\b/);
	});
	it.each(formats.filter((id) => !placing.includes(id)))(
		'%s: no estimate of where a line stands',
		async (format) => {
			const page = readerPage();
			for (const line of page.lines) line.placed = true;
			expect(await said(page, format)).not.toMatch(/\b(123|345|456)\b/);
		},
	);
	it.each(formats)('%s: nothing that is only for the screen', async (format) => {
		const page = readerPage();
		const [, line] = page.lines;
		const [word] = line?.words ?? [];
		if (!line || !word) throw new Error('no word');
		const looked = { spot: [64, 16], at: new Float32Array([777, 888, 0.4321]) } satisfies Looked;
		line.words = [{ ...word, certainty: 0.4321, looked }];
		if (!placing.includes(format)) line.placed = true;
		for (const group of page.groups) group.drawn = true;
		// What the app knows of its page besides.
		Object.assign(page, { finding: { kind: 'two' }, arrangedByHand: true, imageUrl: 'blob:1' });
		expect(await said(page, format)).not.toMatch(
			/certainty|looked|placed|drawn|words|finding|arranged|blob:|\b(4321|777|888)\b/,
		);
	});
	it.each(formats.filter((id) => id !== 'tables'))(
		'%s: a line that was cut off, as far as it was read',
		async (format) => {
			expect(await said(cutPage(), format)).toContain('halv');
		},
	);
	it('ALTO: no line where nothing was read', () => {
		expect(written(cutPage(), 'alto').match(/<TextLine /g)).toHaveLength(3);
	});
	it.each(formats)('%s: the reading’s confidence, never the line detector’s', async (format) => {
		expect(await said(linePage(), format)).not.toMatch(/613|\b61\b/);
	});
	it.each(formats)(
		'%s: no confidence of the model’s in what a person wrote or found right',
		async (format) => {
			const page = linePage();
			Object.assign(page.lines[0]!, { confidence: 0.77, edited: true });
			Object.assign(page.lines[1]!, { confidence: 0.77, checked: true });
			expect(await said(page, format)).not.toMatch(/77|conf(idence)?["=]|WC=|x_wconf/);
		},
	);
	// In PAGE such lines are one text, their region's: a line of its own has to have an outline there.
	it.each(['alto', 'hocr', 'csv', 'json'] as const)(
		'%s: how sure a page reader was of a line, where it says so',
		async (format) => {
			const page = readerPage();
			expect(await said(page, format)).not.toMatch(/WC=|x_wconf|"confidence"/);
			page.lines[1]!.confidence = 0.587;
			expect(await said(page, format)).toMatch(/\b0\.587\b|x_wconf 59\b/);
		},
	);
});

describe('a page that is a part of its scan', () => {
	const { right, turned } = partPages();

	it('stands in the files where it is on the scan, which is the picture they name', () => {
		const alto = written(right, 'alto');
		expect(alto).toContain('<fileName>page.jpg</fileName>');
		expect(alto).toContain('WIDTH="2000" HEIGHT="1600" POSITION="Right"');
		expect(alto).toContain('<PrintSpace HPOS="1000" VPOS="100" WIDTH="1000" HEIGHT="1500">');
		// The first line is at 0, 5 of the page.
		expect(alto).toContain('HPOS="1000" VPOS="105" WIDTH="400" HEIGHT="40"');
		expect(written(right, 'page')).toContain(
			'imageWidth="2000" imageHeight="1600">\n    <Border><Coords points="1000,100 2000,100 2000,1600 1000,1600"/></Border>',
		);
		expect(written(right, 'hocr')).toContain('bbox 1000 100 2000 1600; ppageno 0');
		expect(written(right, 'tei')).toContain('n="7 right"');
		expect(JSON.parse(written(right, 'json'))).toMatchObject({
			page: 7,
			side: 'right',
			image: { width: 2000, height: 1600 },
			part: { x: 1000, y: 100, w: 1000, h: 1500, turn: 0 },
			groups: [{ lines: [{ bbox: { x: 1000, y: 105, w: 400, h: 40 } }, {}] }],
		});
		expect(written(right, 'csv').split('\r\n')[1]).toMatch(
			/^7,right,page\.jpg,1,.*,1000,105,400,40$/,
		);
	});
	it('keeps the order of its lines when it was turned, and says how far', () => {
		expect(written(turned, 'txt')).toBe('första raden\nandra raden');
		const [first] = JSON.parse(written(turned, 'json')).groups[0].lines;
		// Upright it is at 0, 5 and 400 wide: on the scan it runs from the bottom to the top.
		expect(first).toMatchObject({ text: 'första raden', bbox: { x: 5, y: 600, w: 40, h: 400 } });
		expect(written(turned, 'alto')).toContain('WIDTH="1500" HEIGHT="1000" ROTATION="90"');
		expect(written(turned, 'page')).toContain('orientation="90"');
		expect(written(turned, 'hocr')).toContain('textangle 90');
		expect(written(turned, 'tei')).toContain('rotate="270"');
	});
	it('has a file of its own beside the other page of the opening', async () => {
		const left = { ...right, part: { ...right.part!, side: 'left' as const } };
		const { bytes } = await exportPages([left, right], { format: 'alto', name: 'volym', now: NOW });
		expect(Object.keys(unzipSync(bytes))).toEqual(['page_left.alto.xml', 'page_right.alto.xml']);
		expect((await exportPages([left], { format: 'txt', name: 'volym', now: NOW })).name).toBe(
			'page_left.txt',
		);
	});
});

describe('text', () => {
	it('gives the blocks in the order they were read, a blank line between two', () => {
		expect(written(readerPage(), 'txt')).toBe('Bref <1882>\n\nKära Syster\noch Svåger\n\nafbrutet');
	});
	it('gives the lines of a region in the order that it has them, wherever they stand', () => {
		expect(written(linePage(), 'txt')).toBe('första raden\nandra raden');
		const { page, order } = twoColumns();
		expect(written(page, 'txt').split('\n')).toEqual(order);
		const { groups } = JSON.parse(written(page, 'json'));
		expect(groups[0].lines.map((line: { text: string }) => line.text)).toEqual(order);
	});
	it('gives lines of no region from the top', () => {
		const { page } = twoColumns();
		const loose = { ...page, groups: [] };
		expect(written(loose, 'txt')).toBe('left 1\nright 1\nleft 2\nright 2');
	});
	it('makes a title a heading in Markdown', () => {
		expect(written(readerPage(), 'md')).toMatch(/^# Bref <1882>\n\nKära Syster\noch Svåger/);
	});
});

describe('data', () => {
	it('JSON gives a block its class and rectangle, and a reader line its text only', () => {
		const out = JSON.parse(written(readerPage(), 'json'));
		expect(out.image).toEqual({ width: 1000, height: 2000 });
		expect(out.groups[1]).toEqual({
			name: 'Text 2',
			class: 'Text',
			model: 'Page reader',
			rect: { x: 100, y: 400, w: 800, h: 400 },
			lines: [{ text: 'Kära Syster' }, { text: 'och Svåger' }],
		});
		expect(out.groups[3]).toMatchObject({ class: null, rect: null, lines: [{ text: 'afbrutet' }] });
	});
	it('JSON gives a measured line its box and outline', () => {
		const [group] = JSON.parse(written(linePage(), 'json')).groups;
		expect(group.lines[0]).toMatchObject({ text: 'första raden', confidence: 0.9 });
		expect(group.lines[0].polygon).toHaveLength(4);
		// The detector's box began four pixels outside the image.
		expect(group.lines[1].bbox).toEqual({ x: 0, y: 50, w: 400, h: 40 });
	});
	it('CSV has a row for every line, and no value a spreadsheet would run', () => {
		const page = linePage();
		const [first] = page.lines;
		if (first) first.text = '=1+1, "x"';
		const rows = written(page, 'csv').split('\r\n');
		expect(rows[0]).toBe('\ufeffpage,side,name,block,class,line,text,confidence,x,y,width,height');
		expect(rows[2]).toBe(`,,page.jpg,1,Brev,2,"'=1+1, ""x""",0.8,0,50,400,40`);
		expect(rows).toHaveLength(4);
	});
	it('CSV leaves a number below zero a number, and a dash a dash', () => {
		const values = ['-5', '- 1 250.50', '+3', '-', '-1+2', '-SUM(A1)', '@x'];
		expect(csvOf(values.map((value) => [value]))).toBe(
			"\ufeff-5\r\n- 1 250.50\r\n+3\r\n-\r\n'-1+2\r\n'-SUM(A1)\r\n'@x\r\n",
		);
	});
	it('CSV leaves a row of a table as it is whose first cells are empty', () => {
		const rows = ['\tN\tMinimum', '\t\t-5', '\t=1+1', '\t =1+1'];
		expect(csvOf(rows.map((row) => [row]))).toBe(
			`\ufeff"\tN\tMinimum"\r\n"\t\t-5"\r\n"'\t=1+1"\r\n"'\t =1+1"\r\n`,
		);
	});
});

describe('ALTO', () => {
	const xml = written(readerPage(), 'alto');

	it('takes the page size from the image', () => {
		expect(xml).toContain('<Page ID="page_0" PHYSICAL_IMG_NR="3" WIDTH="1000" HEIGHT="2000">');
	});
	it('writes a block with its rectangle and its class as a tag', () => {
		expect(xml).toContain('<OtherTag ID="class_Title" LABEL="Title" TYPE="block class"/>');
		expect(xml).toContain(
			'<TextBlock ID="block_1" TAGREFS="class_Text" HPOS="100" VPOS="400" WIDTH="800" HEIGHT="400">',
		);
		expect(xml).toContain('<Illustration ID="block_2" TAGREFS="class_Picture" HPOS="100"');
	});
	it('writes the lines of a reader block as words without positions', () => {
		expect(xml).toContain(
			'<TextLine ID="block_1_line_0"><String CONTENT="Kära"/><SP/><String CONTENT="Syster"/></TextLine>',
		);
		for (const line of xml.split('\n').filter((l) => l.includes('<TextLine')))
			expect(line).not.toMatch(/HPOS|VPOS|WIDTH|HEIGHT|WC=/);
	});
	it('keeps a row of a table whole, with its cells apart also where nobody knows its place', () => {
		const table = readerPage();
		Object.assign(table.lines[1]!, { text: 'Kära Syster\t12\t' });
		expect(written(table, 'alto')).toContain(
			'<TextLine ID="block_1_line_0"><String CONTENT="Kära Syster&#9;12&#9;"/></TextLine>',
		);
	});
	it('writes a measured line as one string in the line’s own box: no word gets a box that nobody measured', () => {
		expect(written(linePage(), 'alto')).toContain(
			'<TextLine ID="block_0_line_0" HPOS="0" VPOS="5" WIDTH="400" HEIGHT="40"><Shape><Polygon POINTS="0,6 400,5 400,45 0,44"/></Shape><String CONTENT="första raden" HPOS="0" VPOS="5" WIDTH="400" HEIGHT="40" WC="0.900"/></TextLine>',
		);
	});
	it('names the model that read the page', () => {
		expect(xml).toContain('<processingStepSettings>Page reader</processingStepSettings>');
	});
	it('escapes the text and the file name', () => {
		expect(xml).toContain('CONTENT="&lt;1882&gt;"');
		expect(xml).toContain('<fileName>A&amp;B.jpg</fileName>');
	});
});

describe('PAGE', () => {
	const xml = written(readerPage(), 'page');

	it('writes a reader block as a region with its text, a newline between two lines, and no TextLine', () => {
		expect(xml).toContain(
			'<TextRegion id="region_1" type="paragraph" custom="readingOrder {index:1;} structure {type:Text;}">',
		);
		expect(xml).toContain('<Coords points="100,400 900,400 900,800 100,800"/>');
		expect(xml).toContain('<Unicode>Kära Syster\noch Svåger</Unicode>');
		expect(xml).not.toContain('<TextLine');
	});
	it('has the word that PAGE has for each kind of region, and none where it has none', () => {
		const typeOf = (blockClass: string): string | undefined => {
			const page = readerPage();
			Object.assign(page.groups[1]!, { blockClass });
			return /id="region_1"(?: type="([^"]+)")?/.exec(written(page, 'page'))?.[1];
		};
		expect(typeOf('Section-header')).toBe('heading');
		expect(typeOf('Marginalia')).toBe('marginalia');
		expect(typeOf('Page-number')).toBe('page-number');
		expect(typeOf('List-item')).toBeUndefined();
	});
	it('gives a block the outline of the page where nobody knows its place, and says so', () => {
		expect(xml).toContain(
			`<TextRegion id="region_3" custom="readingOrder {index:3;}">
      <Coords points="0,0 1000,0 1000,2000 0,2000" conf="0"/>
      <TextEquiv>
        <Unicode>afbrutet</Unicode>`,
		);
		expect(xml).toContain('<!-- Where the text of 1 region stands is not known');
		expect(xml.match(/<RegionRefIndexed/g)).toHaveLength(4);
		expect(xml.match(/conf="0"\/>/g)).toHaveLength(1);
		expect(written(linePage(), 'page')).not.toContain('is not known');
	});
	it('gives it the outline of its side of the scan, for one page of an opening', () => {
		const side = { rect: { x: 1000, y: 0, w: 1000, h: 2000 }, turn: 0, side: 'right' } as const;
		const part = { ...side, scan: { width: 2000, height: 2000 } };
		expect(written({ ...readerPage(), part }, 'page')).toContain(
			'<Coords points="1000,0 2000,0 2000,2000 1000,2000" conf="0"/>',
		);
	});
	it('always gives the image size, which the format requires', () => {
		expect(xml).toContain('imageWidth="1000" imageHeight="2000"');
		const { imageSize: _, ...unknown } = linePage();
		expect(written(unknown, 'page')).toContain('imageWidth="400" imageHeight="90"');
	});
	it('keeps the line boxes of a line-pipeline region beside a reader block', () => {
		const mixed = written(mixedPage(), 'page');
		expect(mixed.match(/<TextLine /g)).toHaveLength(2);
		expect(mixed).toContain('<Coords points="0,6 400,5 400,45 0,44"/>');
	});
});

describe('where the lines of a page reader are thought to stand', () => {
	/** The words of its second line have been found on the ink. */
	const foundPage = (): Page => {
		const page = readerPage();
		page.lines[1]!.placed = true;
		return page;
	};

	it('stands in PAGE for each line, called an estimate', () => {
		const xml = written(foundPage(), 'page');
		expect(xml).toContain(
			`<TextLine id="line_r1_l0" custom="readingOrder {index:0;}" comments="estimated place">
        <Coords points="123,456 423,456 423,546 123,546"/>`,
		);
		// Nobody has found the other one: it is somewhere in its region.
		expect(xml).toContain(`<TextLine id="line_r1_l1" custom="readingOrder {index:1;}">
        <Coords points="100,400 900,400 900,800 100,800" conf="0"/>`);
		expect(xml.match(/<TextLine /g)).toHaveLength(2);
	});
	it('stands in ALTO, with a tag that says so', () => {
		const xml = written(foundPage(), 'alto');
		expect(xml).toContain(
			'<OtherTag ID="estimated_place" LABEL="estimated place" TYPE="line position"/>',
		);
		expect(xml).toContain(
			'<TextLine ID="block_1_line_0" TAGREFS="estimated_place" HPOS="123" VPOS="456" WIDTH="300" HEIGHT="90"><String CONTENT="Kära Syster" HPOS="123"',
		);
		expect(written(linePage(), 'alto')).not.toContain('estimated');
	});
	it('stands in hOCR', () => {
		expect(written(foundPage(), 'hocr')).toContain(
			'title="bbox 123 456 423 546" data-place="estimated">Kära Syster</span>',
		);
	});
	it('is left out while a correction waits for its words to be found', () => {
		const page = foundPage();
		page.lines[1]!.stale = true;
		for (const format of ['page', 'alto', 'hocr'] as const)
			expect(written(page, format)).not.toContain('estimated');
	});
	it('is on the scan for a page that was cut out of it', () => {
		const side = { rect: { x: 1000, y: 0, w: 1000, h: 2000 }, turn: 0, side: 'right' } as const;
		const part = { ...side, scan: { width: 2000, height: 2000 } };
		expect(written({ ...foundPage(), part }, 'page')).toContain(
			'comments="estimated place">\n        <Coords points="1123,456 1423,456',
		);
	});
	it('is asked for page by page, and the file has what comes', async () => {
		const pages = [readerPage(), { ...readerPage(), name: 'B.jpg' }];
		const placed = vi.fn(async (page: Page) => ({ ...foundPage(), name: page.name }));
		const onPage = vi.fn();
		const options = { name: 'x', now: NOW, placed, onPage };
		const { bytes } = await exportPages(pages, { ...options, format: 'page' });
		for (const file of Object.values(unzipSync(bytes)))
			expect(text(file)).toContain('comments="estimated place"');
		expect(onPage.mock.calls).toEqual([[1], [2]]);
		for (const format of ['page', 'alto', 'hocr'] as const) {
			const one = await exportPages([readerPage()], { ...options, format });
			expect(text(one.bytes)).toMatch(/estimated[ _]place|data-place="estimated"/);
		}
		placed.mockClear();
		await exportPages(pages, { ...options, format: 'json' });
		expect(placed).not.toHaveBeenCalled();
	});
});

describe('what a list says that the picture is', () => {
	const about = { title: 'Bref <1882>', date: 'mars 1882', reference: 'SE/RA/1' };
	const page = { ...linePage(), about };

	it('stands in PAGE XML and TEI, and its reference code in ALTO, which has no place for the others', () => {
		expect(written(page, 'page')).toContain(
			'<MetadataItem type="other" name="title" value="Bref &lt;1882&gt;"/>',
		);
		expect(written(page, 'page')).toContain('name="reference code" value="SE/RA/1"/>');
		expect(written(page, 'tei')).toContain(
			'<desc><title>Bref &lt;1882&gt;</title> <date>mars 1882</date> <idno>SE/RA/1</idno></desc>',
		);
		expect(written(page, 'alto')).toContain('<documentIdentifier>SE/RA/1</documentIdentifier>');
	});

	it('stands in JSON, and nowhere where nobody has said it', () => {
		expect(JSON.parse(written(page, 'json'))).toMatchObject({ about });
		for (const format of ['page', 'tei', 'alto', 'json'] as const)
			expect(written(linePage(), format)).not.toMatch(/"other"|<desc><|documentIdent|"about"/);
	});
});

describe('a line that only a person has written', () => {
	const page = writtenPage();

	it('has the place where its words were found, and none where they were not', () => {
		const [group] = JSON.parse(written(page, 'json')).groups;
		const places = group.lines.map(({ bbox }: { bbox?: object }) => bbox);
		expect(places.slice(2)).toEqual([{ x: 12, y: 104, w: 300, h: 36 }, undefined]);
		const rows = written(page, 'csv').trimEnd().split('\r\n');
		expect(rows.slice(3).map((row) => row.split(',').slice(-4))).toEqual([
			['12', '104', '300', '36'],
			['', '', '', ''],
		]);
		expect(written(page, 'alto')).toContain('<TextLine ID="block_0_line_3"><String');
		expect(written(page, 'hocr')).toContain('bbox 12 104 312 140');
		expect(written(page, 'hocr')).not.toContain('bbox 0 160 400 200');
	});
	it('leaves the others their places in PAGE, and has the outline of its region there', () => {
		const xml = written(page, 'page');
		expect(xml.match(/<TextLine /g)).toHaveLength(4);
		expect(xml).toContain('<Coords points="0,6 400,5 400,45 0,44"/>');
		expect(xml).toContain(`<TextLine id="line_r0_l3" custom="readingOrder {index:3;}">
        <Coords points="0,5 400,5 400,140 0,140" conf="0"/>
        <TextEquiv>
          <Unicode>fjärde</Unicode>`);
	});
});

describe('several pages', () => {
	const pages = [readerPage(), linePage(), { ...linePage(), name: 'page.png' }];

	it('are a ZIP with a file for each, two pages of one name kept apart', async () => {
		const file = await exportPages(pages, { format: 'alto', name: 'Volym 1/2', now: NOW });
		expect(file).toMatchObject({ name: 'Volym 1_2.zip', type: 'application/zip' });
		const files = unzipSync(file.bytes);
		expect(Object.keys(files)).toEqual(['A&B.alto.xml', 'page.alto.xml', 'page-2.alto.xml']);
		expect(text(files['A&B.alto.xml'] ?? new Uint8Array())).toBe(written(readerPage(), 'alto'));
	});
	it('have names in the ZIP that are not one to Windows or macOS either', async () => {
		// Both take capitals for small letters, and an Å for an A with a ring that is written after it.
		const names = ['Åbo.jpg', 'åbo.jpg', 'A\u030abo.jpg', 'ÅBO-2.jpg'];
		const { bytes } = await exportPages(
			names.map((name) => ({ ...linePage(), name })),
			{ format: 'alto', name: 'Volym', now: NOW },
		);
		expect(Object.keys(unzipSync(bytes))).toEqual([
			'Åbo.alto.xml',
			'åbo-2.alto.xml',
			'A\u030abo-3.alto.xml',
			'ÅBO-2-2.alto.xml',
		]);
	});
	it('are saved also on a computer whose clock has stopped, or is ahead of its time', async () => {
		for (const now of [new Date(0), new Date('2107-12-31T12:00:00Z'), new Date('2400-01-01')]) {
			const { bytes } = await exportPages(pages, { format: 'alto', name: 'Volym', now });
			expect(Object.keys(unzipSync(bytes))).toHaveLength(3);
		}
	});
	it('are one file when they are joined and the format can hold them', async () => {
		const options = { name: 'Volym', joined: true, now: NOW };
		const one = async (format: ExportOptions['format']) =>
			text((await exportPages(pages, { format, ...options })).bytes);
		expect(await one('txt')).toMatch(
			/^\[A&B\.jpg\]\n\nBref[^]*\n\n\n\[page\.jpg\]\n\nförsta raden/,
		);
		expect(await one('md')).toMatch(/^# A&B\.jpg\n\n## Bref/);
		expect(JSON.parse(await one('json')).pages).toHaveLength(3);
		expect((await one('hocr')).match(/class="ocr_page"/g)).toHaveLength(3);
		expect((await exportPages(pages, { format: 'page', ...options })).name).toBe('Volym.zip');
	});
	it('have a name that every file system takes', async () => {
		const named = async (name: string) =>
			(await exportPages(pages, { format: 'txt', name, joined: true, now: NOW })).name;
		expect(await named(' .Volym nr. 3: "brev". ')).toBe('Volym nr. 3_ _brev_.txt');
		expect(await named('A')).toBe('A.txt');
		expect(await named('. .')).toBe('page.txt');
	});
	it('one page is saved under its own name', async () => {
		const file = await exportPages([linePage()], { format: 'txt', name: 'Volym', now: NOW });
		expect(file).toMatchObject({ name: 'page.txt', type: 'text/plain' });
	});
});

/** What stands on the first page of a PDF, for a program that shows it: every piece of text, and its box on the picture. */
function laidIn(bytes: Uint8Array) {
	const raw = new TextDecoder('latin1').decode(bytes);
	const streams = [...raw.matchAll(/\/FlateDecode >>\nstream\n/g)].map(({ index, 0: { length } }) =>
		text(unzlibSync(bytes.subarray(index + length, raw.indexOf('\nendstream', index + length)))),
	);
	const [content = ''] = streams;
	const letters = new Map(
		[...streams.join('\n').matchAll(/^<(..)> <(....)>$/gm)].map(([, code, letter = '']) => [
			code,
			String.fromCharCode(Number.parseInt(letter, 16)),
		]),
	);
	const height = Number(/MediaBox \[0 0 \S+ (\S+)\]/.exec(raw)?.[1]);
	const pixels = (points: number) => Math.round((points * 300) / 72);
	const pieces = [
		...content.matchAll(/BT (\S+) Tz 1 0 0 1 (\S+) (\S+) Tm \/T0 (\S+) Tf <(\w+)> Tj ET/g),
	].map(([, stretch, x, y, size, codes = '']) => {
		const written = (codes.match(/../g) ?? []).map((code) => letters.get(code)).join('');
		const letter = (Number(size) / 2) * (Number(stretch) / 100);
		return {
			text: written,
			x: pixels(Number(x)),
			// Its letters stand on a line that is a little over the lower edge of its box.
			y: pixels(height - Number(y) - 0.78 * Number(size)),
			// The blank at its end does not count.
			w: pixels(letter * written.trimEnd().length),
			h: pixels(Number(size)),
		};
	});
	return { pieces, streams };
}

describe('PDF', () => {
	it('is asked for the pages’ images one at a time and says how far it is', async () => {
		const asked: string[] = [];
		const done: number[] = [];
		const file = await exportPages([readerPage(), linePage()], {
			format: 'pdf',
			name: 'Volym',
			now: NOW,
			image: (page) => {
				asked.push(page.name);
				return Promise.resolve(null);
			},
			onPage: (n) => done.push(n),
		});
		expect(file.name).toBe('Volym.pdf');
		expect(text(file.bytes.subarray(0, 8))).toBe('%PDF-1.7');
		expect(asked).toEqual(['A&B.jpg', 'page.jpg']);
		expect(done).toEqual([1, 2]);
	});
	it('keeps the text of a page whose picture is not there', async () => {
		const { bytes } = await exportPages([linePage()], {
			format: 'pdf',
			name: 'x',
			now: NOW,
			image: async () => null,
		});
		const raw = new TextDecoder('latin1').decode(bytes);
		expect(raw).not.toContain('/Subtype /Image');
		// Its first stream is what stands on the page: a run of text for each line.
		const start = raw.indexOf('stream\n') + 'stream\n'.length;
		const content = text(unzlibSync(bytes.subarray(start, raw.indexOf('\nendstream'))));
		expect(content.match(/ Tj/g)).toHaveLength(2);
	});
	it('has every word that stands somewhere at its place, and a blank between two', async () => {
		const page = linePage();
		const [second, first] = page.lines;
		if (!second || !first) throw new Error('no lines');
		const at = (x: number, w: number) => ({ x, y: 8, w, h: 32 });
		const words = [
			{ text: 'första', bbox: at(10, 150) },
			{ text: 'raden', bbox: at(200, 130) },
		];
		const placed = vi.fn(async (each: Page) => ({
			...each,
			lines: each.lines.map((line) => (line === first ? { ...line, words, placed: true } : line)),
		}));
		const { bytes } = await exportPages([page], { format: 'pdf', name: 'x', now: NOW, placed });
		expect(placed.mock.calls).toEqual([[page]]);
		expect(laidIn(bytes).pieces).toEqual([
			{ text: 'första ', x: 10, y: 8, w: 150, h: 32 },
			{ text: 'raden ', x: 200, y: 8, w: 130, h: 32 },
			// The other line has its own place only.
			{ text: 'andra raden ', x: 0, y: 50, w: 400, h: 40 },
		]);
	});
	it('says how large its letters are, which are not drawn: PDFium takes them for flat otherwise', async () => {
		const { bytes } = await exportPages([linePage()], { format: 'pdf', name: 'x', now: NOW });
		expect(laidIn(bytes).streams).toContain('500 0 0 -220 500 780 d1');
	});
	it('has a table of contents that points at every object', async () => {
		const { bytes } = await exportPages([linePage()], { format: 'pdf', name: 'x', now: NOW });
		const raw = new TextDecoder('latin1').decode(bytes);
		const table = Number(/startxref\n(\d+)/.exec(raw)?.[1]);
		const rows = raw.slice(table).split('\n').slice(3);
		const offsets = rows
			.filter((row) => row.endsWith(' n '))
			.map((row) => Number(row.slice(0, 10)));
		expect(offsets.length).toBeGreaterThan(6);
		offsets.forEach((offset, i) =>
			expect(raw.slice(offset)).toMatch(new RegExp(`^${i + 1} 0 obj\n`)),
		);
	});
});

describe('a table', () => {
	/** Two rows; the second lacks its last cell, and holds what every format has to escape. */
	const table: Page = {
		...linePage(),
		groups: [{ id: 'group-1', name: 'Table', lineIds: [0, 1], collapsed: false, reader: true }],
		lines: linePage()
			.lines.slice(0, 2)
			.map((line, i) => ({ ...line, text: ['Namn\tÅr\tNot', 'Olof | "Olle"\t<1882>'][i] ?? '' })),
	};

	it('has its cells a tab apart as text', () => {
		expect(written(table, 'txt')).toBe('Namn\tÅr\tNot\nOlof | "Olle"\t<1882>');
	});
	it('is a table in Markdown and TEI, every row as long as the longest', () => {
		expect(written(table, 'md')).toBe(
			'| Namn | År | Not |\n| --- | --- | --- |\n| Olof \\| "Olle" | <1882> |  |',
		);
		expect(written(table, 'tei')).toContain(
			'<row><cell>Olof | &quot;Olle&quot;</cell><cell>&lt;1882&gt;</cell><cell></cell></row>',
		);
	});
	it('gives its cells one by one in JSON, and a line to a row in CSV', () => {
		const [group] = JSON.parse(written(table, 'json')).groups;
		expect(group.lines[1].cells).toEqual(['Olof | "Olle"', '<1882>']);
		expect(written(table, 'csv').split('\r\n')[2]).toContain('"Olof | ""Olle""\t<1882>"');
	});
});

describe('the tables of a page as tables', () => {
	/** `name` with a table for each list of rows, a paragraph before each. */
	const page = (name: string, ...tables: string[][]): Page => {
		const texts = tables.flatMap((rows) => [['Text'], rows]);
		const lines = texts.flat().map((text, id) => ({
			id,
			text,
			bbox: { x: 0, y: 40 * id, w: 400, h: 30, confidence: 1 },
			confidence: 0.9,
			complete: true,
		}));
		let next = 0;
		const groups = texts.map((rows, i) => ({
			id: `group-${i}`,
			name: 'Text',
			lineIds: rows.map(() => next++),
			collapsed: false,
		}));
		return { ...linePage(), name, pageNumber: Number(name), lines, groups };
	};
	const names = ['Namn\tÅr\tNot', 'Olof "Olle"\t1882'];
	const sums = ['Summa\t-12,50'];
	const save = (pages: Page[], joined: boolean) =>
		exportPages(pages, { format: 'tables', name: 'Bok', joined, now: NOW });

	it('are the rows and columns of the page and no more, an empty row between two', () => {
		expect(written(page('4', names, sums), 'tables')).toBe(
			'\ufeffNamn,År,Not\r\n"Olof ""Olle""",1882,\r\n\r\nSumma,"-12,50"\r\n',
		);
	});
	it('have their empty rows, too, so that a row has the number that it has in the app', async () => {
		const table = ['Namn\tÅr', '\t', 'Olof\t1882'];
		expect(written(page('4', table), 'tables')).toBe('\ufeffNamn,År\r\n,\r\nOlof,1882\r\n');
		const file = await save([page('4', table), page('5', table)], true);
		expect(text(file.bytes).split('\r\n')[3]).toBe('4,,4,1,3,Olof,1882');
		// Nothing was read in a table that has no others.
		expect(hasContentFor(page('4', ['\t', '\t']), 'tables')).toBe(false);
	});
	it('have no row for a line with nothing in it that is none of them', () => {
		const table = page('4', ['Namn\tÅr', '', 'Olof\t1882', 'Lars\t18']);
		// The model came no further.
		table.lines.at(-1)!.complete = false;
		expect(written(table, 'tables')).toBe('\ufeffNamn,År\r\nOlof,1882\r\nLars,18\r\n');
	});
	it('are one table for several pages, with the place of each row before it', async () => {
		const file = await save([page('4', names, sums), page('5'), page('6', sums)], true);
		expect(file.name).toBe('Bok.tables.csv');
		expect(text(file.bytes).trimEnd().split('\r\n')).toEqual([
			'page,side,name,table,row,column 1,column 2,column 3',
			'4,,4,1,1,Namn,År,Not',
			'4,,4,1,2,"Olof ""Olle""",1882,',
			'4,,4,2,1,Summa,"-12,50",',
			'6,,6,1,1,Summa,"-12,50",',
		]);
	});
	it('have a file for each page that holds one', async () => {
		const file = await save([page('4', names), page('5'), page('6', sums)], false);
		expect(Object.keys(unzipSync(file.bytes))).toEqual(['4.tables.csv', '6.tables.csv']);
	});
	it('are a single file where only one of the pages holds one', async () => {
		const file = await save([page('4'), page('6', sums)], true);
		expect(file.name).toBe('6.tables.csv');
	});
	it('are looked at as they will stand in the file, alone or with other pages', () => {
		const first = page('4', names);
		expect(previewPage(first, 'tables', NOW)).toMatch(/^\ufeffNamn,/);
		expect(previewPage(first, 'tables', NOW, { joined: 'Bok' })).toMatch(/^\ufeffpage,/);
		// A format that has no other form for several pages shows the page itself.
		expect(previewPage(first, 'page', NOW, { joined: 'Bok' })).toBe(
			previewPage(first, 'page', NOW),
		);
	});
	it('leave a page out that holds none, as training data does where nobody has seen to a line', () => {
		const without = EXPORT_FORMATS.filter(({ id }) => !hasContentFor(page('5'), id));
		expect(without.map(({ id }) => id)).toEqual(['tables', 'training']);
		expect(hasContentFor(page('4', names), 'tables')).toBe(true);
	});
});
