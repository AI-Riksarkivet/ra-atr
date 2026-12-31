import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { exportPages, outlinePage, previewPage, type ExportOptions } from './export.ts';
import { linePage, partPages, readerPage } from './fixtures.ts';
import { sheetXml, type Sheet } from './formats/xlsx.ts';
import { readXml, type XmlNode } from './import/xml.ts';
import type { Page } from './page.ts';

const NOW = new Date('2026-12-28T10:00:00Z');

/** A page with these blocks: what kind each is, and its lines. A row of a table has a tab between its cells. */
function page(name: string, ...blocks: [cls: string, ...lines: string[]][]): Page {
	let next = 0;
	const lines = blocks.flatMap(([, ...texts]) =>
		texts.map((text) => ({
			id: ++next,
			text,
			bbox: { x: 0, y: 0, w: 0, h: 0, confidence: 0 },
			confidence: 0,
			complete: true,
		})),
	);
	let before = 0;
	const groups = blocks.map(([blockClass, ...texts], i) => ({
		id: `group-${i + 1}`,
		name: `${blockClass} ${i + 1}`,
		lineIds: texts.map(() => ++before),
		collapsed: false,
		reader: true,
		blockClass,
	}));
	return { name, pageNumber: Number(name), lines, groups };
}

/** The parts of a file of Word's or Excel's, by where they lie in it. */
async function partsIn(pages: Page[], format: ExportOptions['format'], joined = true) {
	const file = await exportPages(pages, { format, name: 'Dombok 1882', joined, now: NOW });
	const parts = Object.entries(unzipSync(file.bytes)).map(
		([path, bytes]) => [path, new TextDecoder().decode(bytes)] as const,
	);
	return { file, parts: new Map(parts) };
}

/** The tree with its attributes, too, without the prefixes of their namespaces. */
const bare = ({ name, attributes, children, text }: XmlNode): XmlNode => ({
	name,
	text,
	children: children.map(bare),
	attributes: Object.fromEntries(
		Object.entries(attributes).map(([key, value]) => [key.replace(/^\w+:/, ''), value]),
	),
});
const read = (xml: string | undefined): XmlNode => bare(readXml(xml ?? ''));

const all = (node: XmlNode, name: string): XmlNode[] => [
	...(node.name === name ? [node] : []),
	...node.children.flatMap((child) => all(child, name)),
];
const only = (node: XmlNode, name: string): XmlNode => {
	const [found, ...others] = all(node, name);
	if (!found || others.length > 0) throw new Error(`${others.length + 1} ${name}`);
	return found;
};

