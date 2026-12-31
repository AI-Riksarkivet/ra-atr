import { describe, expect, it } from 'vitest';
import {
	type Block,
	type ReaderWord,
	type Standing,
	splitBlocks as writtenIn,
} from '@ra-atr/reading';
import {
	applyBlocks,
	applyWords,
	beginRead,
	clearFailedReads,
	finishRead,
	firstOf,
	isSameRect,
	leaveOut,
	lettersIn,
	OPEN_BLOCK_NAME,
	removeGroups,
	rereadPlan,
} from './reader-document';
import type { ImageDocument, PageRead } from './types';

const doc = (): ImageDocument => ({
	id: 'doc-1',
	volumeId: 'files-1',
	pageNumber: 1,
	name: 'page.jpg',
	imageUrl: '',
	lines: [],
	groups: [],
	lineCounter: 0,
	groupCounter: 0,
});

const WHOLE = { x: 0, y: 0, w: 1000, h: 2000 };

const block = (x1: number, y1: number, text: string, x2: number, y2: number, cls: string) =>
	`<x_${x1}><y_${y1}>${text}<x_${x2}><y_${y2}><class_${cls}>`;

describe('applyBlocks', () => {
	it('makes one group a block and one line a line of its text, with the block rectangle', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const raw = block(0.1, 0.2, 'Kära Syster\noch Svåger', 0.6, 0.3, 'Text');
		applyBlocks(d, read.id, writtenIn(raw));

		expect(d.groups).toHaveLength(1);
		const [group] = d.groups;
		expect(group).toMatchObject({
			reader: true,
			readId: read.id,
			blockClass: 'Text',
			name: 'Text 1',
			rect: { x: 100, y: 400, w: 500, h: 200 },
		});
		expect(d.lines.map((l) => l.text)).toEqual(['Kära Syster', 'och Svåger']);
		expect(d.lines.every((l) => l.complete)).toBe(true);
		expect(d.lines[0].bbox).toMatchObject({ x: 100, y: 400, w: 500, h: 200 });
		expect(group.lineIds).toEqual(d.lines.map((l) => l.id));
	});

	it('keeps line ids while a block streams, and names it only once it has closed', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn('<x_0.1><y_0.2>Kära'));
		expect(d.groups[0].name).toBe(OPEN_BLOCK_NAME);
		expect(d.groups[0].rect).toBeUndefined();
		expect(d.lines).toHaveLength(1);
		expect(d.lines[0].complete).toBe(false);
		const firstId = d.lines[0].id;

		applyBlocks(d, read.id, writtenIn('<x_0.1><y_0.2>Kära Syster\noch'));
		expect(d.lines.map((l) => l.text)).toEqual(['Kära Syster', 'och']);
		expect(d.lines[0].id).toBe(firstId);

		const closed = block(0.1, 0.2, 'Kära Syster\noch Svåger', 0.6, 0.3, 'Title');
		applyBlocks(d, read.id, writtenIn(closed));
		expect(d.groups).toHaveLength(1);
		expect(d.groups[0].name).toBe('Title 1');
		expect(d.lines[0].id).toBe(firstId);
		expect(d.lines.every((l) => l.complete)).toBe(true);
	});

	it('does not write a closed block again, so an edit made while a later block streams is kept', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const first = block(0.1, 0.1, 'forsta', 0.5, 0.2, 'Text');
		applyBlocks(d, read.id, writtenIn(first));
		d.lines[0].text = 'första';
		applyBlocks(d, read.id, writtenIn(`${first}<x_0.1><y_0.5>andra`));
		expect(d.lines.map((l) => l.text)).toEqual(['första', 'andra']);
		expect(d.groups).toHaveLength(2);
	});

	it('has what the model has said of an open block already: its box, and what it is', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const open: Block = { cls: 'Title', box: [0.1, 0.2, 0.6, 0.3], isOpen: true, lines: ['Kära'] };
		applyBlocks(d, read.id, [open]);
		const rect = { x: 100, y: 400, w: 500, h: 200 };
		expect(d.groups).toMatchObject([{ name: 'Title 1', blockClass: 'Title', rect }]);
		expect(d.lines).toMatchObject([{ text: 'Kära', complete: false, bbox: rect }]);
		const before = d.groups[0].rect;
		d.groups[0].name = 'Adress';
		applyBlocks(d, read.id, [{ ...open, lines: ['Kära Syster', 'och'] }]);
		expect(d.lines.map(({ text }) => text)).toEqual(['Kära Syster', 'och']);
		expect(d.groups[0].rect).toBe(before);
		// The name that a person gives it meanwhile stays.
		applyBlocks(d, read.id, [{ ...open, isOpen: false, lines: ['Kära Syster', 'och'] }]);
		expect(d.groups[0].name).toBe('Adress');
		expect(d.lines.every(({ complete }) => complete)).toBe(true);
	});

	it('writes the blocks of a model that never says where they are, and closes them alike', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn('# Protokoll\n\nNärvar'));
		expect(d.groups).toMatchObject([
			{ name: 'Title 1', blockClass: 'Title' },
			{ name: 'Text 2', blockClass: 'Text' },
		]);
		expect(d.lines.map(({ complete }) => complete)).toEqual([true, false]);
		d.lines[0].text = 'Protocoll';
		const all = writtenIn('# Protokoll\n\nNärvarande', { finish: 'stop' });
		applyBlocks(d, read.id, all);
		finishRead(d, read.id, { status: 'done' });
		expect(d.lines).toMatchObject([
			{ text: 'Protocoll', complete: true },
			{ text: 'Närvarande', complete: true, bbox: { x: 0, y: 0, w: 0, h: 0 } },
		]);
		expect(d.groups.some(({ rect }) => rect)).toBe(false);
		expect(d.reads).toMatchObject([{ status: 'done' }]);
	});

	it('calls a block what it turns out to be', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn('1. Ett'));
		expect(d.groups).toMatchObject([{ name: 'Text 1', blockClass: 'Text' }]);
		applyBlocks(d, read.id, writtenIn('1. Ett\n2. Två'));
		expect(d.groups).toMatchObject([{ name: 'List-item 1', blockClass: 'List-item' }]);
	});

	it('places the blocks of a region read inside the region', () => {
		const d = doc();
		const read = beginRead(d, { x: 200, y: 1000, w: 400, h: 600 }, false);
		const raw = block(0.25, 0.5, 'rad', 0.75, 1, 'Text');
		applyBlocks(d, read.id, writtenIn(raw));
		expect(d.groups[0].rect).toEqual({ x: 300, y: 1300, w: 200, h: 300 });
	});

	it('puts them on the page where that has room for them, and else at its end', () => {
		const d = doc();
		const group = { name: '', lineIds: [], collapsed: false };
		d.groups = [
			{ ...group, id: 'above' },
			{ ...group, id: 'below' },
		];
		const two = [0.1, 0.5].map((y) => block(0.1, y, 'rad', 0.5, y + 0.1, 'Text')).join('');
		for (const gap of ['above', 'below', undefined, 'gone']) {
			Object.assign(d, { gap });
			applyBlocks(d, beginRead(d, WHOLE, false).id, writtenIn(two));
		}
		const [first, second, third, fourth] = [1, 3, 5, 7].map((n) =>
			[n, n + 1].map((n) => `group-${n}`),
		);
		const names = [...first, 'above', ...second, 'below', ...third, ...fourth];
		expect(d.groups.map(({ id }) => id)).toEqual(names);
	});

	it('writes the block that comes where the answer has taken one away again', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const first = block(0.1, 0.1, 'ett', 0.5, 0.2, 'Text');
		applyBlocks(d, read.id, writtenIn(`${first}<x_0.1><y_0.1>ett`));
		expect(d.groups).toHaveLength(2);
		// It was the same block once more.
		applyBlocks(d, read.id, writtenIn(first));
		expect(d.groups).toHaveLength(1);
		applyBlocks(d, read.id, writtenIn(`${first}<x_0.1><y_0.5>två`));
		expect(d.lines.map(({ text }) => text)).toEqual(['ett', 'två']);
	});

	it('leaves a block the user deleted deleted', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const first = block(0.1, 0.1, 'ett', 0.5, 0.2, 'Text');
		applyBlocks(d, read.id, writtenIn(first));
		removeGroups(d, [d.groups[0].id]);
		applyBlocks(d, read.id, writtenIn(`${first}<x_0.1><y_0.5>två`));
		expect(d.lines.map((l) => l.text)).toEqual(['två']);
		// Also one that is still being written.
		removeGroups(d, [d.groups[0].id]);
		applyBlocks(d, read.id, writtenIn(`${first}<x_0.1><y_0.5>två tre`));
		expect(d.lines).toEqual([]);
	});

	it('writes only what is new', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn('<x_0.1><y_0.2>ett\ntv'));
		const before = {
			bbox: d.lines[0].bbox,
			lineIds: d.groups[0].lineIds,
			groupIds: d.reads![0].groupIds,
			lines: d.lines,
			groups: d.groups,
		};
		applyBlocks(d, read.id, writtenIn('<x_0.1><y_0.2>ett\ntvå'));
		expect(d.lines[1].text).toBe('två');
		expect(d.lines[0].bbox).toBe(before.bbox);
		expect(d.groups[0].lineIds).toBe(before.lineIds);
		expect(d.reads![0].groupIds).toBe(before.groupIds);
		expect(d.lines).toBe(before.lines);
		expect(d.groups).toBe(before.groups);
	});

	it('removes a line that the text no longer has', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn('<x_0.1><y_0.2>a\nb'));
		applyBlocks(d, read.id, writtenIn('<x_0.1><y_0.2>a'));
		expect(d.lines.map((l) => l.text)).toEqual(['a']);
		expect(d.groups[0].lineIds).toEqual([d.lines[0].id]);
	});
});

