import { describe, expect, it } from 'vitest';
import { previewPage } from './export.ts';
import { readerPage } from './fixtures.ts';
import type { Page } from './page.ts';

/** A page with a region of each of these kinds, one below the other, and what stands in it. */
function pageOf(...regions: [kind: string | undefined, ...texts: string[]][]): Page {
	const page = readerPage();
	const [line] = page.lines;
	const [group] = page.groups;
	if (!line || !group) throw new Error('no text');
	let next = 0;
	const groups = regions.map(([blockClass, ...texts], i) => ({
		...group,
		id: `group-${i}`,
		blockClass,
		lineIds: texts.map(() => next++),
		rect: { x: 100, y: 100 * i, w: 800, h: 90 },
	}));
	const lines = regions.flatMap(([, ...texts]) => texts).map((text, id) => ({ ...line, id, text }));
	return { ...page, groups, lines };
}
/** What stands in the page's body, without the places and the numbers of the lines. */
const body = (page: Page): string =>
	/<div type="page">\s*<pb[^>]*\/>([^]*)<\/div>\s*<\/body>/
		.exec(previewPage(page, 'tei')!)![1]!
		.replace(/ (?:facs|n)="[^"]*"/g, '')
		.replace(/\s*\n\s*/g, '');

describe('what a region is in TEI', () => {
	it('a heading is the head of a division, which has what follows it', () => {
		const page = pageOf(
			['Text', 'före'],
			['Title', 'Dombok'],
			['Section-header', 'Vintertinget', '1712'],
			['Text', 'Kom för rätten'],
			['Section-header', 'Sommartinget'],
		);
		expect(body(page)).toBe(
			'<p><lb/>före</p>' +
				'<div><head type="Title"><lb/>Dombok</head><head type="Section-header"><lb/>Vintertinget<lb/>1712</head><p><lb/>Kom för rätten</p></div>' +
				'<div><head type="Section-header"><lb/>Sommartinget</head></div>',
		);
	});
	it('a note says that it stands in the margin, or at the foot of the page', () => {
		expect(body(pageOf(['Marginalia', 'böter 3 mk'], ['Footnote', '1) se ovan']))).toBe(
			'<note type="Marginalia" place="margin"><lb/>böter 3 mk</note>' +
				'<note type="Footnote" place="bottom"><lb/>1) se ovan</note>',
		);
	});
	it('what is on every page beside its text is fw, and is no part of a division’s text', () => {
		expect(
			body(
				pageOf(
					['Page-header', 'Göta hovrätt'],
					['Page-number', '12'],
					['page_footer', 'Tryckt 1712'],
				),
			),
		).toBe(
			'<fw type="header" place="top"><lb/>Göta hovrätt</fw><fw type="pageNum"><lb/>12</fw>' +
				'<fw type="footer" place="bottom"><lb/>Tryckt 1712</fw>',
		);
	});
	it('all others stay what they were, and each has its place', () => {
		const page = pageOf(['Caption', 'Karta'], [undefined, 'text'], ['signature mark', 'A2']);
		expect(body(page)).toBe(
			'<ab type="Caption"><lb/>Karta</ab><p><lb/>text</p><ab type="signature_mark"><lb/>A2</ab>',
		);
		const placed = previewPage(pageOf(['Title', 'Dombok'], ['Marginalia', 'nota']), 'tei')!;
		expect(placed).toContain('<head type="Title" facs="#page_1_block_1">');
		expect(placed).toContain('<note type="Marginalia" place="margin" facs="#page_1_block_2">');
	});
	it('a table stays one, whatever it was called', () => {
		expect(body(pageOf(['Section-header', 'Mjöl\t12']))).toBe(
			'<table><row><cell>Mjöl</cell><cell>12</cell></row></table>',
		);
	});
});
