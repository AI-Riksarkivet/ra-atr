/** The pages the tests write: one read by the page reader, one by the line pipeline. */
import { KINDS } from './kinds.ts';
import type { Page } from './page.ts';

/** A title, a text block of two lines, a picture, and a block that the read was cut off in. */
export function readerPage(): Page {
	const title = { x: 100, y: 100, w: 800, h: 100 };
	const text = { x: 100, y: 400, w: 800, h: 400 };
	const line = (id: number, words: string, rect = { x: 0, y: 0, w: 0, h: 0 }) => ({
		id,
		bbox: { ...rect, confidence: 0 },
		text: words,
		confidence: 0,
		complete: true,
	});
	return {
		name: 'A&B.jpg',
		pageNumber: 3,
		imageSize: { width: 1000, height: 2000 },
		lines: [
			line(0, 'Bref <1882>', title),
			{
				...line(1, 'Kära Syster', text),
				words: [
					{ text: 'Kära', bbox: { x: 123, y: 456, w: 78, h: 90 } },
					{ text: 'Syster', bbox: { x: 345, y: 456, w: 78, h: 90 } },
				],
			},
			line(2, 'och Svåger', text),
			line(3, 'afbrutet'),
		],
		groups: [
			{
				id: 'group-1',
				name: 'Title 1',
				lineIds: [0],
				collapsed: false,
				reader: true,
				blockClass: 'Title',
				rect: title,
				model: 'Page reader',
			},
			{
				id: 'group-2',
				name: 'Text 2',
				lineIds: [1, 2],
				collapsed: false,
				reader: true,
				blockClass: 'Text',
				rect: text,
				model: 'Page reader',
			},
			{
				id: 'group-3',
				name: 'Picture 3',
				lineIds: [],
				collapsed: false,
				reader: true,
				blockClass: 'Picture',
				rect: { x: 100, y: 900, w: 500, h: 500 },
			},
			{ id: 'group-4', name: '…', lineIds: [3], collapsed: false, reader: true },
		],
	};
}

/** Two lines with boxes of their own, the last one kept first. */
export function linePage(): Page {
	const line = (id: number, y: number, text: string, confidence: number) => ({
		id,
		bbox: { x: -4, y, w: 404, h: 40, confidence: 0.613 },
		text,
		confidence,
		complete: true,
	});
	return {
		name: 'page.jpg',
		source: 'https://example.org/page.jpg',
		imageSize: { width: 1000, height: 1500 },
		lines: [
			line(0, 50, 'andra raden', 0.8),
			{
				...line(1, 5, 'första raden', 0.9),
				bbox: {
					x: 0,
					y: 5,
					w: 400,
					h: 40,
					confidence: 0.613,
					polygon: [
						{ x: 0, y: 6 },
						{ x: 400, y: 5 },
						{ x: 400, y: 45 },
						{ x: 0, y: 44 },
					],
				},
			},
		],
		groups: [
			{ id: 'group-1', name: 'Brev', lineIds: [1, 0], collapsed: false, model: 'Swedish Lion' },
		],
	};
}

/** The same page with a third line that the model came half-way in, and a fourth of which it read nothing. */
export function cutPage(): Page {
	const page = linePage();
	const [line] = page.lines;
	const [group] = page.groups;
	if (!line || !group) throw new Error('no line');
	const failed = { ...line, confidence: 0.1, complete: false, failed: 'out of memory' };
	const [half, none] = [
		{ ...failed, id: 2, text: 'halv', bbox: { ...line.bbox, y: 90 } },
		{ ...failed, id: 3, text: '', bbox: { ...line.bbox, y: 130 } },
	];
	return {
		...page,
		lines: [...page.lines, half, none],
		groups: [{ ...group, lineIds: [1, 0, 2, 3] }],
	};
}

/** The same two lines, and two that a person has written below them: the words of the first of these were found on the page. */
export function writtenPage(): Page {
	const page = linePage();
	const [group] = page.groups;
	if (!group) throw new Error('no group');
	const word = (text: string, x: number, w: number) => ({ text, bbox: { x, y: 104, w, h: 36 } });
	const line = { confidence: 0, complete: true, edited: true, placed: true };
	return {
		...page,
		lines: [
			...page.lines,
			{
				...line,
				id: 2,
				text: 'tredje raden',
				bbox: { x: 12, y: 104, w: 300, h: 36, confidence: 0 },
				words: [word('tredje', 12, 120), word('raden', 150, 162)],
			},
			{
				...line,
				id: 3,
				text: 'fjärde',
				// About where it is thought to stand.
				bbox: { x: 0, y: 160, w: 400, h: 40, confidence: 0 },
				words: [word('fjärde', 0, 0)],
			},
		],
		groups: [{ ...group, lineIds: [1, 0, 2, 3] }],
	};
}

/** A block of each kind that has a name, one below the other, with the name of its kind in it. */
export function everyKind(): Page {
	const page = readerPage();
	const [, group] = page.groups;
	const [, line] = page.lines;
	if (!group || !line) throw new Error('no text');
	const placeOf = (i: number) => ({ x: 100, y: 100 * i, w: 800, h: 90 });
	return {
		...page,
		groups: KINDS.map((blockClass, i) => ({
			...group,
			blockClass,
			id: `group-${i}`,
			lineIds: [i],
			rect: placeOf(i),
		})),
		lines: KINDS.map((text, id) => ({
			...line,
			id,
			text,
			bbox: { ...placeOf(id), confidence: 0 },
		})),
	};
}

/** The same two lines on the right page of an opening, and on a page that lay on its side. */
export const partPages = (): { right: Page; turned: Page } => ({
	right: {
		...linePage(),
		pageNumber: 7,
		part: {
			rect: { x: 1000, y: 100, w: 1000, h: 1500 },
			turn: 0,
			scan: { width: 2000, height: 1600 },
			side: 'right',
		},
	},
	turned: {
		...linePage(),
		part: { rect: { x: 0, y: 0, w: 1500, h: 1000 }, turn: 90, scan: { width: 1500, height: 1000 } },
	},
});