describe('the first letters of an answer', () => {
	const table = '\\begin{tabular}{cc}\nett & två \\\\\ntre & fyra \\\\\n\\end{tabular}';
	const raw = [
		block(0.1, 0.1, 'Kära Syster\noch Svåger', 0.5, 0.2, 'Text'),
		block(0.1, 0.3, table, 0.5, 0.4, 'Table'),
		'<x_0.1><y_0.5>Er tro',
	].join('');
	const written = writtenIn(raw);

	it('are counted without the marks of the model', () => {
		expect(written.map(({ lines }) => lines)).toEqual([
			['Kära Syster', 'och Svåger'],
			['ett\ttvå', 'tre\tfyra'],
			['Er tro'],
		]);
		expect(lettersIn(written)).toBe(11 + 10 + 7 + 8 + 6);
	});

	it('grow one by one to all of it', () => {
		const textAt = (letters: number) =>
			firstOf(written, letters)
				.flatMap(({ lines }) => lines)
				.join('');
		const all = textAt(lettersIn(written));
		expect(all).toHaveLength(lettersIn(written));
		for (let n = 0; n <= all.length; n++) expect(textAt(n)).toBe(all.slice(0, n));
		expect(firstOf(written, all.length)).toEqual(written);
		expect(firstOf(written, all.length + 5)).toEqual(written);
	});

	it('leave the block that they end in open', () => {
		const [first, second, third] = written;
		expect(firstOf(written, 14)).toEqual([
			{ ...first, isOpen: true, lines: ['Kära Syster', 'och'] },
		]);
		expect(firstOf(written, 21)).toEqual([first]);
		// As far as the end of its first line, which has eleven letters.
		expect(firstOf(written, 11)).toEqual([{ ...first, isOpen: true, lines: ['Kära Syster'] }]);
		expect(firstOf(written, 41)).toEqual([first, second, { ...third, lines: ['Er tr'] }]);
	});

	it('have a block that has no text as soon as those before it are whole', () => {
		const picture = writtenIn(
			block(0, 0, 'ett', 1, 0.1, 'Text') + block(0, 0.1, '', 1, 1, 'Picture'),
		);
		expect(firstOf(picture, 2)).toHaveLength(1);
		expect(firstOf(picture, 3)).toEqual(picture);
	});

	it('bring a page together as the whole answer does', () => {
		const [slowly, atOnce] = [doc(), doc()];
		for (const [d, step] of [
			[slowly, 1],
			[atOnce, 100],
		] as const) {
			const read = beginRead(d, WHOLE, true);
			for (let n = step; n < lettersIn(written) + step; n += step)
				applyBlocks(d, read.id, firstOf(written, n));
		}
		expect(slowly).toEqual(atOnce);
	});
});

