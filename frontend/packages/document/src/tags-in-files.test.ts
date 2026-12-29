import { describe, expect, it } from 'vitest';
import { previewPage, type FormatId } from './export.ts';
import { linePage, readerPage } from './fixtures.ts';
import { readTranscription } from './import/import.ts';
import type { Page } from './page.ts';
import { taggedIn, type Tag } from './tags.ts';

const written = (page: Page, format: FormatId) => previewPage(page, format) ?? '';

/** A page with these lines, and what is tagged in each. */
function pageWith(page: Page, lines: readonly { text: string; tags?: Tag[] }[]): Page {
	const own = page.groups.flatMap(({ lineIds }) => lineIds);
	lines.forEach((line, i) =>
		Object.assign(
			page.lines.find(({ id }) => id === own[i])!,
			line,
		),
	);
	return page;
}
const TITLE = { text: '"Anna & Co", 1882', tags: [{ kind: 'ship', from: 0, to: 3 }] };
const LINES = [
	{
		text: 'Kära Anna Berg, i Norrköping.',
		tags: [
			{ kind: 'person', from: 1, to: 3 },
			{ kind: 'place', from: 4, to: 5 },
		],
	},
	{ text: 'den 3 maj 1882', tags: [{ kind: 'date', from: 1, to: 4 }] },
];
const reader = () => pageWith(readerPage(), [TITLE, ...LINES]);
const namesOn = ({ lines }: Pick<Page, 'lines'>) =>
	lines
		.flatMap(taggedIn)
		.map(({ kind, text }) => `${kind}: ${text}`)
		.sort();

describe('tags in a file', () => {
	it('are names, places and dates in TEI, and of a kind of a person’s own', () => {
		const tei = written(reader(), 'tei');
		expect(tei).toContain(
			'Kära <persName>Anna Berg</persName>, i <placeName>Norrköping</placeName>.',
		);
		expect(tei).toContain('den <date>3 maj 1882</date>');
		expect(tei).toContain('&quot;<rs type="ship">Anna &amp; Co</rs>&quot;, 1882');
	});
	it('stand in the cell of a table that they are in', () => {
		const table = pageWith(readerPage(), [
			TITLE,
			{ text: 'Mjöl\tAnna Berg\t12', tags: [{ kind: 'person', from: 1, to: 3 }] },
			{ text: 'Råg' },
		]);
		table.groups[1]!.blockClass = 'Table';
		const tei = written(table, 'tei');
		expect(tei).toContain(
			'<row><cell>Mjöl</cell><cell><persName>Anna Berg</persName></cell><cell>12</cell></row>',
		);
		expect(tei).toContain('<row><cell>Råg</cell><cell></cell><cell></cell></row>');
	});
	it.each([
		['whose lines have places', () => pageWith(linePage(), LINES)],
		['of a page reader, which has the text of a region in one', reader],
	])('come back from the PAGE XML of a page %s', (_name, page) => {
		const xml = written(page(), 'page');
		const [read] = readTranscription(new TextEncoder().encode(xml));
		expect(namesOn(page()).length).toBeGreaterThan(2);
		expect(namesOn(read!)).toEqual(namesOn(page()));
	});
	it('are read as Transkribus writes them', () => {
		const xml = written(pageWith(linePage(), [{ text: 'Till Anna Berg' }]), 'page').replace(
			'readingOrder {index:0;}">\n        <Coords',
			'readingOrder {index:0;} textStyle {offset:0; length:4; bold:true;} person {offset:5; length:9; continued:true;} abbrev {offset:40; length:3;}">\n        <Coords',
		);
		expect(xml).toContain('continued');
		expect(namesOn(readTranscription(new TextEncoder().encode(xml))[0]!)).toEqual([
			'person: Anna Berg',
		]);
	});
	it('have a column for each kind in CSV, and none where there are none', () => {
		const [names, ...rows] = written(reader(), 'csv').trim().split('\r\n');
		expect(names).toMatch(/,height,tag: person,tag: place,tag: date,tag: ship$/);
		expect(rows[1]).toMatch(/,Anna Berg,Norrköping,,$/);
		expect(written(readerPage(), 'csv')).not.toContain('tag:');
	});
	it('are listed in JSON with the letter that they begin at', () => {
		const { groups } = JSON.parse(written(reader(), 'json'));
		expect(groups[1].lines[1].tags).toEqual([{ kind: 'date', text: '3 maj 1882', offset: 4 }]);
		expect(groups[1].lines[0].tags).toHaveLength(2);
	});
});
