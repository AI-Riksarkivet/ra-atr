import { describe, expect, it } from 'vitest';
import { exportPages, previewPage, readTranscription, type Page } from '@ra-atr/document';
import { linesInOrder } from '#lib/library/content.ts';
import { contentOfScan, hasPlaces } from './content.ts';
import type { FoundText } from './match.ts';

const made = { at: 5, file: '0012.xml' };
const size = { width: 1000, height: 2000 };
const box = (x: number, y: number, w = 300, h = 40) => ({ x, y, w, h, confidence: 1 });

/** Two blocks: one whose lines have places, one of a page reader. */
const page = (): Page => ({
	name: '0012.jpg',
	imageSize: size,
	groups: [
		{ id: 'group-4', name: 'Region 4', lineIds: [7, 3], collapsed: false },
		{
			id: 'group-9',
			name: 'Page-Footer 9',
			lineIds: [5],
			collapsed: false,
			reader: true,
			rect: { x: 100, y: 1800, w: 500, h: 60 },
			blockClass: 'Page-Footer',
			model: 'Nemotron',
		},
	],
	lines: [
		{ id: 3, bbox: box(100, 200), text: 'jag mår väl', confidence: 0.5, complete: true },
		{ id: 5, bbox: box(100, 1800, 500, 60), text: '12', confidence: 0.9, complete: true },
		{ id: 7, bbox: box(100, 100), text: 'Kära moder', confidence: 0.9, complete: true },
	],
});
/** As it comes back from a file in that format. */
function found(format: 'page' | 'alto' | 'txt', of = page()): FoundText {
	const file = new TextEncoder().encode(previewPage(of, format, new Date(0))!);
	return { ...readTranscription(file)[0], file: '0012.xml', folder: '' };
}
const textsOf = (content: ReturnType<typeof contentOfScan>) =>
	linesInOrder(content).map(({ text }) => text);

it('a text has its blocks named, and all of it numbered as what is read', () => {
	const content = contentOfScan([found('page')], size, made);
	expect(content).toMatchObject({
		groups: [
			{ id: 'group-1', name: 'Region 1', lineIds: [0, 1] },
			{
				id: 'group-2',
				name: 'Page-Footer 2',
				lineIds: [2],
				reader: true,
				rect: { x: 100, y: 1800, w: 500, h: 60 },
			},
		],
		groupCounter: 2,
		lineCounter: 3,
		imageSize: size,
		made,
	});
	expect(textsOf(content)).toEqual(['Kära moder', 'jag mår väl', '12']);
	expect(content.lines[0].bbox).toEqual(box(100, 100));
});

describe('the places of a text', () => {
	it('say where to look for the words of a page reader, unless they are of a picture of another shape', () => {
		const of = page();
		Object.assign(of.lines[1]!, {
			placed: true,
			words: [{ text: '12', bbox: { x: 200, y: 1810, w: 40, h: 30 } }],
		});
		const smaller = contentOfScan([found('page', of)], { width: 500, height: 1000 }, made);
		expect(smaller.lines[2].words).toEqual([
			{ text: '12', bbox: { x: 100, y: 905, w: 20, h: 15 } },
		]);
		const cropped = contentOfScan([found('page', of)], { width: 1000, height: 1000 }, made);
		expect(cropped.lines[2]).not.toHaveProperty('words');
	});
	it('have the baselines with them, and lose them where they are of a picture of another shape', () => {
		const text = found('page');
		text.lines[0].bbox.baseline = [
			{ x: 100, y: 130 },
			{ x: 400, y: 131 },
		];
		const smaller = contentOfScan([text], { width: 500, height: 1000 }, made);
		expect(smaller.lines[0].bbox.baseline).toEqual([
			{ x: 50, y: 65 },
			{ x: 200, y: 66 },
		]);
		const other = contentOfScan([text], { width: 2000, height: 1000 }, made);
		expect(other.lines[0].bbox).not.toHaveProperty('baseline');
	});

	it('are found in the pixels of the scan, whatever size of it the file knew', () => {
		const text = found('alto');
		text.lines[0].bbox.polygon = [
			{ x: 100, y: 100 },
			{ x: 401, y: 90 },
			{ x: 400, y: 140 },
		];
		const { groups, lines } = contentOfScan([text], { width: 500, height: 1000 }, made);
		expect(lines[0].bbox).toEqual({
			...box(50, 50, 150, 20),
			polygon: [
				{ x: 50, y: 50 },
				{ x: 201, y: 45 },
				{ x: 200, y: 70 },
			],
		});
		expect(groups[1].rect).toEqual({ x: 50, y: 900, w: 250, h: 30 });
	});

	it('are taken as they are where one of the sizes is not known', () => {
		const text = { ...found('page'), size: null };
		expect(contentOfScan([text], size, made).lines[0].bbox).toEqual(box(100, 100));
		expect(contentOfScan([found('page')], null, made)).not.toHaveProperty('imageSize');
	});

	it('are left out where they are those of a picture of another shape', () => {
		const content = contentOfScan([found('page')], { width: 2000, height: 1000 }, made);
		expect(textsOf(content)).toEqual(['Kära moder', 'jag mår väl', '12']);
		expect(content.lines[0].bbox).toEqual({ x: 0, y: 0, w: 0, h: 0, confidence: 0 });
		expect(content.groups.map(({ reader, rect }) => [reader, rect])).toEqual([
			[true, undefined],
			[true, undefined],
		]);
		expect(hasPlaces(content)).toBe(false);
	});

	it('are none in plain text', () => {
		expect(hasPlaces(contentOfScan([found('txt')], size, made))).toBe(false);
		expect(hasPlaces(contentOfScan([found('page')], size, made))).toBe(true);
	});
});

it('the texts of both pages of an opening are one text of their scan', async () => {
	const halves = [found('page'), found('page')];
	const content = contentOfScan(halves, size, made);
	expect(textsOf(content)).toEqual([
		...textsOf(content).slice(0, 3),
		'Kära moder',
		'jag mår väl',
		'12',
	]);
	expect(content.groups.map(({ id, name, lineIds }) => [id, name, lineIds])).toEqual([
		['group-1', 'Region 1', [0, 1]],
		['group-2', 'Page-Footer 2', [2]],
		['group-3', 'Region 3', [3, 4]],
		['group-4', 'Page-Footer 4', [5]],
	]);
	expect(content.lines.map(({ id }) => id)).toEqual([0, 1, 2, 3, 4, 5]);
	// It is written like any other.
	const { bytes } = await exportPages([{ name: '0012.jpg', ...content }], {
		format: 'txt',
		name: '0012',
	});
	expect(new TextDecoder().decode(bytes)).toContain('jag mår väl\n\n12');
});