describe('a part of a page that the model was shown on a larger sheet', () => {
	const part = { x: 200, y: 1000, w: 400, h: 100 };
	/** It lies 50 pixels from the sheet's left edge and 200 from its upper one. */
	const sheet = { x: 150, y: 800, w: 500, h: 1000 };
	const read = (d: ImageDocument) => beginRead(d, part, false).id;

	it('has its text where that stands on the page', () => {
		const d = doc();
		applyBlocks(d, read(d), writtenIn(block(0.2, 0.22, 'Kära', 0.8, 0.28, 'Text')), sheet);
		expect(d.groups[0].rect).toEqual({ x: 250, y: 1020, w: 300, h: 60 });
	});

	it('has nothing of it where the sheet is blank', () => {
		const d = doc();
		const id = read(d);
		const all = block(0, 0, 'Kära', 1, 1, 'Text') + block(0.5, 0.6, 'Syster', 0.9, 0.7, 'Text');
		applyBlocks(d, id, writtenIn(all), sheet);
		// The second is told to stand below the part: all that can be said is that it is no higher than its lower edge.
		expect(d.groups.map(({ rect }) => rect)).toEqual([part, { x: 400, y: 1100, w: 200, h: 1 }]);
		const word = { block: 0, line: 0, certainty: 1 };
		const looked = {
			spot: [64, 16] as [number, number],
			at: Float32Array.of(10, 210, 1, 60, 190, 1, 60, 210, 0.5, 449, 299, 0.25),
		};
		applyWords(d, id, [{ ...word, text: 'Kära', box: [40, 190, 100, 230], looked }], sheet);
		expect(d.lines[0].words).toEqual([
			{
				text: 'Kära',
				bbox: { x: 200, y: 1000, w: 50, h: 30 },
				certainty: 1,
				looked: { spot: [64, 16], at: Float32Array.of(210, 1010, 0.5, 599, 1099, 0.25) },
			},
		]);
	});
});