describe.each(['docx', 'xlsx'] as const)('a file for Word or Excel (%s)', (format) => {
	const table = ['Table', 'Namn\tÅr', 'Olof\t1882'] as [string, ...string[]];

	it('says of each of its parts what it is, and leads to every one', async () => {
		const { parts } = await partsIn([page('4', table), page('5', ['Text', 'Hej'])], format);
		const types = read(parts.get('[Content_Types].xml'));
		const typed = new Map(
			all(types, 'Override').map(({ attributes }) => [attributes.PartName, attributes.ContentType]),
		);
		const own = [...parts.keys()].filter((path) => !/\.rels$|^\[/.test(path));
		expect([...typed.keys()].toSorted()).toEqual(own.map((path) => `/${path}`).toSorted());
		// By these a program knows whether it can open the file at all.
		const OFFICE = 'application/vnd.openxmlformats-officedocument';
		const [main, kind, styles] = {
			docx: ['/word/document.xml', 'wordprocessingml.document.main', '/word/styles.xml'],
			xlsx: ['/xl/workbook.xml', 'spreadsheetml.sheet.main', '/xl/styles.xml'],
		}[format];
		expect(typed.get(main)).toBe(`${OFFICE}.${kind}+xml`);
		expect(typed.get(styles)).toBe(`${OFFICE}.${kind!.split('.')[0]}.styles+xml`);

		const reached = [...parts].flatMap(([path, xml]) => {
			if (!path.endsWith('.rels')) return [];
			const folder = path.replace(/_rels\/[^/]*$/, '');
			return all(read(xml), 'Relationship').map((to) => `${folder}${to.attributes.Target}`);
		});
		expect(reached.toSorted()).toEqual(own.toSorted());
		// Programs that open a file as it comes want to know first what is in it.
		expect([...parts.keys()][0]).toBe('[Content_Types].xml');
	});
	it('has the volume’s name as its title, and the day on which it was written', async () => {
		const { file, parts } = await partsIn([page('4', table), page('5', table)], format);
		expect(file.name).toBe(`Dombok 1882.${format}`);
		const about = read(parts.get('docProps/core.xml'));
		expect(only(about, 'title').text).toBe('Dombok 1882');
		expect(only(about, 'created').text).toBe('2026-12-28T10:00:00Z');
	});
	it('says which model its text is from, where that is known', async () => {
		const origin = async (given: Page) => {
			const { parts } = await partsIn([given], format);
			return only(read(parts.get('docProps/core.xml')), 'description').text;
		};
		const unknown = page('4', table);
		expect(await origin(unknown)).toBe('Machine transcription written by RA-ATR on 2026-12-28');
		const groups = unknown.groups.map((group) => ({ ...group, model: 'Swemotron-HTR' }));
		expect(await origin({ ...unknown, groups })).toBe(
			'Machine transcription written by RA-ATR on 2026-12-28 (Swemotron-HTR)',
		);
	});
	it('can be saved on a computer whose clock has stopped', async () => {
		const day = new Date(0);
		for (const joined of [true, false]) {
			const pages = [page('4', table), page('5', table)];
			const { bytes } = await exportPages(pages, { format, name: 'Dombok 1882', joined, now: day });
			expect(bytes.length).toBeGreaterThan(1000);
		}
	});
	it('is a file for each page where a person wants that', async () => {
		const { file, parts } = await partsIn([page('4', table), page('5', table)], format, false);
		expect(file.name).toBe('Dombok 1882.zip');
		expect([...parts.keys()]).toEqual([`4.${format}`, `5.${format}`]);
	});
	it('takes the signs that XML cannot hold as they are', async () => {
		const odd = page('4', ['Text', 'A & B <1882> "x"\u0007'], ['Table', '<a>\t&', '1\t2']);
		const { parts } = await partsIn([odd], format);
		const text = [...parts.values()].join('\n');
		expect(text).toContain('A &amp; B &lt;1882&gt;');
		expect(text).toContain('&lt;a&gt;');
		expect(text).not.toContain('\u0007');
	});
	it('is no text that could be looked at', () => {
		expect(previewPage(page('4', table), format, NOW)).toBeNull();
	});
});

describe('a Word file', () => {
	/** What stands in it, one below the other: a style and its text, or a table's rows. A line's end is `/`, a tab `→`. */
	async function bodyOf(pages: Page[]) {
		const { parts } = await partsIn(pages, 'docx');
		const body = only(read(parts.get('word/document.xml')), 'body');
		const textOf = (node: XmlNode): string =>
			node.children
				.map((child) => ({ t: child.text, br: '/', tab: '→' })[child.name] ?? textOf(child))
				.join('');
		const shown = body.children.flatMap((node): (string | string[][])[] => {
			if (node.name === 'tbl')
				return [all(node, 'tr').map((row) => all(row, 'tc').map((cell) => textOf(cell)))];
			if (node.name !== 'p' || textOf(node) === '') return [];
			const style = all(node, 'pStyle')[0]?.attributes.val;
			return [`${style ? `${style}: ` : ''}${textOf(node)}`];
		});
		return { body, shown, parts };
	}

	it('has the headings of the page as Word’s own, and lines that end where they do on the page', async () => {
		const { shown } = await bodyOf([
			page(
				'4',
				['Title', 'Domboken', 'för Medelstad'],
				['Section-header', 'Ting'],
				['Text', 'Kära', 'Syster'],
			),
		]);
		expect(shown).toEqual(['Heading1: Domboken för Medelstad', 'Heading2: Ting', 'Kära/Syster']);
	});
	it('has the headings where Word’s outline looks for them', async () => {
		const { parts } = await bodyOf([page('4', ['Title', 'Domboken'], ['Text', 'Hej'])]);
		const document = parts.get('word/document.xml');
		const text = (words: string) => `<w:r><w:t xml:space="preserve">${words}</w:t></w:r>`;
		expect(document).toContain(
			`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${text('Domboken')}</w:p><w:p>${text('Hej')}</w:p>`,
		);
		const styles = all(read(parts.get('word/styles.xml')), 'style');
		const levels = styles.flatMap((style) => {
			const about = style.children.find(({ name }) => name === 'pPr');
			const level = about?.children.find(({ name }) => name === 'outlineLvl');
			return level ? [[only(style, 'name').attributes.val, level.attributes.val]] : [];
		});
		expect(levels).toEqual([
			['heading 1', '0'],
			['heading 2', '1'],
			['heading 3', '2'],
		]);
		// Word wants what stands in a style in this order.
		const inside = (id: string) =>
			styles.find(({ attributes }) => attributes.styleId === id)?.children.map(({ name }) => name);
		expect(inside('Heading1')).toEqual(['name', 'basedOn', 'next', 'qFormat', 'pPr', 'rPr']);
		expect(inside('ListParagraph')).toEqual(['name', 'basedOn', 'qFormat', 'pPr']);
		expect(inside('Caption')).toEqual(['name', 'basedOn', 'qFormat', 'rPr']);
		// It knows its own styles by their names. The others have to be marked as somebody else's.
		const own = styles.filter(({ attributes }) => attributes.customStyle === '1');
		expect(own.map(({ attributes }) => attributes.styleId)).toEqual(['Small', 'Code', 'TableText']);
	});
	it('keeps a text together that has a number at the beginning of a line', async () => {
		const { shown } = await bodyOf([page('4', ['Text', 'Anno 1712 den', '12. Martij', '- blef'])]);
		expect(shown).toEqual(['Anno 1712 den/12. Martij/- blef']);
	});
	it('leaves no gap where a picture without a text stands on the page', async () => {
		const given = page('4', ['Text', 'Hej'], ['Picture'], ['Text', 'då']);
		given.groups[1]!.rect = { x: 0, y: 0, w: 100, h: 100 };
		const { body } = await bodyOf([given]);
		expect(body.children.map(({ name }) => name)).toEqual(['p', 'p', 'sectPr']);
	});
	it('has each page under its name, on a new sheet, with its own headings one step below', async () => {
		const { body, shown } = await bodyOf([
			page('4.jpg', ['Title', 'Domboken'], ['Section-header', 'Ting']),
			page('5.jpg', ['Text', 'Hej']),
			{ ...partPages().right, name: 'sida.jpg' },
		]);
		expect(shown.slice(0, 5)).toEqual([
			'Heading1: 4',
			'Heading2: Domboken',
			'Heading3: Ting',
			'Heading1: 5',
			'Hej',
		]);
		expect(shown).toContain('Heading1: sida_right');
		const breaks = all(body, 'p').filter((p) => all(p, 'pageBreakBefore').length > 0);
		expect(breaks.map((p) => all(p, 't')[0]?.text)).toEqual(['5', 'sida_right']);
	});
	it('has a paragraph for each entry of a list, with the sign that stands before it', async () => {
		const { shown } = await bodyOf([
			page(
				'4',
				['List-item', '- Ansökan', 'av Olof', '- Beslut', '3) Dom'],
				['List-item', 'utan tecken'],
			),
		]);
		expect(shown).toEqual([
			'ListParagraph: - Ansökan/av Olof',
			'ListParagraph: - Beslut',
			'ListParagraph: 3) Dom',
			'ListParagraph: utan tecken',
		]);
	});
	it('sets a caption and what stands small on the page apart from the text', async () => {
		const { shown } = await bodyOf([
			page(
				'4',
				['Caption', 'Kartan'],
				['Footnote', '1. Se ovan'],
				['Page_header', 'Protokoll'],
				['Page-number', '12'],
				['Marginalia', 'N:o 4'],
				['Code', 'a = 1'],
			),
		]);
		expect(shown).toEqual([
			'Caption: Kartan',
			'Small: 1. Se ovan',
			'Small: Protokoll',
			'Small: 12',
			'Small: N:o 4',
			'Code: a = 1',
		]);
	});
	it('has every style that it uses', async () => {
		const { parts } = await bodyOf([
			page(
				'4',
				['Title', 'a'],
				['Section-header', 'b'],
				['List-item', 'c'],
				['Caption', 'd'],
				['Footnote', 'e'],
				['Code', 'f'],
				['Table', 'g\th'],
			),
			page('5', ['Section-header', 'b']),
		]);
		const styles = all(read(parts.get('word/styles.xml')), 'style').map(
			(s) => s.attributes.styleId,
		);
		const document = read(parts.get('word/document.xml'));
		const used = ['pStyle', 'tblStyle']
			.flatMap((name) => all(document, name))
			.map((s) => s.attributes.val);
		expect(used.length).toBeGreaterThan(8);
		expect(used.filter((name) => !styles.includes(name))).toEqual([]);
	});
	it('has tables of its own kind, every row as long as the longest', async () => {
		const { body, shown } = await bodyOf([
			page('4', ['Table', 'Namn\tÅr\tNot', 'Olof\t1882'], ['Table', 'Summa\t12']),
		]);
		expect(shown).toEqual([
			[
				['Namn', 'År', 'Not'],
				['Olof', '1882', ''],
			],
			[['Summa', '12']],
		]);
		// To Word a cell without a paragraph is a damaged file, also where nothing stands in it.
		const cells = all(body, 'tc');
		expect(cells).toHaveLength(8);
		expect(cells.filter((cell) => cell.children.at(-1)?.name !== 'p')).toEqual([]);
		// It takes two tables for one unless a paragraph stands between them, and wants one after the last.
		const kinds = body.children.map(({ name }) => name);
		expect(kinds.filter((kind, i) => kind === 'tbl' && kinds[i + 1] !== 'p')).toEqual([]);
	});
	it('has the empty rows of a table, too', async () => {
		const { shown } = await bodyOf([page('4', ['Table', 'Namn\tÅr', '\t', 'Olof\t1882'])]);
		expect(shown).toEqual([
			[
				['Namn', 'År'],
				['', ''],
				['Olof', '1882'],
			],
		]);
	});
	it('gives a column the room that its longest text needs, and never more than the sheet has', async () => {
		const long = Array.from({ length: 9 }, (_, i) => `En lång anteckning nummer ${i}`).join('\t');
		const { body } = await bodyOf([
			page('4', ['Table', 'Nr\tNamn', '1\tOlof Persson i Backa']),
			page('5', ['Table', long]),
		]);
		const [small, large] = all(body, 'tblGrid').map((grid) =>
			all(grid, 'gridCol').map(({ attributes }) => Number(attributes.w)),
		);
		expect(small![1]).toBeGreaterThan(3 * small![0]!);
		const sum = (widths: number[]) => widths.reduce((all, width) => all + width, 0);
		const [upright, lying] = all(body, 'sectPr').map((section) => {
			const [size, margin] = [only(section, 'pgSz').attributes, only(section, 'pgMar').attributes];
			return Number(size.w) - Number(margin.left) - Number(margin.right);
		});
		expect(sum(small!)).toBeLessThan(upright!);
		expect(sum(large!)).toBeLessThanOrEqual(lying!);
		expect(sum(large!)).toBeGreaterThan(0.98 * lying!);
	});
	it('breaks no word in a table that has room for all of them', async () => {
		// Their widths in Times New Roman, in thousandths of its size. A table's text is 10 points high.
		const words = {
			Nr: 1055,
			Summa: 3056,
			MMWW: 3666,
			Ålder: 2277,
			WWWW: 3776,
			'1882': 2000,
			'½': 750,
		};
		const row = Object.keys(words).join('\t');
		const { body } = await bodyOf([page('4', ['Table', row])]);
		const widths = all(only(body, 'tblGrid'), 'gridCol').map(({ attributes }) =>
			Number(attributes.w),
		);
		const sides = 200;
		Object.values(words).forEach((width, c) => {
			expect(widths[c], row.split('\t')[c]).toBeGreaterThan(0.2 * width + sides);
			expect(widths[c], row.split('\t')[c]).toBeLessThan(0.2 * width * 1.3 + sides + 60);
		});
	});
	it('takes the room that is missing from the columns with long texts', async () => {
		const long = 'En lång anteckning om hvad som sades vid tinget den dagen';
		const { body } = await bodyOf([
			page('4', ['Table', ['Summa', long, long, long, long].join('\t')]),
		]);
		const widths = all(body, 'gridCol').map(({ attributes }) => Number(attributes.w));
		const sum = widths.reduce((all, width) => all + width, 0);
		// An upright sheet with its margins has 9638. "Summa" needs 611, and its cell 200 beside it.
		expect(sum).toBeLessThanOrEqual(9638);
		expect(sum).toBeGreaterThan(0.99 * 9638);
		expect(widths[0]).toBeGreaterThan(811);
		expect(widths[0]).toBeLessThan(1100);
	});
	it('gives the room that is left to the columns with long texts, the longer the more', async () => {
		const long = 'En lång anteckning om hvad som sades vid tinget den dagen, och af hvem. ';
		const widthsOf = async (...row: string[]) => {
			const { body } = await bodyOf([page('4', ['Table', row.join('\t')])]);
			return all(body, 'gridCol').map(({ attributes }) => Number(attributes.w));
		};
		const [nr, note] = await widthsOf('12', long.repeat(4));
		// An upright sheet with its margins has 9638, and nobody else needs it.
		expect(nr).toBeLessThan(500);
		expect(nr! + note!).toBeGreaterThan(0.99 * 9638);
		expect(nr! + note!).toBeLessThanOrEqual(9638);
		const [, more, less] = await widthsOf('12', long.repeat(6), long.repeat(3));
		expect(more! / less!).toBeGreaterThan(1.2);
		expect(less).toBeGreaterThan(3000);
		// A text that has one line in less room than that keeps it.
		const [, one] = await widthsOf('12', long);
		expect(one).toBeLessThan(0.75 * 9638);
		expect(one).toBeGreaterThan(0.4 * 9638);
	});
	it('makes all columns narrower where not even their words have room', async () => {
		const row = [...Array.from({ length: 62 }, () => 'Summa'), 'En lång anteckning om tinget'];
		const { body } = await bodyOf([page('4', ['Table', row.join('\t')])]);
		const widths = all(body, 'gridCol').map(({ attributes }) => Number(attributes.w));
		// A sheet on its side has 14570 for the 63 columns.
		expect(widths.reduce((all, width) => all + width, 0)).toBeLessThanOrEqual(14570);
		expect(Math.min(...widths)).toBeGreaterThan(200);
		expect(widths[62]).toBeGreaterThan(widths[0]!);
	});
	it('leaves a sheet upright for a few columns with long texts', async () => {
		const text = 'En lång anteckning om hvad som sades vid tinget';
		const { body } = await bodyOf([page('4', ['Table', [text, text, text, text].join('\t')])]);
		expect(only(body, 'pgSz').attributes.orient).toBeUndefined();
	});
	it('lays only that sheet on its side on which a wide table stands', async () => {
		const wide = ['Table', Array.from({ length: 12 }, (_, i) => `kolumn ${i}`).join('\t')] as [
			string,
			...string[],
		];
		const { body } = await bodyOf([
			page('4', ['Text', 'Hej']),
			page('5', wide),
			page('6', ['Text', 'Hej']),
			page('7', ['Text', 'Hej']),
		]);
		const sections = all(body, 'sectPr').map((section) => only(section, 'pgSz').attributes);
		expect(sections.map(({ orient }) => orient)).toEqual([undefined, 'landscape', undefined]);
		expect(sections.map(({ w, h }) => Number(w) > Number(h))).toEqual([false, true, false]);
		// What says how a page's sheets lie belongs to its last paragraph, or a part of it would lie as the page after it.
		const last = all(body, 'p').filter((p) => all(p, 'sectPr').length > 0);
		expect(last.map((p) => body.children.indexOf(p))).toEqual([1, 4]);
		expect(body.children.map((node) => all(node, 't')[0]?.text)).toEqual([
			'4',
			'Hej',
			'5',
			'kolumn 0',
			undefined,
			'6',
			'Hej',
			'7',
			'Hej',
			undefined,
		]);
		// A new section begins on a new sheet by itself: a break besides would leave an empty one.
		const breaks = all(body, 'p').filter((p) => all(p, 'pageBreakBefore').length > 0);
		expect(breaks.map((p) => all(p, 't')[0]?.text)).toEqual(['7']);
	});
	it('writes a table as lines that has more columns than Word can hold', async () => {
		const row = (n: number) => Array.from({ length: n }, (_, i) => String(i)).join('\t');
		const { shown } = await bodyOf([page('4', ['Table', row(63)], ['Table', row(64), 'a\tb'])]);
		expect(shown[0]).toHaveLength(1);
		expect(shown[1]).toBe(`${row(64).replaceAll('\t', '→')}/a→b`);
	});
	it('has no red line under old spelling, and is no file of an old Word', async () => {
		const { parts } = await bodyOf([page('4', ['Text', 'Hafver'])]);
		const settings = read(parts.get('word/settings.xml'));
		expect(all(settings, 'hideSpellingErrors')).toHaveLength(1);
		expect(all(settings, 'hideGrammaticalErrors')).toHaveLength(1);
		const [mode] = all(settings, 'compatSetting').map(({ attributes }) => attributes);
		expect(mode).toMatchObject({ name: 'compatibilityMode', val: '15' });
	});
	it('can be opened when nothing was read on the page', async () => {
		const { body } = await bodyOf([{ name: 'tom.jpg', lines: [], groups: [] }]);
		expect(body.children.map(({ name }) => name)).toEqual(['p', 'sectPr']);
	});
	it('can be looked at before it is saved', () => {
		const given = page(
			'4.jpg',
			['Title', 'Domboken'],
			['Text', 'Kära', 'Syster'],
			['Table', 'a\tb'],
		);
		expect(outlinePage(given, 'docx')).toEqual({
			parts: [
				{ kind: 'heading', level: 1, text: 'Domboken' },
				{ kind: 'text', lines: ['Kära', 'Syster'] },
				{ kind: 'table', rows: [['a', 'b']] },
			],
		});
		expect(outlinePage(given, 'docx', { joined: 'Bok' })).toMatchObject({
			parts: [
				{ kind: 'heading', level: 1, text: '4' },
				{ kind: 'heading', level: 2, text: 'Domboken' },
				{},
				{},
			],
		});
		expect(outlinePage(given, 'txt')).toBeNull();
	});
});

describe('an Excel file', () => {
	/** Its sheets, each cell as a person sees it: a number, or a text in quotes. */
	async function sheetsOf(pages: Page[]) {
		const { parts } = await partsIn(pages, 'xlsx');
		const strings = all(read(parts.get('xl/sharedStrings.xml')), 'si').map(
			(si) => only(si, 't').text,
		);
		const files = new Map(
			all(read(parts.get('xl/_rels/workbook.xml.rels')), 'Relationship').map(({ attributes }) => [
				attributes.Id,
				`xl/${attributes.Target}`,
			]),
		);
		const listed = all(read(parts.get('xl/workbook.xml')), 'sheet').map(
			({ attributes }) => attributes,
		);
		expect(listed.map(({ sheetId }) => sheetId)).toEqual(listed.map((_, i) => String(i + 1)));
		const sheets = listed.map(({ name, id }) => {
			const sheet = read(parts.get(files.get(id)!));
			const rows = all(sheet, 'row').map((row) =>
				Object.fromEntries(
					all(row, 'c').map((cell) => {
						const value = only(cell, 'v').text;
						const column = cell.attributes.r!.replace(/\d+$/, '');
						return [column, cell.attributes.t === 's' ? strings[Number(value)] : Number(value)];
					}),
				),
			);
			return { name, sheet, rows };
		});
		return { sheets, parts, strings };
	}
	const table = ['Table', 'Namn\tÅr\tSumma', 'Olof "Olle"\t1882'] as [string, ...string[]];

	it('has each table of a page on a sheet of its own, as it stands there, and the lines after them', async () => {
		const { sheets } = await sheetsOf([page('4', table, ['Text', 'Hej'], ['Table', 'Summa\t12'])]);
		expect(sheets.map(({ name }) => name)).toEqual(['Table 1', 'Table 2', 'Lines']);
		expect(sheets[0]!.rows).toEqual([
			{ A: 'Namn', B: 'År', C: 'Summa' },
			{ A: 'Olof "Olle"', B: 1882 },
		]);
		expect(sheets[1]!.rows).toEqual([{ A: 'Summa', B: 12 }]);
		expect(sheets[2]!.rows).toHaveLength(5);
		const numbers = all(sheets[2]!.sheet, 'row').map(({ attributes }) => attributes.r);
		expect(numbers).toEqual(['1', '2', '3', '4', '5']);
	});
	it('has a row under the same number among the tables and among the lines', async () => {
		const own = ['Table', 'Namn\tÅr', '\t', 'Olof\t1882'] as [string, ...string[]];
		const { sheets } = await sheetsOf([page('4', own), page('5', own)]);
		const [tables, lines] = sheets.map(({ rows }) => rows);
		expect(tables!.filter(({ F }) => F === 'Olof').map(({ E }) => E)).toEqual([3, 3]);
		const read = lines!.filter(({ G }) => G === 'Olof\t1882');
		expect(read.map(({ F }) => F)).toEqual([3, 3]);
	});
	it('takes a number for one in the first column too, but no name of a page', async () => {
		const own = ['Table', '1882\tOlof'] as [string, ...string[]];
		const { sheets } = await sheetsOf([page('4', own), page('5', own)]);
		expect(sheets[0]!.rows.slice(1).map(Object.values)).toEqual([
			[4, '4', 1, 1, 1882, 'Olof'],
			[5, '5', 1, 1, 1882, 'Olof'],
		]);
	});
	it('can be opened when nothing was read on the page', async () => {
		const { sheets } = await sheetsOf([{ name: 'tom.jpg', lines: [], groups: [] }]);
		expect(sheets.map(({ name, rows }) => [name, rows.length])).toEqual([['Lines', 1]]);
	});
	it('has columns as wide as their longest text, but none wider than a window', async () => {
		const { sheets } = await sheetsOf([
			page('4', ['Table', `a\tOlof Persson\t${'x'.repeat(200)}`, 'b\tÅke\tc']),
		]);
		const columns = all(sheets[0]!.sheet, 'col').map(({ attributes }) => attributes);
		expect(columns.map(({ min, max, width }) => [min, max, width])).toEqual([
			['1', '1', '6'],
			['2', '2', '14'],
			['3', '3', '60'],
		]);
	});
	it('sets only the names of the columns in bold', async () => {
		const { sheets, parts } = await sheetsOf([page('4', table)]);
		const styles = read(parts.get('xl/styles.xml'));
		const fonts = all(only(styles, 'fonts'), 'font');
		const kinds = all(only(styles, 'cellXfs'), 'xf');
		const isBold = (cell: XmlNode) => {
			const font = kinds[Number(cell.attributes.s)]!.attributes.fontId;
			return all(fonts[Number(font)]!, 'b').length > 0;
		};
		const rows = sheets.map(({ sheet }) =>
			all(sheet, 'row').map((row) => [...new Set(all(row, 'c').map(isBold))]),
		);
		expect(rows).toEqual([
			[[false], [false]],
			[[true], [false], [false]],
		]);
	});
	it('has the tables of a volume below each other, with the place of each row before it', async () => {
		const { sheets } = await sheetsOf([
			page('4', table),
			page('5', ['Text', 'Hej']),
			page('6', table),
		]);
		expect(sheets.map(({ name }) => name)).toEqual(['Tables', 'Lines']);
		expect(sheets[0]!.rows.map(Object.values)).toEqual([
			['page', 'side', 'name', 'table', 'row', 'column 1', 'column 2', 'column 3'],
			[4, '4', 1, 1, 'Namn', 'År', 'Summa'],
			[4, '4', 1, 2, 'Olof "Olle"', 1882],
			[6, '6', 1, 1, 'Namn', 'År', 'Summa'],
			[6, '6', 1, 2, 'Olof "Olle"', 1882],
		]);
	});
	it('has the names of the columns in view, and lets a person filter by them', async () => {
		const { sheets, parts } = await sheetsOf([page('4', table), page('6', table)]);
		for (const [i, { sheet, rows }] of sheets.entries()) {
			const end = `$${'H L'.split(' ')[i]}$${rows.length}`;
			expect(only(sheet, 'pane').attributes).toMatchObject({
				state: 'frozen',
				ySplit: '1',
				topLeftCell: 'A2',
			});
			expect(only(sheet, 'autoFilter').attributes.ref).toBe(`A1:${end.replaceAll('$', '')}`);
			const names = all(read(parts.get('xl/workbook.xml')), 'definedName');
			expect(names[i]!.text).toBe(`${['Tables', 'Lines'][i]}!$A$1:${end}`);
		}
		// A page's own table has whatever row stands first on the page there.
		const alone = await sheetsOf([page('4', table)]);
		expect(all(alone.sheets[0]!.sheet, 'pane')).toEqual([]);
		expect(all(alone.sheets[0]!.sheet, 'autoFilter')).toEqual([]);
		const filtered = all(read(alone.parts.get('xl/workbook.xml')), 'definedName');
		expect(filtered.map(({ attributes }) => attributes.localSheetId)).toEqual(['1']);
	});
	it('takes only that for a number which looks the same as one', async () => {
		const same = ['0', '7', '1882', '99999999999'];
		const text = [
			'007',
			'1,50',
			'1.50',
			'12/2',
			'1-12',
			'-5',
			'+5',
			'1 234',
			'1e9',
			'100000000000',
			'½',
			'',
		];
		const { sheets } = await sheetsOf([
			page('4', ['Table', ...[...same, ...text].map((cell) => `x\t${cell}`)]),
		]);
		const read = sheets[0]!.rows.map(({ B }) => B);
		expect(read).toEqual([...same.map(Number), ...text.slice(0, -1), undefined]);
		// Nor does Excel put a warning beside those that it would take for one.
		expect(only(sheets[0]!.sheet, 'ignoredError').attributes).toMatchObject({
			numberStoredAsText: '1',
			sqref: 'A1:B16',
		});
	});
	it('never runs as a formula what was read', async () => {
		const { sheets, parts } = await sheetsOf([
			page('4', ['Table', '=1+1\t@SUM(A1)', '-\t+x'], ['Text', '=HYPERLINK("x")']),
		]);
		expect(sheets[0]!.rows).toEqual([
			{ A: '=1+1', B: '@SUM(A1)' },
			{ A: '-', B: '+x' },
		]);
		expect([...parts.values()].join('')).not.toMatch(/<f[ >]/);
	});
	it('has a row for each line, with its place and how sure the model was as a percentage', async () => {
		const { sheets, parts } = await sheetsOf([linePage(), readerPage()]);
		const [head, first] = sheets[0]!.rows;
		expect(Object.values(head!)).toEqual([
			'page',
			'side',
			'name',
			'block',
			'class',
			'line',
			'text',
			'confidence',
			'x',
			'y',
			'width',
			'height',
		]);
		expect(first).toMatchObject({ F: 1, G: 'första raden', H: 0.9, I: 0, J: 5, K: 400, L: 40 });
		const styles = all(only(read(parts.get('xl/styles.xml')), 'cellXfs'), 'xf');
		const shares = all(sheets[0]!.sheet, 'c').filter(
			({ attributes }) => styles[Number(attributes.s)]!.attributes.numFmtId === '9',
		);
		expect(shares.length).toBeGreaterThan(0);
		expect(shares.filter(({ attributes }) => !/^H\d+$/.test(attributes.r!))).toEqual([]);
		const numbers = sheets[0]!.rows.slice(1).filter(({ H }) => H !== undefined);
		expect(shares).toHaveLength(numbers.length);
		// The page reader does not say how sure it was.
		expect(sheets[0]!.rows.at(-1)!.H).toBeUndefined();
	});
	it('says nothing else than was read, whatever Excel would make of it', async () => {
		const { strings, parts } = await sheetsOf([
			page('4', [
				'Text',
				'kod _x0041_ och _x1_',
				' med blank ',
				'x'.repeat(40_000),
				'y'.repeat(32_767),
			]),
		]);
		// A cell of Excel's holds 32,767 signs.
		expect(strings).toContain('y'.repeat(32_767));
		// `_x0041_` is an A to Excel, unless its first sign is written that way itself.
		expect(strings).toContain('kod _x005F_x0041_ och _x1_');
		expect(strings).toContain(' med blank ');
		const written = parts.get('xl/sharedStrings.xml')!;
		// Excel takes the blanks round a text away unless it is told not to.
		expect(written).toContain('<t xml:space="preserve"> med blank </t>');
		expect(written).toContain('<t>kod ');
		expect(strings).toContain(`${'x'.repeat(32_766)}…`);
	});
	it('goes on in another sheet where one is full', async () => {
		const { sheetsFor } = await import('./formats/xlsx.ts');
		const rows = [['a'], [1], [2], [3], [4], [5]];
		const split = sheetsFor({ name: 'Lines', hasHead: true, rows }, 3);
		expect(split.map(({ name }) => name)).toEqual(['Lines', 'Lines 2', 'Lines 3']);
		expect(split.map((sheet) => sheet.rows)).toEqual([
			[['a'], [1], [2]],
			[['a'], [3], [4]],
			[['a'], [5]],
		]);
		expect(sheetsFor({ name: 'Lines', hasHead: true, rows }, 6)).toHaveLength(1);
		const bare = sheetsFor({ name: 'Table', hasHead: false, rows }, 4);
		expect(bare.map((sheet) => sheet.rows)).toEqual([
			[['a'], [1], [2], [3]],
			[[4], [5]],
		]);
	});
	it('names its columns as Excel does, however many there are', () => {
		const row = Array.from({ length: 730 }, (_, i) => i);
		const sheet: Sheet = { name: 'x', hasHead: false, rows: [row] };
		const cells = all(read(sheetXml(sheet, () => 0)), 'c').map(({ attributes }) => attributes.r);
		expect([0, 25, 26, 51, 52, 701, 702, 729].map((i) => cells[i])).toEqual([
			'A1',
			'Z1',
			'AA1',
			'AZ1',
			'BA1',
			'ZZ1',
			'AAA1',
			'ABB1',
		]);
	});
	it('can be looked at before it is saved', () => {
		const outline = outlinePage(page('4', table), 'xlsx');
		expect(outline).toMatchObject({
			sheets: [
				{
					name: 'Table',
					hasHead: false,
					rows: [
						['Namn', 'År', 'Summa'],
						['Olof "Olle"', 1882, ''],
					],
				},
				{ name: 'Lines', hasHead: true },
			],
		});
		expect(outlinePage(page('4', table), 'xlsx', { joined: 'Bok' })).toMatchObject({
			sheets: [{ name: 'Tables' }, { name: 'Lines' }],
		});
		expect(outlinePage(page('4', ['Text', 'Hej']), 'xlsx')).toMatchObject({
			sheets: [{ name: 'Lines' }],
		});
	});
});
