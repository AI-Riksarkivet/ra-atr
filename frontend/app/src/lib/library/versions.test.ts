import { describe, expect, it } from 'vitest';
import { partsOf, wholeOf } from '@ra-atr/document';
import type { OwnPrompt } from '@ra-atr/reading';
import type { Line } from '#lib/types.ts';
import { linesInOrder, type Content } from './content.ts';
import {
	aboutText,
	FROM_FILES,
	isOn,
	isSameAgain,
	originOf,
	readersOf,
	textOn,
	versionOf,
} from './versions.ts';

const size = { width: 2000, height: 1000 };
const [left, right] = partsOf({ as: 'pages', turn: 0, at: 0.5 }, size);
/** The scan without a narrow strip at each side. */
const cropped = { ...wholeOf(size), rect: { x: 100, y: 0, w: 1800, h: 1000 } };

const line = (id: number, text: string, x = 100): Line => ({
	id,
	text,
	bbox: { x, y: 100 * id, w: 300, h: 40, confidence: 1 },
	confidence: 0.9,
	complete: true,
});
/** Two blocks, the second of which has the page's first line. */
const text = (more: Partial<Content> = {}): Content => ({
	groups: [
		{ id: 'group-2', name: 'Title', lineIds: [2], collapsed: false, model: 'Tridis' },
		{ id: 'group-1', name: 'Text', lineIds: [0, 1], collapsed: false, model: 'Nemotron' },
	],
	groupCounter: 2,
	lines: [line(0, 'Kära moder'), line(1, 'jag mår väl', 1200), line(2, 'Upsala')],
	lineCounter: 3,
	imageSize: size,
	...more,
});

it('the lines of a text are read block by block, those that are there', () => {
	const said = (of: Content) => linesInOrder(of).map(({ text }) => text);
	expect(said(text())).toEqual(['Upsala', 'Kära moder', 'jag mår väl']);
	expect(said(text({ lines: [line(1, 'jag mår väl')] }))).toEqual(['jag mår väl']);
});

it('what is known of a text is what has read it, how long it is, and what a person has seen of it', () => {
	const lines = [
		line(0, 'a'),
		{ ...line(1, 'b'), checked: true },
		{ ...line(2, 'c'), edited: true },
	];
	const known = { models: ['Tridis', 'Nemotron'], lines: 3, seen: 2 };
	expect(aboutText(text({ lines }))).toEqual(known);
	const made = { at: 5, file: '0001.xml' };
	expect(versionOf(text({ lines, made, part: left }), 'v-1')).toEqual({
		id: 'v-1',
		part: left,
		made,
		...known,
	});
});

describe('what a person had a model asked for a text', () => {
	const [words, more] = ['Läs sidan.', 'Läs marginalen.'];
	const rect = { x: 0, y: 0, w: 2000, h: 1000 };
	/** Reads of the two groups, and of one that is gone. */
	const asked = (...prompts: (OwnPrompt | undefined)[]): Content => ({
		...text({
			reads: prompts.map((prompt, i) => {
				const read = { id: `read-${i}`, rect, whole: false, status: 'done', groupIds: [] } as const;
				return { ...read, groupIds: [], ...(prompt && { prompt }) };
			}),
		}),
		groups: text().groups.map((group, i) => ({ ...group, readId: `read-${i}` })),
	});

	it('is known of it, each thing once, where it was not the usual', () => {
		expect(aboutText(asked())).not.toHaveProperty('prompts');
		expect(aboutText(asked({ words }, { words })).prompts).toEqual([{ words }]);
		expect(aboutText(asked({ words }, { words, asRegions: true })).prompts).toHaveLength(2);
		// Of the third nothing stands there any more.
		expect(aboutText(asked({ words }, { words }, { words: more })).prompts).toEqual([{ words }]);
		expect(aboutText(asked(undefined, undefined, { words }))).not.toHaveProperty('prompts');
	});

	it('is not all of it where a part was read as usual, whichever was read first', () => {
		for (const both of [asked(undefined, { words }), asked({ words }, undefined)]) {
			expect(aboutText(both).prompts).toEqual([{ words }, {}]);
			expect(isSameAgain(both, asked({ words }, { words }))).toBe(false);
		}
		const [one, other] = [asked({ words }, { words: more }), asked({ words: more }, { words })];
		expect(isSameAgain(one, other)).toBe(true);
		expect(originOf(aboutText(one))).toBe(originOf(aboutText(other)));
	});

	it('is not told of a table, which is asked for in words that are made for one', () => {
		const read = asked({ words }, undefined);
		const reads = read.reads!.map((one, i) => ({ ...one, ...(i === 1 && { asTable: true }) }));
		expect(aboutText({ ...read, reads }).prompts).toEqual([{ words }]);
		expect(originOf(aboutText({ ...read, reads }))).toBe(originOf(aboutText(asked({ words }))));
	});

	it('makes it a text of its own, also where the model says the same', () => {
		expect(isSameAgain(asked({ words }), asked({ words }))).toBe(true);
		expect(isSameAgain(asked(), asked({ words }))).toBe(false);
		expect(isSameAgain(asked({ words }), asked({ words: more }))).toBe(false);
		expect(isSameAgain(asked(), asked({ asRegions: true }))).toBe(false);
	});

	it('is what texts of several pages have in common, or not', () => {
		const models = ['Qwen', 'Tridis'];
		const [plain, one, other] = [[], [{ words }, {}], [{ words: more, asRegions: true as const }]];
		const origins = [plain, one, other].map((prompts) => originOf({ models, prompts }));
		expect(new Set(origins).size).toBe(3);
		expect(originOf({ models })).toBe(origins[0]);
		expect(origins.map(readersOf)).toEqual([
			{ models, prompts: plain },
			{ models, prompts: one },
			{ models, prompts: other },
		]);
		// Whatever is written in it, it takes no part in how origins are told apart.
		const odd = { words: 'a\tb\nc\vd "e"' };
		expect(readersOf(originOf({ models, prompts: [odd] }))).toEqual({ models, prompts: [odd] });
		expect(originOf({ models, prompts: [odd] })).not.toContain('\t');
	});
});