describe('applyWords', () => {
	const word = (text: string, block: number, line: number, box: ReaderWord['box']): ReaderWord => ({
		text,
		block,
		line,
		box,
		certainty: 0.9,
	});
	it('keeps what else a word may be until a person has written another', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn(block(0.1, 0.1, 'Kära Syster', 0.9, 0.2, 'Text')));
		d.lines[0].text = 'Kjära Syster';
		const unsure = (text: string, others: string[]) => ({ ...word(text, 0, 0, undefined), others });
		applyWords(d, read.id, [unsure('Kära', ['Kjära']), unsure('Syster', ['Systrar'])]);
		expect(d.lines[0].words?.map((w) => w.others)).toEqual([undefined, ['Systrar']]);
	});

	const raw =
		block(0.1, 0.1, 'Titel', 0.9, 0.2, 'Title') +
		block(0.1, 0.3, 'Kära Syster\n\n och Svåger', 0.9, 0.6, 'Text');
	const words = [
		word('Titel', 0, 0, [10.4, 20.6, 60.4, 52.6]),
		word('Kära', 1, 0, [10, 100, 50, 132]),
		word('Syster', 1, 0, [60, 100, 130, 132]),
		word('och', 1, 1, [10, 150, 40, 182]),
		word('Svåger', 1, 1, [50, 150, 120, 182]),
	];

	it('puts the words of a whole page on the lines they are in', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn(raw));
		applyWords(d, read.id, words);
		expect(d.lines.map((l) => l.words?.map((w) => w.text))).toEqual([
			['Titel'],
			['Kära', 'Syster'],
			['och', 'Svåger'],
		]);
		expect(d.lines[0].words).toEqual([
			{ text: 'Titel', bbox: { x: 10, y: 21, w: 50, h: 32 }, certainty: 0.9 },
		]);
		// The line's own box stays the block's: the words are no geometry of it.
		expect(d.lines[1].bbox).toMatchObject(d.groups[1].rect!);
		// Nothing changes them in place: nobody has to watch over each.
		expect(d.lines.every((l) => Object.isFrozen(l.words))).toBe(true);
	});

	it('says how sure the model was of a line and its words, whether or not it says where they are', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn(raw));
		const placeless = words.map((w, i) => ({ ...w, box: undefined, certainty: 1 - i / 10 }));
		applyWords(d, read.id, placeless);
		expect(d.lines[1].words).toEqual([
			{ text: 'Kära', bbox: { x: 0, y: 0, w: 0, h: 0 }, certainty: 0.9 },
			{ text: 'Syster', bbox: { x: 0, y: 0, w: 0, h: 0 }, certainty: 0.8 },
		]);
		expect(d.lines.map((l) => l.confidence)).toEqual([1, 0.85, 0.65].map((v) => expect.closeTo(v)));
	});

	it('moves the words of a region read to where the region lies', () => {
		const d = doc();
		const read = beginRead(d, { x: 200, y: 1000, w: 400, h: 600 }, false);
		applyBlocks(d, read.id, writtenIn(raw));
		applyWords(d, read.id, words);
		expect(d.lines[1].words![1].bbox).toEqual({ x: 260, y: 1100, w: 70, h: 32 });
	});

	it('leaves out the words that were corrected or deleted meanwhile, and touches no other read', () => {
		const d = doc();
		const other = beginRead(d, { x: 0, y: 1500, w: 100, h: 100 }, false);
		applyBlocks(d, other.id, writtenIn(raw));
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn(raw));
		removeGroups(d, [d.groups[2].id]);
		d.lines.find((l) => l.id === d.groups[2].lineIds[0])!.text = 'Käre Broder';
		applyWords(d, read.id, words);
		const [corrected, kept] = d.lines.filter((l) => l.words);
		expect(corrected.words).toMatchObject([
			// Written for "Kära" and "Syster", where those stood.
			{ text: 'Käre', bbox: { x: 10 } },
			{ text: 'Broder', bbox: { x: 60 } },
		]);
		expect(kept.words?.map((w) => w.text)).toEqual(['och', 'Svåger']);
		expect(d.lines.filter((l) => l.words)).toHaveLength(2);
	});
});

