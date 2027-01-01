import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { validateXML } from 'xmllint-wasm';
import { previewPage } from './export.ts';
import { everyKind, linePage, partPages, readerPage, writtenPage } from './fixtures.ts';
import type { Page } from './page.ts';

const schema = (name: string) =>
	readFileSync(new URL(`../schemas/${name}`, import.meta.url), 'utf8');
// ALTO names the schema it builds on by its address; the validator has no network and looks for a file.
const alto = schema('alto-4-4.xsd').replace(
	'http://www.loc.gov/standards/xlink/xlink.xsd',
	'xlink.xsd',
);
const page = schema('page-2019-07-15.xsd');
const tei = schema('tei-part.rng');
const xlink = [{ fileName: 'xlink.xsd', contents: schema('xlink.xsd') }];

const placed = readerPage();
for (const line of placed.lines) line.placed = true;
const { imageSize: _, ...unsized } = linePage();
const seen = linePage();
seen.lines[0]!.edited = true;
seen.lines[1]!.checked = true;
const table = readerPage();
table.groups[1]!.blockClass = 'Table';
table.groups[1]!.lineIds.push(9);
table.lines[1]!.text = 'Mjöl\t12';
table.lines.push({ ...table.lines[2]!, id: 9, text: '\t' });
const named = linePage();
named.lines[0]!.tags = [{ kind: 'person', from: 0, to: 1 }];
named.lines[1]!.tags = [{ kind: 'fartygets namn', from: 0, to: 1 }];
const based = linePage();
based.lines[1]!.bbox.baseline = [
	{ x: 0, y: 40 },
	{ x: 400.4, y: 41 },
];
const ownKinds = everyKind();
ownKinds.groups[0]!.blockClass = 'signature mark';
const numberAlone = everyKind();
numberAlone.groups = numberAlone.groups.filter(({ blockClass }) => blockClass === 'Page-number');
numberAlone.lines = numberAlone.lines.filter(({ id }) => id === numberAlone.groups[0]!.lineIds[0]);
const cut = linePage();
cut.lines[1]!.text = 'första ra¬';
cut.lines[0]!.text = 'den andra';
const described = linePage();
described.about = { title: 'Bref <1882> & "svar"', date: '1882-03-04', reference: 'SE/RA/1/2' };
const pages: Record<string, Page> = {
	'a page that a list says what it is': described,
	'a page that a list knows only the date of': { ...linePage(), about: { date: 'omkring 1700' } },
	'a page with words that a person has tagged': named,
	'a page with a word that is cut over two lines': cut,
	'a page with a line that has a baseline': based,
	'a page of reader blocks': readerPage(),
	'a page of reader blocks whose words were found': placed,
	'a page with a table that has an empty row': table,
	'a page with a block of every kind': everyKind(),
	'a page of measured lines': linePage(),
	'a page whose lines a person has seen to': seen,
	'a page with lines that only a person has written': writtenPage(),
	'a page whose size is not known': unsized,
	'the right page of an opening': partPages().right,
	'a page that lay on its side': partPages().turned,
	'a page with kinds of region that other programs have words for': ownKinds,
	'a page of nothing but its number': numberAlone,
	'an empty page': { name: 'tom.jpg', lines: [], groups: [], imageSize: { width: 10, height: 10 } },
};

it.each(Object.entries(pages))('%s is valid ALTO 4.4 and PAGE 2019-07-15', async (_name, given) => {
	const validate = (format: 'alto' | 'page') =>
		validateXML({
			xml: [
				{
					fileName: 'page.xml',
					contents: previewPage(given, format, undefined, { wholeWords: true }) ?? '',
				},
			],
			schema: [format === 'alto' ? alto : page],
			preload: format === 'alto' ? xlink : [],
		});
	expect((await validate('alto')).errors).toEqual([]);
	expect((await validate('page')).errors).toEqual([]);
});

it.each(Object.entries(pages))('%s keeps to TEI’s rules', async (_name, given) => {
	const contents = previewPage(given, 'tei', undefined, { wholeWords: true }) ?? '';
	const { errors } = await validateXML({
		xml: [{ fileName: 'page.xml', contents }],
		schema: [tei],
		extension: 'relaxng',
	});
	expect(errors).toEqual([]);
});

it('TEI’s rules are really asked', async () => {
	const contents = previewPage(linePage(), 'tei')!.replace('<pb', '<p>x</p><head>y</head><pb');
	const { valid } = await validateXML({
		xml: [{ fileName: 'page.xml', contents }],
		schema: [tei],
		extension: 'relaxng',
	});
	expect(valid).toBe(false);
});
