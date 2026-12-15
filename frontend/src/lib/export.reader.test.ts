import { describe, expect, it } from 'vitest';
import { exportAltoXML, exportJSON, exportPageXML, exportPlainText } from './export';
import { splitBlocks } from './reader/answer';
import { applyBlocks, beginRead, finishRead } from './reader-document';
import type { ImageDocument } from './types';

const block = (x1: number, y1: number, text: string, x2: number, y2: number, cls: string) =>
	`<x_${x1}><y_${y1}>${text}<x_${x2}><y_${y2}><class_${cls}>`;

/** A page read by the reader: a title, a text block of two lines, and a block the read never closed. */
function readerDoc(): ImageDocument {
	const doc: ImageDocument = {
		id: 'doc-1',
		name: 'A&B.jpg',
		imageUrl: '',
		imageData: new ArrayBuffer(0),
		lines: [],
		groups: [],
		lineCounter: 0,
		groupCounter: 0,
		imageSize: { width: 1000, height: 2000 },
	};
	const read = beginRead(doc, { x: 0, y: 0, w: 1000, h: 2000 }, true);
	const raw =
		block(0.1, 0.05, 'Bref <1882>', 0.9, 0.1, 'Title') +
		block(0.1, 0.2, 'Kära Syster\noch Svåger', 0.9, 0.4, 'Text') +
		'<x_0.1><y_0.5>afbrutet';
	applyBlocks(doc, read.id, splitBlocks(raw, { open: true }), { width: 1000, height: 2000 });
	finishRead(doc, read.id, { status: 'incomplete' });
	return doc;
}

/** The same page as the line pipeline leaves it: lines with their own boxes. */
function pipelineDoc(): ImageDocument {
	return {
		id: 'doc-2',
		name: 'page.jpg',
		imageUrl: '',
		imageData: new ArrayBuffer(0),
		lines: [
			{
				id: 0,
				bbox: { x: 10, y: 50, w: 400, h: 40, confidence: 0.9 },
				text: 'andra',
				confidence: 0.8,
				complete: true,
			},
			{
				id: 1,
				bbox: { x: 10, y: 5, w: 400, h: 40, confidence: 0.9 },
				text: 'första raden',
				confidence: 0.9,
				complete: true,
			},
		],
		groups: [{ id: 'group-1', name: 'Group 1', lineIds: [0, 1], collapsed: false }],
		lineCounter: 2,
		groupCounter: 1,
	};
}

describe('plain text', () => {
	it('gives the blocks in the order the model wrote them, a blank line between blocks', () => {
		expect(exportPlainText(readerDoc())).toBe('Bref <1882>\n\nKära Syster\noch Svåger\n\nafbrutet');
	});
	it('still sorts a line-pipeline page by position', () => {
		expect(exportPlainText(pipelineDoc())).toBe('första raden\nandra');
	});
});

describe('JSON', () => {
	it('gives a block its class and rectangle, and its lines text only', () => {
		const out = JSON.parse(exportJSON(readerDoc()));
		expect(out.image).toEqual({ width: 1000, height: 2000 });
		expect(out.groups[1]).toEqual({
			name: 'Text 2',
			class: 'Text',
			rect: { x: 100, y: 400, w: 800, h: 400 },
			lines: [{ text: 'Kära Syster' }, { text: 'och Svåger' }],
		});
		expect(out.groups[2]).toMatchObject({ class: null, rect: null, lines: [{ text: 'afbrutet' }] });
		expect(JSON.stringify(out)).not.toContain('bbox');
		expect(JSON.stringify(out)).not.toContain('confidence');
	});
});

describe('ALTO', () => {
	const xml = exportAltoXML(readerDoc());

	it('takes the page size from the image', () => {
		expect(xml).toContain('<Page ID="page_0" PHYSICAL_IMG_NR="0" WIDTH="1000" HEIGHT="2000">');
	});
	it('writes a block with its rectangle and its class as a tag', () => {
		expect(xml).toContain('<OtherTag ID="class_Title" LABEL="Title" TYPE="block class"/>');
		expect(xml).toContain(
			'<TextBlock ID="block_1" TAGREFS="class_Text" HPOS="100" VPOS="400" WIDTH="800" HEIGHT="400">',
		);
	});
	it('writes the lines of a block without positions or confidence', () => {
		expect(xml).toContain(
			'<TextLine ID="block_1_line_0"><String CONTENT="Kära"/><SP/><String CONTENT="Syster"/></TextLine>',
		);
		const lines = xml.split('\n').filter((l) => l.includes('<TextLine'));
		expect(lines).toHaveLength(4);
		for (const line of lines) expect(line).not.toMatch(/HPOS|VPOS|WIDTH|HEIGHT|WC=/);
	});
	it('keeps the text of a block that never closed, without a rectangle', () => {
		expect(xml).toContain('<TextBlock ID="block_2">');
	});
	it('escapes the text and the file name', () => {
		expect(xml).toContain('CONTENT="&lt;1882&gt;"');
		expect(xml).toContain('<fileName>A&amp;B.jpg</fileName>');
	});
});

describe('PAGE', () => {
	const xml = exportPageXML(readerDoc());

	it('writes a block as a region with its text, lines kept as newlines, and no TextLine', () => {
		expect(xml).toContain(
			'<TextRegion id="region_1" custom="readingOrder {index:1;} structure {type:Text;}">',
		);
		expect(xml).toContain('<Coords points="100,400 900,400 900,800 100,800"/>');
		expect(xml).toContain('<Unicode>Kära Syster\noch Svåger</Unicode>');
		expect(xml).not.toContain('<TextLine');
	});
	it('leaves out a block without a rectangle and says so', () => {
		expect(xml).not.toContain('afbrutet');
		expect(xml).toContain('<!-- 1 block without a rectangle left out');
		expect(xml.match(/<RegionRefIndexed/g)).toHaveLength(2);
	});
	it('gives the image size', () => {
		expect(xml).toContain('imageWidth="1000" imageHeight="2000"');
	});
});

describe('a page with both kinds of group', () => {
	const doc = readerDoc();
	doc.lines.push({
		id: 99,
		bbox: { x: 10, y: 1800, w: 400, h: 40, confidence: 0.9 },
		text: 'en rad',
		confidence: 0.75,
		complete: true,
	});
	doc.groups.push({ id: 'group-9', name: 'Group 9', lineIds: [99], collapsed: false });

	it('keeps the line boxes of the line-pipeline group only', () => {
		const alto = exportAltoXML(doc);
		expect(alto).toContain(
			'<TextLine ID="block_3_line_0" HPOS="10" VPOS="1800" WIDTH="400" HEIGHT="40">',
		);
		expect(alto.split('\n').filter((l) => /<TextLine [^>]*HPOS/.test(l))).toHaveLength(1);
		const page = exportPageXML(doc);
		expect(page.match(/<TextLine /g)).toHaveLength(1);
		expect(page).toContain('<Coords points="10,1800 410,1800 410,1840 10,1840"/>');
	});
});