describe('leaveOut', () => {
	const whole = (text: string) => ({ text, from: 0, to: text.split(' ').length });
	const HEADING = block(0.1, 0.1, 'Rubrik', 0.9, 0.2, 'Section-header');
	const TEXT = block(0.1, 0.2, 'över\ni går kom\nunder', 0.9, 0.4, 'Text');
	const STANDING: Standing[] = [
		{ isIn: false, lines: [null] },
		{ isIn: true, lines: [null, { text: 'går kom', from: 1, to: 3 }, null] },
	];

	function pageOf(raw: string) {
		const d = doc();
		const { id } = beginRead(d, { x: 0, y: 400, w: 1000, h: 400 }, false);
		const blocks = writtenIn(raw);
		applyBlocks(d, id, blocks, WHOLE);
		return { d, id, blocks };
	}

	it('leaves out the lines, the words and the blocks that stand beside the part', () => {
		const { d, id, blocks } = pageOf(`${HEADING}\n\n${TEXT}`);
		const words = ['i', 'går', 'kom'].map((text, i): ReaderWord => ({
			text,
			block: 1,
			line: 1,
			certainty: i ? 0.9 : 0.1,
			box: [100 * i, 500, 100 * i + 90, 540],
		}));
		applyWords(d, id, words, WHOLE);
		leaveOut(d, id, blocks, STANDING);
		expect(d.groups.map(({ blockClass, lineIds }) => [blockClass, lineIds])).toEqual([
			['Text', [2]],
		]);
		expect(d.lines.map(({ text, words }) => [text, words!.map((word) => word.text)])).toEqual([
			['går kom', ['går', 'kom']],
		]);
		expect(d.lines[0].confidence).toBeGreaterThan(0.8);
	});

	it('does not touch what a person did meanwhile', () => {
		const { d, id, blocks } = pageOf(`${HEADING}\n\n${TEXT}`);
		d.lines[1].checked = true;
		d.lines[2].text = 'i går kom han';
		Object.assign(d.groups[1], { blockClass: 'Marginalia', kindByHand: true, name: 'Min' });
		leaveOut(d, id, blocks, STANDING);
		expect(d.lines.map(({ text }) => text)).toEqual(['över', 'i går kom han']);
		expect(d.groups).toMatchObject([{ blockClass: 'Marginalia', name: 'Min' }]);
	});

	it('leaves a block that never closed its own, though the one before it goes', () => {
		const { d, id, blocks } = pageOf(`${HEADING}\n\n<x_0.1><y_0.3>den rätta`);
		leaveOut(d, id, blocks, [STANDING[0], { isIn: true, lines: [whole('den rätta')] }]);
		finishRead(d, id, { status: 'incomplete' });
		expect(d.groups).toMatchObject([{ blockClass: 'Text', lineIds: [1] }]);
		expect(d.reads).toMatchObject([{ status: 'incomplete' }]);
	});
});

