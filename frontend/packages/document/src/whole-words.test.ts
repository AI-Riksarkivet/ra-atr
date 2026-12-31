import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
	EXPORT_FORMATS,
	exportPages,
	outlinePage,
	previewPage,
	type ExportOptions,
	type FormatId,
} from './export.ts';
import { linePage, readerPage } from './fixtures.ts';
import { readTranscription } from './import/import.ts';
import type { Page } from './page.ts';
import { hasCutWords } from './whole-words.ts';

const NOW = new Date('2026-12-22T10:00:00Z');

/** A region with these lines; without `isMeasured`, one whose lines have no place of their own. */
function pageWith(texts: readonly string[], blockClass = 'Text', isMeasured = false): Page {
	const page = isMeasured ? linePage() : readerPage();
	const [line] = page.lines;
	const [group] = page.groups;
	if (!line || !group) throw new Error('no line');
	return {
		...page,
		lines: texts.map((text, id) => ({ ...line, id, text })),
		groups: [{ ...group, blockClass, lineIds: texts.map((_, id) => id) }],
	};
}
const whole = (page: Page, format: FormatId) =>
	previewPage(page, format, NOW, { wholeWords: true }) ?? '';

describe('a word that is cut over two lines, written in one piece', () => {
	it('stands in the line that it begins in, with the signs behind it', () => {
		const page = pageWith(['Han kom un¬', 'der, och', 'sedan']);
		expect(whole(page, 'txt')).toBe('Han kom under,\noch\nsedan');
		expect(previewPage(page, 'txt', NOW)).toBe('Han kom un¬\nder, och\nsedan');
	});
	it('is not made of a part that is left out before "och" or "eller"', () => {
		const page = pageWith(['in-', 'och utförsel, kyrko-', 'eller skol-', 'och un-', 'der']);
		expect(whole(page, 'txt')).toBe('in-\noch utförsel, kyrko-\neller skol-\noch under');
		// That mark is for a cut word alone.
		expect(whole(pageWith(['d¬', 'och']), 'txt')).toBe('doch');
	});
	it('takes its line with it where that has nothing else, also over three lines', () => {
		expect(whole(pageWith(['un¬', 'der']), 'txt')).toBe('under');
		expect(whole(pageWith(['Riks-', 'dags=', 'man i', 'Lund']), 'txt')).toBe(
			'Riksdagsman\ni\nLund',
		);
	});
	it('is told as the search tells it: before a capital, and behind a mark by itself, nothing is joined', () => {
		for (const texts of [
			['Karl-', 'Johan'],
			['och ¬', 'under'],
			['åren 1880-', 'och'],
			['tag un¬'],
		])
			expect(whole(pageWith(texts), 'txt')).toBe(texts.join('\n'));
	});
	it('leaves tables, code and formulas as they are', () => {
		const rows = ['Mjöl\tun-', 'der\t12'];
		expect(whole(pageWith(rows, 'Table'), 'txt')).toBe(rows.join('\n'));
		expect(whole(pageWith(['a-', 'b'], 'Formula'), 'txt')).toBe('a-\nb');
		expect(whole(pageWith(['a-', 'b'], 'Code'), 'txt')).toBe('a-\nb');
	});
	it('is so in Markdown and Word, and in the look at them', async () => {
		const page = pageWith(['Kyrko-', 'herden'], 'Title');
		expect(whole(page, 'md')).toBe('# Kyrkoherden');
		expect(outlinePage(page, 'docx', { wholeWords: true })).toEqual({
			parts: [{ kind: 'heading', level: 1, text: 'Kyrkoherden' }],
		});
		const options: ExportOptions = { format: 'docx', name: 'x', now: NOW, wholeWords: true };
		const { bytes } = await exportPages([page], options);
		const text = new TextDecoder().decode(unzipSync(bytes)['word/document.xml']);
		expect(text).toContain('>Kyrkoherden<');
	});
	it('stays in its two lines in TEI, which says that they are one word', () => {
		const page = pageWith(['Han kom un¬', 'der', 'tiden']);
		page.lines[0]!.tags = [{ kind: 'place', from: 2, to: 3 }];
		expect(whole(page, 'tei')).toContain(
			'<lb n="1"/>Han kom <placeName>un</placeName><lb n="2" break="no"/>der\n          <lb n="3"/>tiden',
		);
		expect(previewPage(page, 'tei', NOW)).not.toContain('break=');
	});
	it('is named whole at both of its parts in ALTO, whose lines stay as they are', () => {
		const xml = whole(pageWith(['Han kom un¬', 'der, och']), 'alto');
		expect(xml).toContain(
			'<String CONTENT="kom"/><SP/><String CONTENT="un" SUBS_TYPE="HypPart1" SUBS_CONTENT="under,"/><HYP CONTENT="¬"/></TextLine>',
		);
		expect(xml).toContain(
			'<String CONTENT="der," SUBS_TYPE="HypPart2" SUBS_CONTENT="under,"/><SP/><String CONTENT="och"/>',
		);
	});
	it('has no box of its own in ALTO, since nobody measured it', () => {
		const xml = whole(pageWith(['Han kom un¬', 'der'], 'Text', true), 'alto');
		expect(xml).toMatch(/<TextLine [^>]*HPOS/);
		expect(xml).toContain(
			'<String CONTENT="Han kom" WC="0.800"/><SP/><String CONTENT="un" WC="0.800" SUBS_TYPE="HypPart1"',
		);
		// This one is its whole line.
		expect(xml).toMatch(/<String CONTENT="der" HPOS="0"[^>]* SUBS_TYPE="HypPart2"/);
	});
	it('comes back from ALTO as it stands on the page', () => {
		const texts = ['Han kom un¬', 'der tiden'];
		const [back] = readTranscription(new TextEncoder().encode(whole(pageWith(texts), 'alto')));
		expect(back?.lines.map(({ text }) => text)).toEqual(texts);
	});
	it('can be asked for in running text and where the format has a way to say it', () => {
		const those = EXPORT_FORMATS.filter(({ joinsWords }) => joinsWords).map(({ id }) => id);
		expect(those).toEqual(['docx', 'txt', 'md', 'alto', 'tei']);
		const page = pageWith(['un¬', 'der']);
		for (const { id, joinsWords } of EXPORT_FORMATS)
			if (!joinsWords && id !== 'pdf')
				expect(whole(page, id)).toBe(previewPage(page, id, NOW) ?? '');
	});
	it('is looked for on a page before anybody is asked', () => {
		expect(hasCutWords(pageWith(['un¬', 'der']))).toBe(true);
		expect(hasCutWords(pageWith(['under', 'tiden']))).toBe(false);
		expect(hasCutWords(pageWith(['un-\t', 'der\t'], 'Table'))).toBe(false);
	});
});
