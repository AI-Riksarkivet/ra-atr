import { describe, expect, it } from 'vitest';
import { marginNotes, withNotesInPlace } from './margin.ts';
import type { LineGroup, Page, Size } from './page.ts';
import { partSize, type Part } from './part.ts';

type Box = [x: number, y: number, w: number, h: number];
interface Region extends Partial<LineGroup> {
	at?: Box;
	text?: string;
}

const NOTE = 'Olof Peter An¬\ndersson';
const page = (regions: Record<string, Region>, about: Partial<Page> = {}): Page => {
	const made: Page = {
		name: 'page',
		groups: [],
		lines: [],
		imageSize: { width: 1000, height: 1600 },
		...about,
	};
	for (const [id, { at, text = 'some words of the text', ...group }] of Object.entries(regions)) {
		const [x, y, w, h] = at ?? [0, 0, 0, 0];
		const from = made.lines.length;
		const lines = text.split('\n').map((text, i) => ({
			id: from + i,
			bbox: { x, y, w, h, confidence: 0 },
			text,
			confidence: 0,
			complete: true,
		}));
		made.lines.push(...lines);
		made.groups.push({
			id,
			name: id,
			lineIds: lines.map(({ id }) => id),
			collapsed: false,
			blockClass: 'Text',
			...(at && { rect: { x, y, w, h } }),
			...group,
		});
	}
	return made;
};
const notesOn = (...args: Parameters<typeof page>): string[] =>
	marginNotes(page(...args)).map(({ id }) => id);

/** The text of a page with a margin to its right, and one to its left. */
const LEFT: Region = { at: [80, 100, 680, 1300] };
const RIGHT: Region = { at: [260, 100, 680, 1300] };
const note = (at: Box, more: Region = {}): Region => ({ at, text: NOTE, ...more });

describe('a note in the margin', () => {
	it('stands to the right of the text, or to its left', () => {
		expect(notesOn({ text: LEFT, note: note([780, 600, 190, 150]) })).toEqual(['note']);
		expect(notesOn({ note: note([30, 600, 210, 150]), text: RIGHT })).toEqual(['note']);
	});

	it('may reach into the text a little, and stand beside two paragraphs', () => {
		const regions = {
			first: { at: [80, 100, 700, 600] },
			note: note([760, 620, 210, 190]),
			second: { at: [85, 695, 700, 800] },
		} satisfies Record<string, Region>;
		expect(notesOn(regions)).toEqual(['note']);
		// Over a quarter of its breadth, as where a long word of the note runs into the text.
		expect(notesOn({ ...regions, note: note([730, 620, 210, 190]) })).toEqual(['note']);
		expect(notesOn({ ...regions, note: note([700, 620, 210, 190]) })).toEqual([]);
	});

	it.each(['Uprop:', 'Copia'])('may be a single word: %j', (text) => {
		expect(notesOn({ text: LEFT, note: note([780, 600, 190, 150], { text }) })).toEqual(['note']);
	});

	it('is found wherever there is more than one, on both sides', () => {
		const regions = {
			a: note([20, 200, 170, 90]),
			b: note([20, 900, 170, 90]),
			text: { at: [200, 100, 600, 1300] },
			c: note([815, 500, 170, 90]),
		} satisfies Record<string, Region>;
		expect(notesOn(regions)).toEqual(['a', 'b', 'c']);
	});

	it('is found among the regions of a layout model, which says nothing of their kind', () => {
		const regions = {
			text: { ...LEFT, blockClass: undefined },
			note: note([780, 600, 190, 150], { blockClass: undefined }),
		};
		expect(notesOn(regions)).toEqual(['note']);
	});
});