describe('finishRead', () => {
	it('keeps the text of a block that never closed, as finished lines', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn('<x_0.1><y_0.2>halv'));
		finishRead(d, read.id, { status: 'stopped' });
		expect(d.reads?.[0].status).toBe('stopped');
		expect(d.lines[0]).toMatchObject({ text: 'halv', complete: true });
		expect(d.groups[0]).toMatchObject({ name: 'Text 1', blockClass: 'Text' });
		expect(d.groups[0].rect).toBeUndefined();
	});

	it('calls what has cells a table, from the first ones on', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const table = '<x_0.1><y_0.1>\\begin{tabular}{cc}\nett & två';
		applyBlocks(d, read.id, writtenIn('<x_0.1><y_0.1>\\begin{tabular}'));
		expect(d.groups[0].blockClass).toBeUndefined();
		applyBlocks(d, read.id, writtenIn(table));
		expect(d.groups[0].blockClass).toBe('Table');
		const closed = doc();
		applyBlocks(d, read.id, writtenIn(`${table}<x_0.5><y_0.5><class_Table>`));
		expect(d.groups[0]).toMatchObject({ name: 'Table 1', blockClass: 'Table' });
		const other = beginRead(closed, WHOLE, true);
		applyBlocks(closed, other.id, writtenIn(table));
		finishRead(closed, other.id, { status: 'incomplete' });
		expect(closed.groups[0]).toMatchObject({ name: 'Table 1', blockClass: 'Table' });
	});

	it('calls a table that was asked for a table, though it never closed', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, false, [], { asTable: true });
		const table = '<x_0.1><y_0.1>\\begin{tabular}{cc}\nett & två\\\\\ntre & fyra';
		applyBlocks(d, read.id, writtenIn(table));
		finishRead(d, read.id, { status: 'incomplete' });
		expect(d.groups[0]).toMatchObject({ name: 'Table 1', blockClass: 'Table' });
		expect(d.lines.map(({ text }) => text)).toEqual(['ett\ttvå', 'tre\tfyra']);
		// Its first cell alone does not look like one.
		const begun = doc();
		const first = beginRead(begun, WHOLE, false, [], { asTable: true });
		applyBlocks(begun, first.id, writtenIn('<x_0.1><y_0.1>\\begin{tabular}{cc}\nett'));
		finishRead(begun, first.id, { status: 'incomplete' });
		expect(begun.groups[0]).toMatchObject({ name: 'Table 1', blockClass: 'Table' });
		// What comes after it may be anything.
		const other = doc();
		const more = beginRead(other, WHOLE, false, [], { asTable: true });
		const below = `${block(0, 0, 'ett', 1, 0.5, 'Table')}<x_0.1><y_0.6>Summa`;
		applyBlocks(other, more.id, writtenIn(below));
		finishRead(other, more.id, { status: 'incomplete' });
		expect(other.groups.map(({ blockClass }) => blockClass)).toEqual(['Table', 'Text']);
	});

	it('calls an answer that the model ended in the middle of a block incomplete', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const raw = `${block(0.1, 0.1, 'hel', 0.5, 0.2, 'Title')}<x_0.1><y_0.2>halv`;
		applyBlocks(d, read.id, writtenIn(raw));
		finishRead(d, read.id, { status: 'done' });
		expect(d.reads?.[0].status).toBe('incomplete');
		expect(d.groups.map(({ name }) => name)).toEqual(['Title 1', 'Text 2']);
	});

	it('keeps the place and the kind of a block that broke off, where the model had said them', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const box: Block['box'] = [0.1, 0.2, 0.6, 0.3];
		const open: Block = { cls: 'Footnote', box, isOpen: true, lines: ['halv'] };
		applyBlocks(d, read.id, [open]);
		finishRead(d, read.id, { status: 'stopped' });
		expect(d.groups).toMatchObject([{ name: 'Footnote 1', rect: { x: 100, w: 500 } }]);
		expect(d.lines).toMatchObject([{ text: 'halv', complete: true }]);
		// It is written no more, whatever comes late.
		applyBlocks(d, read.id, [{ ...open, lines: ['halva'] }]);
		expect(d.lines[0].text).toBe('halv');
		expect(d.reads![0]).not.toHaveProperty('open');
	});

	it('leaves out a block that had only just begun', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const raw = `${block(0.1, 0.1, 'hel', 0.5, 0.2, 'Title')}<x_0.1><y_0.2>`;
		applyBlocks(d, read.id, writtenIn(raw));
		expect(d.groups).toHaveLength(2);
		finishRead(d, read.id, { status: 'done' });
		expect(d.reads?.[0].status).toBe('incomplete');
		expect(d.groups.map(({ name }) => name)).toEqual(['Title 1']);
	});
});

