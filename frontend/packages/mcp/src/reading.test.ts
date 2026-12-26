import { exportPages } from '@ra-atr/document';
import { describe, expect, it } from 'vitest';
import { byLines, opening, scan } from './reading.fixtures.ts';
import { pagesOf, textOf, wordCount } from './reading.ts';
import { readingSchema } from './wire.ts';

const [left, right] = pagesOf(opening);

describe('the pages of a reading', () => {
	it('know their scan and which part of it they are', () => {
		expect(left).toMatchObject({
			name: 'A0065848_00010.jpg',
			pageNumber: 10,
			source: 'https://archive.example/10.jpg',
			imageSize: { width: 300, height: 400 },
			part: { rect: { x: 0, y: 0, w: 300, h: 400 }, turn: 0, scan, side: 'left' },
		});
		expect(right!.part).toMatchObject({ turn: 180, side: 'right' });
		const [letter] = pagesOf(byLines);
		expect(letter).toMatchObject({ name: 'letter.jpg', imageSize: scan });
		expect([letter!.part, letter!.source, letter!.pageNumber]).toEqual([
			undefined,
			undefined,
			undefined,
		]);
	});

	it('have the blocks of a page reader, whose lines have no places of their own', () => {
		expect(
			left!.groups.map(({ name, blockClass, reader, rect, lineIds, model }) => [
				name,
				blockClass,
				reader,
				rect?.y,
				lineIds,
				model,
			]),
		).toEqual([
			['Title 1', 'Title', true, 10, [0], 'Swemotron-HTR'],
			['Text 2', 'Text', true, 50, [1, 2], 'Swemotron-HTR'],
		]);
		expect(left!.lines[1]).toMatchObject({
			id: 1,
			text: 'Commendera, swarade han',
			confidence: 0.8,
			complete: true,
			bbox: { x: 20, y: 50, w: 250, h: 300, confidence: 0 },
		});
		expect(left!.lines[1]!.words!.map(({ text, certainty }) => [text, certainty])).toEqual([
			['Commendera,', 0.5],
			['swarade', 0.9],
			['han', 1],
		]);
		const [anno, date] = left!.lines[0]!.words!;
		expect(anno).toEqual({
			text: 'Anno',
			certainty: 0.9,
			bbox: { x: 22, y: 12, w: 80, h: 20 },
			looked: { spot: [16, 8], at: new Float32Array([30, 20, 0.75, 60, 20, 0.25]) },
		});
		expect(date!.bbox.x).toBe(120);
		// Nobody said where these are.
		expect(left!.lines[2]!.words).toEqual([
			{ text: 'ney', certainty: 0.7, bbox: { x: 0, y: 0, w: 0, h: 0 } },
		]);
	});

	it('have a block without a place where the model broke off', () => {
		const last = right!.groups.at(-1)!;
		expect(last.rect).toBeUndefined();
		expect(right!.lines.at(-1)).toMatchObject({
			text: 'och sedan',
			confidence: 0,
			bbox: { x: 0, y: 0, w: 0, h: 0, confidence: 0 },
		});
		expect('words' in right!.lines.at(-1)!).toBe(false);
	});

	it('have the lines of a line model where they stand', () => {
		const [{ groups, lines }] = pagesOf(byLines) as [ReturnType<typeof pagesOf>[number]];
		expect(groups).toEqual([
			{
				id: 'group-1',
				name: 'paragraph (90%)',
				lineIds: [0],
				collapsed: false,
				model: 'Lines 2',
				rect: { x: 10, y: 20, w: 300, h: 80 },
				reader: false,
			},
			// Its text came in one piece.
			expect.objectContaining({ name: 'Text 2', lineIds: [1], reader: true }),
		]);
		expect(lines[0]!.bbox).toEqual({
			x: 12,
			y: 22,
			w: 200,
			h: 30,
			confidence: 0.91,
			polygon: [
				{ x: 12, y: 22 },
				{ x: 212, y: 24 },
				{ x: 210, y: 52 },
			],
		});
	});

	it('can be written as a file as the app writes them', async () => {
		const { name, bytes } = await exportPages(pagesOf(opening), {
			format: 'csv',
			name: 'Domböcker',
			joined: true,
		});
		expect(name).toBe('Domböcker.csv');
		expect(new TextDecoder().decode(bytes)).toContain('Commendera, swarade han');
	});
});