describe('what is no note, or not surely', () => {
	const at: Box = [780, 600, 190, 150];

	it('is what a person has said of what kind it is', () => {
		expect(notesOn({ text: LEFT, note: note(at, { kindByHand: true }) })).toEqual([]);
	});

	it.each(['Title', 'Section-header', 'Table', 'Page-number', 'Picture', 'Caption', 'Marginalia'])(
		'is what the model calls %s',
		(blockClass) => {
			expect(notesOn({ text: LEFT, note: note(at, { blockClass }) })).toEqual([]);
		},
	);

	it.each(['12', 'fol. 12', '', 'Summa kronor\n1 200:50\n300:-\n17 450:25', 'Anders Olsson\t12'])(
		'is a number, or a row of a table: %j',
		(text) => {
			expect(notesOn({ text: LEFT, note: note(at, { text }) })).toEqual([]);
		},
	);

	it('is a column of a page with two, though its last paragraph is short and narrow', () => {
		const regions = {
			left: { at: [60, 100, 430, 1400] },
			right: { at: [510, 100, 430, 700] },
			last: note([510, 820, 150, 60]),
		} satisfies Record<string, Region>;
		expect(notesOn(regions)).toEqual([]);
	});

	it('is a narrow piece of the second of two columns', () => {
		const regions = {
			left: { at: [60, 100, 430, 1400] },
			names: note([510, 100, 150, 200]),
		} satisfies Record<string, Region>;
		expect(notesOn(regions)).toEqual([]);
	});

	it('is one of three columns, though two of them were read as one', () => {
		expect(
			notesOn({ two: { at: [40, 100, 610, 1400] }, third: note([670, 100, 290, 1400]) }),
		).toEqual([]);
	});

	it('is broad beside the text', () => {
		const text: Region = { at: [40, 100, 580, 1300] };
		expect(notesOn({ text, other: note([640, 300, 330, 200]) })).toEqual([]);
	});

	it('is a column that runs down the page, in one piece or in many', () => {
		expect(notesOn({ text: LEFT, column: note([780, 100, 190, 1200]) })).toEqual([]);
		const pieces = Array.from({ length: 10 }, (_, i): [string, Region] => [
			`piece ${i}`,
			note([780, 100 + i * 130, 190, 110]),
		]);
		expect(notesOn({ text: LEFT, ...Object.fromEntries(pieces) })).toEqual([]);
	});

	it('is a column between the text and another one', () => {
		const regions = {
			text: { at: [40, 100, 600, 1300] },
			middle: note([655, 300, 140, 100]),
			outer: note([815, 300, 140, 100], { blockClass: 'Table' }),
		} satisfies Record<string, Region>;
		expect(notesOn(regions)).toEqual([]);
	});

	it('is what stands beside a table', () => {
		expect(notesOn({ table: { ...LEFT, blockClass: 'Table' }, note: note(at) })).toEqual([]);
	});

	it('is a heading above the text, or a name below it', () => {
		const text: Region = { at: [80, 300, 680, 900] };
		expect(notesOn({ heading: note([780, 120, 190, 150]), text })).toEqual([]);
		expect(notesOn({ text, name: note([780, 1220, 190, 100]) })).toEqual([]);
		// Neither is what stands within the breadth of the text.
		expect(notesOn({ text, name: note([500, 1100, 190, 80]) })).toEqual([]);
	});

	it('is what stands where the text runs over the whole page elsewhere', () => {
		const regions = {
			top: { at: [80, 100, 680, 900] },
			note: note(at),
			bottom: { at: [80, 1050, 890, 400] },
		} satisfies Record<string, Region>;
		expect(notesOn(regions)).toEqual([]);
	});

	it('is anything on a page with only a few lines', () => {
		expect(notesOn({ line: { at: [80, 600, 680, 200] }, note: note([780, 620, 190, 80]) })).toEqual(
			[],
		);
		expect(notesOn({ note: note(at) })).toEqual([]);
		expect(notesOn({})).toEqual([]);
	});

	it('is what has no place, or stands on a page whose size is not known', () => {
		expect(notesOn({ text: LEFT, note: { text: NOTE } })).toEqual([]);
		expect(notesOn({ text: LEFT, note: note(at) }, { imageSize: undefined as never })).toEqual([]);
	});
});

describe('the size of the page', () => {
	const scan: Size = { width: 2000, height: 1600 };
	const regions = { text: LEFT, note: note([780, 600, 190, 150]) };

	it('is that of the page, and not that of the scan that it is cut from', () => {
		const part: Part = { rect: { x: 1000, y: 0, w: 1000, h: 1600 }, turn: 0, scan, side: 'right' };
		expect(notesOn(regions, { part, imageSize: partSize(part) })).toEqual(['note']);
	});

	it('is that of the page as it stands upright', () => {
		const part: Part = { rect: { x: 0, y: 0, w: 1600, h: 1000 }, turn: 90, scan };
		expect(notesOn(regions, { part, imageSize: partSize(part) })).toEqual(['note']);
	});

	it('leaves out a scan that is wider than high: it may be an opening that nobody has cut', () => {
		const wide = {
			text: { at: [80, 100, 1300, 1300] },
			list: note([1500, 300, 300, 200]),
		} as const;
		expect(notesOn(wide as never, { imageSize: scan })).toEqual([]);
		// Half of an opening is one page, however wide.
		const part: Part = { rect: { x: 0, y: 0, w: 2000, h: 1600 }, turn: 0, scan, side: 'left' };
		expect(notesOn(wide as never, { part, imageSize: scan })).toEqual(['list']);
	});
});

describe('the order in which notes are read', () => {
	const inOrder = (regions: Record<string, Region>): string[] => {
		const on = page(regions);
		return withNotesInPlace(on.groups, marginNotes(on)).map(({ id }) => id);
	};
	const first: Region = { at: [200, 100, 700, 400] };
	const second: Region = { at: [200, 520, 700, 400] };
	const third: Region = { at: [200, 940, 700, 400] };

	it('has each before the paragraph that it stands beside', () => {
		const a = note([10, 530, 170, 60]);
		const b = note([10, 700, 170, 60]);
		const c = note([10, 960, 170, 60]);
		expect(inOrder({ a, b, c, first, second, third })).toEqual([
			'first',
			'a',
			'b',
			'second',
			'c',
			'third',
		]);
		expect(inOrder({ first, second, third, a })).toEqual(['first', 'a', 'second', 'third']);
	});

	it('goes by the paragraph that it stands beside for the most part', () => {
		expect(inOrder({ first, second, third, a: note([10, 440, 170, 200]) })).toEqual([
			'first',
			'a',
			'second',
			'third',
		]);
	});

	it('is as it was where there is no note', () => {
		expect(inOrder({ second, first })).toEqual(['second', 'first']);
	});
});