describe('removeGroups', () => {
	it('forgets a read whose last group is removed', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn(block(0, 0, 'x', 1, 1, 'Text')));
		finishRead(d, read.id, { status: 'done' });
		removeGroups(d, [d.groups[0].id]);
		expect(d.reads).toEqual([]);
		expect(d.lines).toEqual([]);
	});
});

describe('a read that failed', () => {
	it('stays when another block is deleted, and goes when the user starts something new', () => {
		const d = doc();
		const ok = beginRead(d, WHOLE, true);
		applyBlocks(d, ok.id, writtenIn(block(0, 0, 'x', 1, 1, 'Text')));
		finishRead(d, ok.id, { status: 'done' });
		const rect = { x: 0, y: 0, w: 10, h: 10 };
		const failed = beginRead(d, rect, false);
		finishRead(d, failed.id, { status: 'error', failure: { detail: 'too large' }, fitSide: 1280 });

		removeGroups(d, [d.groups[0].id]);
		expect(d.reads?.map((r) => r.id)).toEqual([failed.id]);

		clearFailedReads(d);
		expect(d.reads).toEqual([]);
	});

	it('is repeated at the size the user asked for', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true, [], { requestedSide: 1280 });
		applyBlocks(d, read.id, writtenIn(block(0, 0, 'x', 1, 1, 'Text')));
		finishRead(d, read.id, { status: 'done', scaledTo: 1280 });
		expect(rereadPlan(d, { width: 1000, height: 2000 })[0].maxSide).toBe(1280);
	});
});