describe('the text of a reading', () => {
	it('says what it is, marks what the model was unsure of, and has each page apart', () => {
		expect(textOf(opening)).toBe(
			`Domböcker, SE/KrA/0082/I/1, 1688-1693. Scan 10 (A0065848_00010), read by Swemotron-HTR.
[?] stands behind the words that the model itself was less than 70 % sure of: 3 of 10.

<page name="A0065848_00010_left">
# Anno 1688

Commendera,[?] swarade han
ney
</page>

<page name="A0065848_00010_right">
| Rogh[?] | 12 t:r[?] |
| --- | --- |
| Korn |  |

och sedan

(It breaks off here: the model did not get to the end of the page.)
</page>`,
		);
	});

	it('says where what is looked for stands in it, and what does not', () => {
		const about = (...find: string[]) => textOf(opening, find).split('\n').slice(2, 4);
		expect(about('ANNO')).toEqual(['Found: “ANNO” in line 1 of the left page of scan 10.', '']);
		expect(about('n', 'och sedan')[0]).toBe(
			'Found: “n” in lines 1, 2 and 3 of the left page of scan 10 and lines 2 and 3 of the right page of scan 10; “och sedan” in line 3 of the right page of scan 10.',
		);
		const HIDDEN =
			'Old spellings were looked for too, but a letter that was misread can hide a word';
		expect(about('Per', 'Nils', 'ney', 'Erik')).toEqual([
			'Found: “ney” in line 3 of the left page of scan 10.',
			`Not in the text as it was read: “Per”, “Nils”, “Erik”. ${HIDDEN}: “Nils~” finds similar words as well.`,
		]);
		// Of so short a word nearly every other is one, and there is none where they were looked for.
		for (const each of ['Per', 'Nils~', '"Nils"'])
			expect(about(each)[0]).toBe(`Not in the text as it was read: “${each}”. ${HIDDEN}.`);
		expect(textOf(byLines, ['syster'])).toContain('“syster” in line 1 of letter.jpg.');
		expect(textOf(opening, [])).toBe(textOf(opening));
	});

	it('finds in it what a model has copied out of its own text', () => {
		const found = (find: string) => textOf(opening, [find]).split('\n')[2];
		expect(found('Commendera,[?] swarade han ney')).toMatch(/^Found: .* in line 2 of the left/);
		expect(found('| Rogh[?] | 12 t:r[?] |')).toMatch(/^Found: .* in line 1 of the right/);
	});

	it('says how it is spelled there, where that is not as it was asked for', () => {
		const [page] = byLines.pages;
		const lines = ['wid Qwarnen, och', 'Mölleqwarnen, 2 qvarnar', 'effter en kvarn¬', 'steen'];
		const old = {
			...byLines,
			pages: [{ ...page!, blocks: [{ box: null, lines: lines.map((text) => ({ text })) }] }],
		};
		const found = (...find: string[]) => textOf(old, find).split('\n')[2];
		expect(found('kvarn', 'och')).toBe(
			'Found: “kvarn” (other spellings: “Qwarnen”, “Mölleqwarnen” and “qvarnar”) in lines 1, 2 and 3 of letter.jpg; “och” in line 1 of letter.jpg.',
		);
		expect(found('en kvarnsten')).toBe(
			'Found: “en kvarnsten” (other spellings: “en kvarn¬ steen”) in line 3 of letter.jpg.',
		);
		expect(found('"kvarn"')).toBe('Found: “"kvarn"” in line 3 of letter.jpg.');
		expect(found('eftir~')).toBe(
			'Found: “eftir~” (similar words: “effter”) in line 3 of letter.jpg.',
		);
		expect(found('kvarner~ | kvarnen')).toBe(
			'Found: “kvarner~ | kvarnen” (other spellings: “Qwarnen” and “Mölleqwarnen”; similar words: “qvarnar”) in lines 1 and 2 of letter.jpg.',
		);
		expect(found('en')).toMatch(/^Found: “en” in lines/);
	});

	it('does not tell of every line of a common word', () => {
		const line = { text: 'och' };
		const [page] = byLines.pages;
		const many = {
			...byLines,
			pages: [{ ...page!, blocks: [{ box: null, lines: Array(20).fill(line) }] }],
		};
		expect(textOf(many, ['och'])).toContain(
			'“och” in lines 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 and 8 more of letter.jpg.',
		);
	});

	it('says so where every word is sure, and where nobody knows', () => {
		const sure = {
			...opening,
			pages: [{ ...opening.pages[0]!, blocks: [opening.pages[0]!.blocks[0]!] }],
		};
		expect(textOf(sure)).toContain('The model was at least 70 % sure of every word.');
		expect(textOf(byLines)).toContain('this model server does not say it');
		expect(textOf(byLines)).toMatch(/^letter\.jpg\. Read by Lines 2\.\n/);
		expect(textOf(byLines)).toContain('<page name="letter">');
	});

	it('says so where nothing was found, and what went otherwise', () => {
		const empty = { ...byLines, pages: [{ ...byLines.pages[0]!, blocks: [] }], notes: ['Uncut.'] };
		expect(textOf(empty)).toBe(
			'letter.jpg. Read by Lines 2.\nUncut.\n\n<page name="letter">\n(The model found no text on it.)\n</page>',
		);
	});
});

it('counts its words', () => {
	expect([wordCount(opening), wordCount(byLines)]).toEqual([12, 4]);
});

it('has the shape that is promised', () => {
	for (const reading of [opening, byLines]) expect(readingSchema.parse(reading)).toEqual(reading);
});