it('texts of several pages are of one origin where the same model has read them, wherever it ran', () => {
	const read = (...models: string[]) => originOf({ models });
	expect(read('swemotron-htr')).toBe(read('Swemotron-HTR'));
	expect(read('Swemotron-HTR')).not.toBe(read('Swemotron-HTR', 'Tridis'));
	expect(originOf({ models: ['Tridis'], made: { at: 5 } })).toBe(read('Tridis'));
	// What is in a file may be by the same model: that is not known.
	expect(originOf({ models: ['Tridis'], made: { at: 5, file: '0001.xml' } })).toBe(FROM_FILES);
});

describe('a text is one of a page’s', () => {
	it('where it is of the same part of the scan, or of so much that it covers most of the page', () => {
		expect(isOn(undefined, {})).toBe(true);
		expect(isOn(left, { part: left })).toBe(true);
		// That of the whole scan is one of each of its two pages.
		expect([isOn(wholeOf(size), { part: left }), isOn(wholeOf(size), { part: right })]).toEqual([
			true,
			true,
		]);
		expect(isOn(cropped, {})).toBe(true);
		// The scan has been cut a little further to the left since.
		const narrow = { ...left, rect: { ...left.rect, w: 900 } };
		expect([isOn(left, { part: narrow }), isOn(narrow, { part: left })]).toEqual([true, true]);
	});

	it('and not where it is of the other half, or of one half of what the page is', () => {
		expect([isOn(left, { part: right }), isOn(left, {}), isOn(right, { part: cropped })]).toEqual([
			false,
			false,
			false,
		]);
		const [upper, lower] = [0, 500].map((y) => ({ ...left, rect: { x: 0, y, w: 2000, h: 500 } }));
		expect(isOn(upper, { part: lower })).toBe(false);
	});
});

describe('a text on the page', () => {
	it('is as it was where that is the same part of the scan, but for what is the page’s own', () => {
		const old = text({ part: left, arrangedByHand: undefined });
		const on = textOn(old, {
			part: left,
			imageSize: { width: 1000, height: 1000 },
			arrangedByHand: true,
		});
		expect(on.lines).toEqual(old.lines);
		expect([on.imageSize, on.arrangedByHand]).toEqual([{ width: 1000, height: 1000 }, true]);
	});

	it('has only the lines that stand there, where these are on it', () => {
		const on = textOn(text({ part: wholeOf(size) }), { part: right });
		expect(linesInOrder(on).map(({ text }) => text)).toEqual(['jag mår väl']);
		expect(on.lines[0].bbox).toMatchObject({ x: 200, y: 100 });
		expect([on.part, on.imageSize]).toEqual([right, { width: 1000, height: 1000 }]);
	});

	it('stands on another part of the scan than it was read on', () => {
		const old = text({ part: cropped });
		// A hundred pixels are missing at the left of what it was read on.
		const placeOn = (page: Pick<Content, 'part'>) =>
			textOn(old, page).lines.find(({ text }) => text === 'jag mår väl')?.bbox;
		expect(placeOn({})).toMatchObject({ x: 1300, y: 100 });
		expect(placeOn({ part: right })).toMatchObject({ x: 300, y: 100 });
	});
});

describe('the same again', () => {
	it('is what the same models say in the same order, wherever they saw it', () => {
		const again = text({ lines: text().lines.map((line) => ({ ...line, confidence: 0.1 })) });
		expect(isSameAgain(text(), again)).toBe(true);
	});

	it('is no other text, nor the same one by another model', () => {
		expect(isSameAgain(text(), text({ lines: text().lines.with(0, line(0, 'Kära mor')) }))).toBe(
			false,
		);
		const groups = text().groups.map((group) => ({ ...group, model: 'Nemotron' }));
		expect(isSameAgain(text(), text({ groups }))).toBe(false);
		expect(isSameAgain(text(), text({ groups: text().groups.toReversed() }))).toBe(false);
	});
});