describe('rereadPlan', () => {
	const image = { width: 1000, height: 2000 };

	it('reads the whole page again when the page has no region reads', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		applyBlocks(d, read.id, writtenIn(block(0, 0, 'x', 1, 1, 'Text')));
		finishRead(d, read.id, { status: 'done' });
		expect(rereadPlan(d, image)).toEqual([
			{ rect: WHOLE, whole: true, replaces: [d.groups[0].id], maxSide: undefined },
		]);
	});

	/** A page with regions that were read one by one, `at` the given heights. */
	function drawn(d: ImageDocument, at: number[]): PageRead[] {
		return at.map((y) => {
			const read = beginRead(d, { x: 0, y, w: 500, h: 500 }, false, [], { requestedSide: 400 + y });
			applyBlocks(d, read.id, writtenIn(block(0, 0, 'y', 1, 1, 'Text')));
			finishRead(d, read.id, { status: 'done' });
			return read;
		});
	}

	it('repeats each region where all of the page came of such, in the order they have on it', () => {
		const d = doc();
		const [low, high] = drawn(d, [1000, 0]);
		d.groups.reverse();
		expect(rereadPlan(d, image)).toEqual([
			{ rect: high.rect, whole: false, replaces: [d.groups[0].id], maxSide: 400 },
			{ rect: low.rect, whole: false, replaces: [d.groups[1].id], maxSide: 1400 },
		]);
	});

	it('repeats a region as a table where it is one, or was to be one', () => {
		const d = doc();
		/** Read a region that comes to blocks of these classes. */
		const readAs = (y: number, classes: string[], asTable?: boolean) => {
			const read = beginRead(d, { x: 0, y, w: 500, h: 500 }, false, [], { asTable });
			const raw = classes
				.map((cls, i) => block(0, i / 2, `${y} ${i}`, 1, (i + 1) / 2, cls))
				.join('');
			applyBlocks(d, read.id, writtenIn(raw));
			finishRead(d, read.id, { status: 'done' });
		};
		readAs(0, ['Text']);
		readAs(500, ['Table']);
		readAs(1000, ['Text'], true);
		readAs(1500, ['Title', 'Table']);
		readAs(2000, ['Table', 'Caption']);
		const plan = rereadPlan(d, image).map(({ asTable = false }) => asTable);
		expect(plan).toEqual([false, true, true, false, false]);
	});

	it('reads the whole page again where a region was read in one that was read so', () => {
		const d = doc();
		const whole = beginRead(d, WHOLE, true);
		applyBlocks(d, whole.id, writtenIn(block(0, 0, 'x', 1, 0.1, 'Text')));
		finishRead(d, whole.id, { status: 'done' });
		drawn(d, [1000]);
		const replaces = d.groups.map(({ id }) => id);
		expect(rereadPlan(d, image)).toEqual([
			{ rect: WHOLE, whole: true, replaces, maxSide: undefined },
		]);
	});

	it('repeats a region in the box that a person gave it since, and those read with it one by one', () => {
		const d = doc();
		const read = beginRead(d, { x: 0, y: 0, w: 500, h: 1000 }, false);
		const raw = block(0, 0, 'x', 1, 0.1, 'Text') + block(0, 0.5, 'y', 1, 1, 'Text');
		applyBlocks(d, read.id, writtenIn(raw));
		finishRead(d, read.id, { status: 'done' });
		expect(rereadPlan(d, image)).toMatchObject([{ rect: read.rect }]);
		const [first, second] = d.groups;
		Object.assign(first, { rect: { x: 0, y: 0, w: 600, h: 200 }, reshaped: true });
		expect(rereadPlan(d, image)).toEqual([
			{ rect: first.rect, whole: false, replaces: [first.id] },
			{ rect: second.rect, whole: false, replaces: [second.id] },
		]);
	});

	it('reads the whole page again unless every box on it is a person’s', () => {
		const d = doc();
		const read = beginRead(d, WHOLE, true);
		const raw = block(0, 0, 'x', 1, 0.1, 'Text') + block(0, 0.5, 'y', 1, 1, 'Text');
		applyBlocks(d, read.id, writtenIn(raw));
		finishRead(d, read.id, { status: 'done' });
		d.groups[0].reshaped = true;
		expect(rereadPlan(d, image)).toMatchObject([{ whole: true }]);
		d.groups[1].reshaped = true;
		expect(rereadPlan(d, image)).toMatchObject([{ whole: false }, { whole: false }]);
	});

	it('reads a region of lines again that a person drew, and the whole page for those that were found', () => {
		const d = doc();
		const rect = { x: 10, y: 20, w: 300, h: 400 };
		const group = { id: 'group-7', name: 'Group 7', lineIds: [], collapsed: false, rect };
		d.groups = [{ ...group, drawn: true }];
		expect(rereadPlan(d, image)).toEqual([{ rect, whole: false, replaces: ['group-7'] }]);
		d.groups = [group];
		expect(rereadPlan(d, image)).toMatchObject([{ whole: true, replaces: ['group-7'] }]);
	});
});

it('two rectangles are the same only where nothing of them differs', () => {
	const one = { x: 1, y: 2, w: 3, h: 4 };
	expect(isSameRect(one, { ...one })).toBe(true);
	for (const side of ['x', 'y', 'w', 'h'])
		expect(isSameRect(one, { ...one, [side]: 9 })).toBe(false);
});
