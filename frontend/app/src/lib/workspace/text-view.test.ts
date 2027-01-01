// @vitest-environment node
import { boundsOf } from '@ra-atr/document';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageFocus } from '@ra-atr/page-viewer';
import { contentOf, type Content } from '#lib/library/content.ts';
import { edits } from '#lib/library/edits.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument, Line, LineGroup, TextVersion } from '#lib/types.ts';
import { comparing } from './comparing.svelte.ts';
import { largeTable } from './large-table.svelte.ts';
import { look } from './look.svelte.ts';
import { ALL_TEXT, type TextFilter } from './text-filter.ts';
import { suggestions } from '#lib/tagger/suggestions.svelte.ts';
import { TextView } from './text-view.svelte.ts';

const { state } = vi.hoisted(() => ({
	state: { result: 'read' as string | null, pages: [] as unknown[] },
}));
const { found } = vi.hoisted(() => ({ found: { names: [] as unknown[] | string } }));
vi.mock('#lib/tagger/tagger.ts', () => ({ tagger: { find: async () => found.names } }));
vi.mock('#lib/engine/reading.svelte.ts', () => ({
	reading: {
		resultOf: () => state.result,
		get pages() {
			return state.pages;
		},
	},
}));

/** A line whose words stand side by side. The place of a word with a `?` before it is not known. */
function line(id: number, text: string, certainty = 0.95): Line {
	const y = 100 * id;
	const words = text.split(' ').map((word, i) => ({
		text: word.replace('?', ''),
		bbox: { x: 100 * i, y, w: word.startsWith('?') ? 0 : 90, h: 40 },
		certainty,
	}));
	return {
		id,
		text: text.replaceAll('?', ''),
		bbox: { x: 0, y, w: 1000, h: 40, confidence: 1 },
		confidence: certainty,
		complete: true,
		words,
		placed: true,
	};
}
/** Have the model be so sure of a line's words, or of the one that is named. */
const sureOf = (line: Line, certainty: number, only?: number): void => {
	line.words = line.words!.map((word, i) => (i === (only ?? i) ? { ...word, certainty } : word));
};
const block = (id: string, blockClass: string, lineIds: number[]): LineGroup => ({
	id,
	name: id,
	blockClass,
	lineIds,
	collapsed: false,
	reader: true,
});

let page: ImageDocument;
let focus: PageFocus;
let view: TextView;

const asked = (only: Partial<TextFilter>) => (look.only = { ...ALL_TEXT, ...only });
/** What is shown: each block by its number, with its lines. */
const shown = () => view.blocks.map(({ number, lines }) => [number, lines.map(({ id }) => id)]);

beforeEach(() => {
	library.remove('R1');
	const size = { width: 1000, height: 1000 };
	[page] = library.addArchive({ id: 'R1', title: 'Volume', pages: [{ number: 1, size }] }).pages;
	page.lines = [
		line(1, 'Protokoll'),
		line(2, 'Anno 1750 den ?14 Januarii'),
		line(3, 'den hustru som den', 0.5),
		line(4, 'sid 14'),
	];
	page.groups = [
		block('title', 'Title', [1]),
		block('text', 'Text', [2, 3]),
		block('foot', 'Page-footer', [4]),
	];
	Object.assign(state, { result: 'read', pages: [] });
	look.only = ALL_TEXT;
	comparing.end();
	comparing.isWhole = false;
	focus = new PageFocus();
	view = new TextView(page, focus);
});

it('counts the lines over the whole page, whatever is shown of them', () => {
	page.groups = [page.groups[1], page.groups[0], page.groups[2]];
	view.query = 'Protokoll';
	expect(shown()).toEqual([[2, [1]]]);
	expect([...view.places]).toEqual([
		[2, 1],
		[3, 2],
		[1, 3],
		[4, 4],
	]);
});

describe('how sure the model was of a block', () => {
	const sure = () => view.blocks.map(({ certainty }) => certainty && Math.round(certainty));

	it('goes by the words in all its lines, whichever are shown', () => {
		// Five words at 95 % and four at 50 %.
		expect(sure()).toEqual([95, 75, 95]);
		asked({ certainty: { from: null, to: 80 } });
		expect(shown()).toEqual([[2, [3]]]);
		expect(sure()).toEqual([75]);
	});

	it('is that of the lines which a person has not seen to, while there are any', () => {
		const seen = () => view.blocks.map(({ isSeen }) => isSeen);
		const [, second, third] = page.lines;
		third.checked = true;
		expect([sure(), seen()]).toEqual([
			[95, 95, 95],
			[false, false, false],
		]);
		second.edited = true;
		expect([sure()[1], seen()]).toEqual([100, [false, true, false]]);
	});

	it('is not said while the page is read, nor where the model does not say', () => {
		page.lines[0].confidence = 0;
		expect(sure()[0]).toBeNull();
		page.lines[3].checked = true;
		expect(view.blocks[2].isSeen).toBe(true);
		state.result = null;
		view = new TextView(page, focus);
		expect(sure()[1]).toBeNull();
		expect(view.blocks[2].isSeen).toBe(false);
	});
});

it('knows why no line says how sure the model was', () => {
	expect(view.missing).toBeNull();
	for (const line of page.lines) line.confidence = 0;
	expect(view.missing).toBe('notSent');
	for (const line of page.lines) line.complete = false;
	expect(view.missing).toBe('unread');
	// One that says so is enough for there to be something to see.
	page.lines[3].confidence = 0.4;
	expect(view.missing).toBeNull();
});

describe('a part of the text', () => {
	it('is the lines that hold what is searched for, in blocks numbered as on the whole page', () => {
		expect(shown()).toEqual([
			[1, [1]],
			[2, [2, 3]],
			[3, [4]],
		]);
		view.query = '14 ';
		expect(shown()).toEqual([
			[2, [2]],
			[3, [4]],
		]);
	});

	it('leaves what the person has before them where it is', () => {
		focus.choose({ group: 'title', line: 1 });
		view.query = 'hustru';
		expect(shown()).toEqual([
			[1, [1]],
			[2, [3]],
		]);
		// It is not counted as if it had been found.
		expect(view.asked).toBe(1);
		view.query = 'finns inte';
		expect(shown()).toEqual([]);
		view.query = 'hustru';
		focus.clear();
		expect(shown()).toEqual([[2, [3]]]);
	});

	it('keeps the line that was just corrected, though it is in no doubt any more', () => {
		asked({ states: ['unsure'] });
		expect(shown()).toEqual([[2, [3]]]);
		view.edit(3);
		view.save(3, 'den hustrun som den', 0);
		expect(page.lines[2]).toMatchObject({ text: 'den hustrun som den', edited: true });
		expect(shown()).toEqual([[2, [3]]]);
	});

	it('does not keep it once something else is asked for', () => {
		view.edit(1);
		view.save(1, 'Protokollet', 0);
		view.query = 'hustru';
		expect(shown()).toEqual([[2, [3]]]);
		view.query = '';
		asked({ kinds: ['page-footer'] });
		expect(shown()).toEqual([[3, [4]]]);
	});

	it('is all of it while the page is read', () => {
		asked({ kinds: ['title'] });
		expect(shown()).toEqual([[1, [1]]]);
		state.result = null;
		view = new TextView(page, focus);
		expect(shown()).toHaveLength(3);
		expect(view.only).toBeNull();
	});

	it('is folded apart from the whole', () => {
		view.query = 'den';
		view.fold('text', true);
		expect(view.isFolded(page.groups[1])).toBe(true);
		expect(page.groups[1].collapsed).toBe(false);
		view.query = '';
		expect(view.isFolded(page.groups[1])).toBe(false);
	});
});

it('a kind that is pointed at in the filter is shown on the page, whatever is asked for', () => {
	asked({ kinds: ['text'] });
	expect(view.only?.groups).toEqual(new Set(['text']));
	view.pointedKind = 'title';
	expect(view.only).toMatchObject({ groups: new Set(['title']), lines: new Set([1]) });
	expect(shown()).toEqual([[2, [2, 3]]]);
	view.pointedKind = null;
	expect(view.only?.groups).toEqual(new Set(['text']));
});

describe('the finds', () => {
	const places = () => focus.chosenWord && [focus.chosenWord.line, focus.chosenWord.word];

	it('are gone through in order and round, from the chosen line on', () => {
		view.query = 'den';
		focus.choose({ group: 'text', line: 3 });
		view.step(1);
		expect(places()).toEqual([3, 0]);
		view.step(1);
		expect(places()).toEqual([3, 3]);
		view.step(1);
		expect(places()).toEqual([2, 2]);
		view.step(-1);
		expect(places()).toEqual([3, 3]);
	});

	it('are marked on the page by their words, but for the one that is stepped to', () => {
		view.query = 'den';
		expect(view.found.map(({ word }) => word)).toEqual([
			{ line: 2, word: 2 },
			{ line: 3, word: 0 },
			{ line: 3, word: 3 },
		]);
		view.step(1);
		expect(view.found).toHaveLength(2);
	});

	it('without a place are marked by their line, where that has one', () => {
		view.query = '14 Jan';
		page.lines[1].words = undefined;
		expect(view.found).toEqual([]);
		page.groups[1].reader = undefined;
		expect(view.found).toEqual([{ rect: page.lines[1].bbox, word: null }]);
	});

	it('go over the end of a line, and are marked in both', () => {
		page.lines[1] = line(2, 'Anno 1750 den hus¬');
		page.lines[2] = line(3, 'tru som den', 0.5);
		view.query = 'hustru';
		expect(shown()).toEqual([[2, [2, 3]]]);
		expect(view.finds).toHaveLength(1);
		expect(view.spread.length).toEqual([18, 11]);
		view.query = '';
		expect(view.spread.length).toEqual([9, 18, 11, 6]);
		view.query = 'hustru';
		expect([view.foundIn(2), view.foundIn(3)]).toEqual([
			{ ranges: [[14, 17]], current: -1 },
			{ ranges: [[0, 3]], current: -1 },
		]);
		expect(view.found.map(({ word }) => word)).toEqual([
			{ line: 2, word: 3 },
			{ line: 3, word: 0 },
		]);
		view.step(1);
		expect(places()).toEqual([2, 3]);
		expect([view.foundIn(2).current, view.foundIn(3).current]).toEqual([0, 0]);
		// The word that is stepped to is chosen, and the rest of it marked beside that.
		expect(view.found.map(({ word }) => word)).toEqual([{ line: 3, word: 0 }]);
	});

	it('are of the lines that the filter lets through', () => {
		page.lines[1] = line(2, 'Anno 1750 den hus¬');
		page.lines[2] = line(3, 'tru som den', 0.5);
		asked({ states: ['unsure'] });
		view.query = 'hustru | anno';
		expect(shown()).toEqual([[2, [3]]]);
		expect(view.finds.map(({ line, range }) => [line, range])).toEqual([[3, [0, 3]]]);
		expect(view.foundIn(2).ranges).toEqual([]);
	});

	it('go on over the lines that are shown, where they begin in one that is not', () => {
		page.lines[1] = line(2, 'Anno 1750 swa¬');
		page.lines[2] = line(3, 'rade han', 0.5);
		page.lines[3] = line(4, 'ney och', 0.5);
		page.groups[1].lineIds = [2, 3, 4];
		page.groups[2].lineIds = [];
		asked({ states: ['unsure'] });
		view.query = 'swarade han ney';
		expect(view.finds).toHaveLength(1);
		expect([2, 3, 4].map((id) => view.foundIn(id).ranges)).toEqual([[], [[0, 8]], [[0, 3]]]);
	});

	it('are in old spellings too', () => {
		page.lines[1] = line(2, 'then wackre hustruen');
		view.query = 'den vackra | hustrun | vackre';
		expect(view.finds.map(({ line, range }) => [line, range])).toEqual([[2, [5, 11]]]);
	});

	it('are the doubts, while only those are asked for', () => {
		expect(view.finds).toEqual([]);
		asked({ states: ['unsure'] });
		// They are underlined as doubts already.
		expect(view.foundIn(3).ranges).toEqual([]);
		expect(view.finds.map(({ line, words }) => [line, words])).toEqual([
			[3, [0]],
			[3, [1]],
			[3, [2]],
			[3, [3]],
		]);
	});
});

it('the words of a line are gone along, past one whose place is not known', () => {
	focus.choose({ group: 'text', line: 2, word: { line: 2, word: 2 } });
	view.stepWord(1);
	expect(focus.chosenWord).toEqual({ line: 2, word: 4 });
	expect(view.stepWord(1)).toBeNull();
	view.stepWord(-1);
	expect(focus.chosenWord).toEqual({ line: 2, word: 2 });
	focus.choose({ group: 'text', line: 2, word: { line: 2, word: 0 } });
	view.stepWord(-1);
	expect([focus.chosenLine, focus.chosenWord]).toEqual([2, null]);
});

describe('the step from a block', () => {
	const from = (group: string, by: 1 | -1) => {
		focus.choose({ group, line: null });
		return view.stepLine(by)?.line;
	};

	it('down goes to its first line, and up to the line before that', () => {
		expect([from('text', 1), from('text', -1)]).toEqual([2, 1]);
		expect([from('title', 1), from('title', -1)]).toEqual([1, undefined]);
	});

	it('goes from the page’s first line or last where nothing is chosen', () => {
		focus.choose(null);
		expect(view.stepLine(1)?.line).toBe(1);
		focus.choose(null);
		expect(view.stepLine(-1)?.line).toBe(4);
	});
});

it('has what was changed shown each time, though it was chosen before', () => {
	const chosen = view.choose({ group: 'text', line: 3 });
	edits.write(page, page.lines[2], 'den hustrun som den');
	expect(view.changes).toBe(0);
	expect(view.goBack('undo')).toEqual(chosen);
	expect(view.goBack('redo')).toEqual(chosen);
	expect(view.changes).toBe(2);
	expect(view.goBack('redo')).toBeNull();
	expect(view.changes).toBe(2);
});

describe('what a person says of a region', () => {
	it('is what it is, and it is chosen then', () => {
		const chosen = { group: 'text', line: null, cell: null, word: null };
		expect(view.setKind(page.groups[1], 'Marginalia')).toEqual(chosen);
		expect(view.changes).toBe(1);
		expect(page.groups[1].blockClass).toBe('Marginalia');
		expect(focus.chosenGroup).toBe('text');
		expect(view.setKind(page.groups[1], 'Marginalia')).toBeNull();
	});

	it('is where it comes in the text, which a screen reader hears', () => {
		view.choose({ group: 'text', line: null });
		expect(view.moveChosen(1)).toMatchObject({ group: 'text', line: null });
		expect(shown().map(([, lines]) => lines)).toEqual([[1], [4], [2, 3]]);
		expect(view.said).toBe('text is region 3 of 3 now');
		expect(view.moveChosen(1)).toBeNull();
		view.moveChosen(-1);
		expect(view.said).toBe('text is region 2 of 3 now');
		view.choose({ group: 'title', line: null });
		expect(view.said).toBe('');
	});

	it('is of the whole page, also while only a part of that is shown', () => {
		asked({ kinds: ['text', 'page-footer'] });
		view.choose({ group: 'text', line: null });
		view.moveChosen(-1);
		expect(shown()).toEqual([
			[1, [2, 3]],
			[3, [4]],
		]);
	});

	it('is where a line of it comes, too, within the region', () => {
		view.choose({ group: 'text', line: 3 });
		expect(view.moveChosen(-1)).toMatchObject({ group: 'text', line: 3 });
		expect(shown()[1]).toEqual([2, [3, 2]]);
		expect(view.said).toBe('It is line 2 now');
		expect(view.moveChosen(-1)).toBeNull();
	});

	it('is where the region comes that a line is alone in', () => {
		const chosen = view.choose({ group: 'title', line: 1 });
		expect(view.moveChosen(1)).toEqual(chosen);
		expect(shown().map(([, lines]) => lines)).toEqual([[2, 3], [1], [4]]);
		expect(view.said).toBe('title is region 2 of 3 now');
	});

	it('is nothing while the page is read, where nothing is chosen, or beside another text', () => {
		expect(view.moveChosen(1)).toBeNull();
		view.choose({ group: 'text', line: null });
		state.pages = [page];
		expect(view.canArrange).toBe(false);
		expect(view.moveChosen(1)).toBeNull();
		expect(view.setKind(page.groups[1], 'Title')).toBeNull();
		state.pages = [];
		expect(view.canArrange).toBe(true);
		comparing.start();
		expect(view.moveChosen(1)).toBeNull();
		expect(page.groups.map(({ id }) => id)).toEqual(['title', 'text', 'foot']);
	});
});

describe('the regions put in order', () => {
	const order = () => page.groups.map(({ id }) => id);

	it('come as they are pressed, and one that is pressed again goes back among the others', () => {
		const before = order();
		view.ordering.start();
		view.ordering.press(before[2]!);
		view.ordering.press(before[1]!);
		expect(order()).toEqual([before[2], before[1], before[0]]);
		view.ordering.press(before[2]!);
		expect([view.ordering.pressed, order()]).toEqual([
			[before[1]],
			[before[1], before[0], before[2]],
		]);
		view.ordering.end(false);
		expect([view.ordering.pressed, order(), edits.canUndo(page)]).toEqual([null, before, false]);
	});

	it('are left alone once something else was done', () => {
		const before = order();
		view.ordering.start();
		view.ordering.press(before[2]!);
		edits.undo(page);
		expect(view.ordering.pressed).toBeNull();
		edits.move(page, page.groups[0]!, 1);
		view.ordering.end(false);
		expect(order()).toEqual([before[1], before[0], before[2]]);
	});

	it('do not go on once that was taken back again', () => {
		view.ordering.start();
		view.ordering.press(order()[2]!);
		edits.write(page, page.lines[0]!, 'something else');
		edits.undo(page);
		expect(view.ordering.pressed).toBeNull();
	});

	it('are no change where they end as they were', () => {
		const [, , last] = order();
		view.ordering.start();
		view.ordering.press(last!);
		view.ordering.press(last!);
		view.ordering.end(true);
		expect([edits.canUndo(page), view.ordering.pressed]).toEqual([false, null]);
	});
});

describe('a table', () => {
	const at = (line: number, cell: number) => ({ line, cell });
	/** What is chosen: the line, its cell, its word. */
	const chosen = () => [focus.chosenLine, focus.chosenCell?.cell, focus.chosenWord?.word];

	/** A row of a table, whose words stand side by side: between the cells is a `|`. */
	const row = (id: number, text: string): Line => ({
		...line(id, text.replaceAll('|', ' ').replace(/ +/g, ' ').trim()),
		text: text.replaceAll('|', '\t'),
	});

	beforeEach(() => {
		page.lines = [
			line(1, 'Protokoll'),
			row(2, 'Anders Persson|12|daler'),
			row(3, 'Lars||'),
			line(4, 'sid 14'),
		];
		page.lineCounter = 5;
		page.groups[1] = block('text', 'Table', [2, 3]);
	});

	it('is in doubt where its rows do not fit together, once it is written', () => {
		const inDoubt = () => view.fits.get('text')?.isInDoubt;
		page.lines = [line(1, 'Protokoll'), row(2, 'a|b|c'), row(3, 'd|e'), row(4, 'f|g|h')];
		page.groups = [block('title', 'Title', [1]), block('text', 'Table', [2, 3, 4])];
		expect([...view.fits.keys()]).toEqual(['text']);
		expect([inDoubt(), view.fits.get('text')?.odd]).toEqual([true, new Set([3])]);
		state.result = null;
		view = new TextView(page, focus);
		expect(inDoubt()).toBeUndefined();
		state.result = 'read';
		// That table alone is being read again.
		const read = {
			id: 'read-2',
			rect: { x: 0, y: 0, w: 9, h: 9 },
			whole: false,
			groupIds: ['text'],
		};
		page.reads = [{ ...read, status: 'reading' }];
		view = new TextView(page, focus);
		expect(inDoubt()).toBeUndefined();
		page.reads = [{ ...read, status: 'incomplete' }];
		view = new TextView(page, focus);
		expect(inDoubt()).toBe(true);
		// No model has lost its place in what somebody took from a file.
		page.made = { at: 1, file: 'facit.xml' };
		view = new TextView(page, focus);
		expect(inDoubt()).toBeUndefined();
	});

	it('is gone along from cell to cell, also over empty ones, and back to the row itself', () => {
		focus.choose({ group: 'text', line: 3 });
		view.stepAlong(1);
		view.stepAlong(1);
		expect(chosen()).toEqual([3, 1, undefined]);
		view.stepAlong(1);
		expect(view.stepAlong(1)).toBeNull();
		expect(chosen()).toEqual([3, 2, undefined]);
		for (const cell of [1, 0, undefined]) {
			view.stepAlong(-1);
			expect(chosen()).toEqual([3, cell, undefined]);
		}
	});

	it('is gone along by its words too, from the cell that is chosen, which goes with them', () => {
		view.choose({ group: 'text', line: 2, cell: at(2, 1) });
		view.stepWord(-1);
		expect(chosen()).toEqual([2, 0, 1]);
		view.stepWord(1);
		expect(chosen()).toEqual([2, 1, 2]);
		view.choose({ group: 'text', line: 2, cell: at(2, 1) });
		view.stepWord(1);
		expect(chosen()).toEqual([2, 1, 2]);
	});

	it('has a cell pointed at until the pointer is elsewhere', () => {
		const target = { group: 'text', line: 2, cell: at(2, 1) };
		focus.point(target);
		expect([focus.hoveredLine, focus.hoveredCell]).toEqual([2, at(2, 1)]);
		focus.point({ ...target, cell: at(2, 0), word: { line: 2, word: 1 } });
		expect([focus.hoveredCell, focus.hoveredWord]).toEqual([at(2, 0), { line: 2, word: 1 }]);
		focus.point({ group: 'text', line: 3 });
		expect([focus.hoveredCell, focus.hoveredWord]).toEqual([null, null]);
	});

	it('keeps its column from row to row, and leaves it with the table', () => {
		view.choose({ group: 'text', line: 2, cell: at(2, 1) });
		view.stepLine(1);
		expect(chosen()).toEqual([3, 1, undefined]);
		view.stepLine(1);
		expect(chosen()).toEqual([4, undefined, undefined]);
		view.stepLine(-1);
		expect(chosen()).toEqual([3, undefined, undefined]);
	});

	it('shows the cell of what is found', () => {
		view.query = 'Persson';
		view.step(1);
		expect(chosen()).toEqual([2, 0, 1]);
	});

	it('is corrected from the first cell of the next row on, or from the last of the one before', () => {
		view.edit(2);
		expect(view.save(2, 'Anders Persson\t13\tdaler', 1)).toMatchObject({ line: 3, cell: at(3, 0) });
		expect(view.save(3, 'Lars\t\t', -1)).toMatchObject({ line: 2, cell: at(2, 2) });
		expect(view.save(3, 'Lars\t\t', 1)).toMatchObject({ line: 4, cell: null });
	});

	it('has the text taken out of the cell that is chosen, which stays chosen', () => {
		// A word of it that is chosen is not there any more.
		view.choose({ group: 'text', line: 2, cell: at(2, 1), word: { line: 2, word: 2 } });
		view.cells.emptyCell();
		expect(chosen()).toEqual([2, 1, undefined]);
		expect(page.lines[1]).toMatchObject({ text: 'Anders Persson\t\tdaler', edited: true });
		view.choose({ group: 'text', line: 2, cell: at(2, 2) });
		view.cells.emptyCell();
		// As many cells as the row had before.
		expect(page.lines[1].text).toBe('Anders Persson\t\t');
		expect(chosen()).toEqual([2, 2, undefined]);
		view.cells.emptyCell();
		view.goBack('undo');
		view.goBack('undo');
		expect(page.lines[1].text).toBe('Anders Persson\t12\tdaler');
	});

	it('has a row in another place with the person in the same cell of it', () => {
		const [first, second] = page.groups.find(({ id }) => view.tables.has(id))!.lineIds;
		const { id: group } = view.groupOf(second)!;
		view.choose({ group, line: second, cell: { line: second, cell: 1 } });
		expect(view.moveChosen(-1)).toMatchObject({ line: second, cell: { line: second, cell: 1 } });
		expect(
			view
				.rowsOf(group)
				.map(({ id }) => id)
				.slice(0, 2),
		).toEqual([second, first]);
	});

	it('has all its rows there, whichever of them are shown in the list', () => {
		view.query = 'Lars';
		expect(shown()).toEqual([[2, [3]]]);
		expect(view.rowsOf('text').map(({ id }) => id)).toEqual([2, 3]);
		expect(view.rowsOf('none')).toEqual([]);
	});

	it('is written in cell by cell, and says nothing of a cell that was left as it is', () => {
		expect(view.cells.writeCell(at(2, 1), ' 13\t½ \n')).toBe(true);
		expect(page.lines[1]).toMatchObject({ text: 'Anders Persson\t13 ½\tdaler', edited: true });
		// A cell is right where a person says so, and not where they only leave it.
		sureOf(page.lines[2], 0.5, 0);
		expect(view.cells.writeCell(at(3, 0), 'Lars', true)).toBe(false);
		expect(page.lines[2].words![0].certainty).toBe(0.5);
		expect(view.cells.writeCell(at(3, 0), 'Lars')).toBe(true);
		expect(page.lines[2].words![0].certainty).toBeUndefined();
		view.goBack('undo');
		expect([chosen(), page.lines[2].words![0].certainty]).toEqual([[3, 0, undefined], 0.5]);
		// Nor is anything said of one beside it that the model wrote with two blanks.
		page.lines[2].text = 'Lars  Olof\t\t';
		expect(view.cells.writeCell(at(3, 1), '')).toBe(false);
		expect(page.lines[2]).toMatchObject({ text: 'Lars  Olof\t\t' });
		expect(page.lines[2].checked).toBeUndefined();
		// A row that is shorter than the others gets as many cells as it needs.
		page.lines[2].text = 'Lars';
		expect(view.cells.writeCell(at(3, 2), 'mark')).toBe(true);
		expect(page.lines[2].text).toBe('Lars\t\tmark');
		// It is no cell of a table, or none that this one has.
		expect(view.cells.writeCell(at(1, 0), 'Anno')).toBe(false);
		expect([
			view.cells.writeCell(at(3, 3), 'mark'),
			view.cells.writeCell(at(9, 0), 'mark'),
		]).toEqual([false, false]);
		expect(page.lines[2].text).toBe('Lars\t\tmark');
	});

	it('has the cell chosen that got its text back, or lost it again', () => {
		view.cells.writeCell(at(2, 2), 'mark');
		view.choose({ group: 'title', line: 1 });
		expect(view.goBack('undo')).toMatchObject({ line: 2, cell: at(2, 2) });
		view.choose({ group: 'title', line: 1 });
		view.goBack('redo');
		expect(chosen()).toEqual([2, 2, undefined]);
		// What changed is no text: the row is chosen, in the column that the person was in, if they were in any.
		view.save(3, page.lines[2].text, 0);
		expect(view.goBack('undo')).toMatchObject({ line: 3, cell: at(3, 2) });
		view.save(3, page.lines[2].text, 0);
		view.choose({ group: 'title', line: 1 });
		expect(view.goBack('undo')).toMatchObject({ line: 3, cell: null });
		// A line that is in no table has none.
		view.save(1, 'Anno', 0);
		expect(view.goBack('undo')).toMatchObject({ line: 1, cell: null });
	});

	it('is built otherwise from the chosen cell on, and has the person in the same cell after a way back', () => {
		view.choose({ group: 'text', line: 2, cell: at(2, 1) });
		expect(view.cells.changeTable('moveRight')).toMatchObject({ line: 2, cell: at(2, 2) });
		expect(page.lines[1]).toMatchObject({ text: 'Anders Persson\t\t12\tdaler', edited: true });
		expect(chosen()).toEqual([2, 2, undefined]);
		// The text goes back over the empty cell that it came from.
		expect(view.cells.canChangeTable('moveLeft')).toBe(true);
		expect(view.goBack('undo')).toMatchObject({ line: 2, cell: at(2, 1) });
		expect(page.lines[1].text).toBe('Anders Persson\t12\tdaler');
		expect(view.goBack('redo')).toMatchObject({ line: 2, cell: at(2, 2) });
		// What stands in the cell before stays.
		view.goBack('undo');
		expect([view.cells.canChangeTable('moveLeft'), view.cells.changeTable('moveLeft')]).toEqual([
			false,
			null,
		]);
		expect(page.lines[1].text).toBe('Anders Persson\t12\tdaler');
	});

	it('takes cells that were copied, from the chosen one on, and says by how much it had to grow', () => {
		view.choose({ group: 'text', line: 2, cell: at(2, 1) });
		const texts = () => view.rowsOf('text').map(({ text }) => text);
		expect(view.cells.writeCells([['13'], ['14']])).toEqual({ rows: 0, columns: 0 });
		expect(texts()).toEqual(['Anders Persson\t13\tdaler', 'Lars\t14\t']);
		expect(chosen()).toEqual([2, 1, undefined]);
		expect(view.cells.writeCells([['15', 'mark', 'x'], [], ['16'], ['17']])).toEqual({
			rows: 2,
			columns: 1,
		});
		expect(texts()).toEqual(['Anders Persson\t15\tmark\tx', 'Lars\t14\t', '\t16\t', '\t17\t']);
		expect(view.goBack('undo')).toMatchObject({ line: 2, cell: at(2, 1) });
		expect(texts()).toEqual(['Anders Persson\t13\tdaler', 'Lars\t14\t']);
		expect(view.cells.writeCells([['13'], ['14']])).toBeNull();
		view.choose({ group: 'title', line: 1 });
		expect(view.cells.writeCells([['13'], ['14']])).toBeNull();
	});

	describe('with several cells chosen', () => {
		const texts = () => view.rowsOf('text').map(({ text }) => text);
		const spot = (row: number, cell: number) => ({ row, cell });
		beforeEach(() => void view.choose({ group: 'text', line: 2, cell: at(2, 1) }));

		it('has them from the chosen cell on, until another one is chosen', () => {
			expect(view.cells.area).toBeNull();
			view.cells.pickTo(spot(1, 2));
			expect(view.cells.area).toEqual({ top: 0, bottom: 1, left: 1, right: 2 });
			expect(chosen()).toEqual([2, 1, undefined]);
			expect(view.said).toBe('4 cells chosen: 2 rows, 2 columns');
			view.cells.pickTo(spot(1, 0));
			expect(view.cells.area).toEqual({ top: 0, bottom: 1, left: 0, right: 1 });
			view.cells.pickTo(spot(0, 1));
			expect(view.cells.area).toBeNull();
			view.cells.pickTo(spot(1, 1));
			view.choose({ group: 'text', line: 3, cell: at(3, 1) });
			expect(view.cells.area).toBeNull();
		});

		it('has a whole column from its first row on, though the person is in another one', () => {
			view.choose({ group: 'text', line: 3, cell: at(3, 1) });
			view.cells.pick(spot(0, 1), spot(1, 1));
			expect(view.cells.area).toEqual({ top: 0, bottom: 1, left: 1, right: 1 });
			// One more beside it is as high.
			view.cells.pickTo(spot(1, 2));
			expect(view.cells.area).toEqual({ top: 0, bottom: 1, left: 1, right: 2 });
			// The chosen cell is always one of them.
			view.cells.pickTo(spot(0, 2));
			expect(view.cells.area).toEqual({ top: 0, bottom: 1, left: 1, right: 2 });
			view.cells.unpick();
			expect(view.cells.area).toBeNull();
		});

		it('empties them in one step, and says how many had a text', () => {
			view.choose({ group: 'text', line: 3, cell: at(3, 1) });
			view.cells.pickTo(spot(0, 0));
			expect(view.cells.emptyCells()).toBe(3);
			expect(texts()).toEqual(['\t\tdaler', '\t\t']);
			expect([chosen(), view.cells.area?.top]).toEqual([[3, 1, undefined], 0]);
			expect(view.cells.emptyCells()).toBe(0);
			view.goBack('undo');
			expect(texts()).toEqual(['Anders Persson\t12\tdaler', 'Lars\t\t']);
			expect(view.cells.area).toEqual({ top: 0, bottom: 1, left: 0, right: 1 });
		});

		it('leaves the words, places and tags of the other cells as they are', () => {
			const [row] = view.rowsOf('text');
			edits.tag(page, row, [0, 2], 'person');
			const before = structuredClone(contentOf(page).lines[1]!);
			view.cells.pickTo(spot(0, 2));
			view.cells.emptyCells();
			expect(view.rowsOf('text')[0]).toMatchObject({
				words: before.words!.slice(0, 2),
				tags: before.tags,
			});
			view.goBack('undo');
			expect(structuredClone(contentOf(page).lines[1]!)).toEqual(before);
		});

		it('takes copied cells from their first one on, and has those chosen then', () => {
			view.choose({ group: 'text', line: 3, cell: at(3, 1) });
			view.cells.pickTo(spot(0, 0));
			view.cells.writeCells([['A', 'B', 'C', 'D']]);
			expect(texts()).toEqual(['A\tB\tC\tD', 'Lars\t\t']);
			expect(view.cells.area).toEqual({ top: 0, bottom: 0, left: 0, right: 3 });
			view.goBack('undo');
			expect(texts()[0]).toBe('Anders Persson\t12\tdaler');
		});

		it('lets go of them where the table is built otherwise', () => {
			view.cells.pickTo(spot(1, 2));
			view.cells.changeTable('rowBelow');
			view.goBack('undo');
			expect(view.cells.area).toBeNull();
		});
	});

	it('is searched from find to find by itself, whatever the list beside the page shows', () => {
		look.only = { ...ALL_TEXT, states: ['corrected'] };
		page.lines[0].text = 'Lars';
		view.choose({ group: 'text', line: 2, cell: at(2, 1) });
		view.query = 'Lars';
		largeTable.isOn = true;
		expect(view.findsIn('text')).toHaveLength(1);
		expect(view.step(1, 'text')).toMatchObject({ line: 3, cell: at(3, 0) });
		expect(view.step(1, 'text')).toMatchObject({ line: 3 });
		expect(view.foundIn(3).current).toBe(0);
		// A row that knows no words has its cell all the same.
		page.lines[2] = { ...page.lines[2], text: '\t\tLars', words: undefined };
		expect(view.step(-1, 'text')).toMatchObject({ line: 3, cell: at(3, 2) });
		view.query = 'nobody';
		expect(view.step(1, 'text')).toBeNull();
		largeTable.isOn = false;
	});

	it('gets a row, with as many cells as the others have, and the person in it', () => {
		view.choose({ group: 'text', line: 2, cell: at(2, 1) });
		const to = view.cells.changeTable('rowBelow')!;
		expect(view.rowsOf('text').map(({ id, text }) => [id, text])).toEqual([
			[2, 'Anders Persson\t12\tdaler'],
			[to.line, '\t\t'],
			[3, 'Lars\t\t'],
		]);
		expect(to.cell).toEqual(at(to.line!, 1));
		expect(view.goBack('undo')).toMatchObject({ line: 2, cell: at(2, 1) });
		expect(view.rowsOf('text')).toHaveLength(2);
	});

	it('has a row without a word looked for on the page where the nearest one before it stands', () => {
		view.choose({ group: 'text', line: 2, cell: at(2, 1) });
		const below = view.cells.changeTable('rowBelow')!;
		expect(view.nearOnPage(below)).toMatchObject({ line: 2, cell: at(2, 1) });
		view.goBack('undo');
		const above = view.cells.changeTable('rowAbove')!;
		expect(view.nearOnPage(above)).toMatchObject({ line: 2, cell: at(2, 1) });
		// One that has words stands where they do, also with an empty cell chosen; and so does a line of another block.
		const own = { group: 'text', line: 3, cell: at(3, 2) };
		expect(view.nearOnPage(own)).toBe(own);
		const title = { group: 'title', line: 1 };
		expect(view.nearOnPage(title)).toBe(title);
		expect(view.nearOnPage({ group: 'text', line: above.line })).toMatchObject({
			line: 2,
			cell: null,
		});
		// Nobody knows where any of them stands.
		expect(view.rowOnPage(own)).toBeNull();
		for (const line of page.lines) line.words = undefined;
		expect(view.nearOnPage(own)).toBe(own);
		// The table does, and the last of its three rows lies in the lowest part of it.
		page.groups.find(({ id }) => id === 'text')!.rect = { x: 0, y: 100, w: 300, h: 120 };
		expect(view.rowOnPage(own)).toEqual({ x: 0, y: 190, w: 300, h: 20 });
	});

	it('has both readings in a row that was made of two', () => {
		view.choose({ group: 'text', line: 3, cell: at(3, 0) });
		expect(view.cells.changeTable('joinRow')).toMatchObject({ line: 2, cell: at(2, 0) });
		expect(view.rowsOf('text').map(({ text, read }) => [text, read])).toEqual([
			['Anders Persson Lars\t12\tdaler', 'Anders Persson\t12\tdaler\nLars\t\t'],
		]);
	});

	it('is built otherwise only where a cell of it is chosen, and not while its page is read', () => {
		view.choose({ group: 'text', line: 2 });
		expect(view.cells.canChangeTable('rowBelow')).toBe(false);
		view.choose({ group: 'title', line: 1 });
		expect(view.cells.changeTable('rowBelow')).toBeNull();
		view.choose({ group: 'text', line: 2, cell: at(2, 0) });
		expect(view.cells.canChangeTable('rowBelow')).toBe(true);
		// Its lines are counted then: the words that come last are given to them by their places.
		state.pages = [page];
		view = new TextView(page, focus);
		expect([view.cells.canChangeTable('rowBelow'), view.cells.changeTable('rowBelow')]).toEqual([
			false,
			null,
		]);
		expect(view.rowsOf('text')).toHaveLength(2);
	});

	it('is gone through row by row that is in doubt, each taken as right that is gone on from', () => {
		page.lines = [
			line(1, 'Protokoll', 0.5),
			row(2, 'a|b|c'),
			row(3, 'd|e'),
			row(4, 'f|g|h'),
			row(5, 'i|j|k'),
			row(6, 'l|m|n'),
		];
		sureOf(page.lines[4], 0.5);
		page.groups = [block('title', 'Title', [1]), block('text', 'Table', [2, 3, 4, 5, 6])];
		view.choose({ group: 'text', line: 2, cell: at(2, 1) });
		const checked = () => page.lines.filter(({ checked }) => checked).map(({ id }) => id);
		// The third has fewer cells than the others, and of the fifth the model was unsure.
		expect(view.cells.checkRow()).toMatchObject({ line: 3, cell: at(3, 1) });
		expect(view.cells.checkRow()).toMatchObject({ line: 5, cell: at(5, 1) });
		expect(checked()).toEqual([2, 3]);
		// None is left in the table, and the line above it is no row of it.
		expect(view.cells.checkRow()).toMatchObject({ line: 5, cell: at(5, 1) });
		expect(checked()).toEqual([2, 3, 5]);
		expect(view.goBack('undo')).toMatchObject({ line: 5, cell: at(5, 1) });
		expect(view.goBack('undo')).toMatchObject({ line: 3, cell: at(3, 1) });
		expect(checked()).toEqual([2]);
		view.choose({ group: 'title', line: 1 });
		expect(view.cells.checkRow()).toBeNull();
		expect(checked()).toEqual([2]);
	});

	it('makes room for what is being written in it', () => {
		const before = view.columnsOf('text');
		view.makeRoom(3, 'Lars Gustafsson\t\t');
		const wider = view.columnsOf('text');
		expect(wider).not.toBe(before);
		view.makeRoom(3, null);
		expect(view.columnsOf('text')).toBe(before);
		// Once it is taken it is the table's own.
		view.save(3, 'Lars Gustafsson\t\t', 0);
		expect(view.columnsOf('text')).toBe(wider);
		expect(view.columnsOf('title')).toBeUndefined();
	});

	it('says which column a cell is, what is in it, and how sure the model was of that', () => {
		sureOf(page.lines[1], 0.55, 1);
		view.choose({ group: 'text', line: 2, cell: at(2, 0) });
		expect(view.said).toBe('Column 1 of 3. Anders Persson. The model was 75 % sure');
		view.stepWord(1);
		expect(view.said).toBe('Column 1 of 3. Anders. The model was 95 % sure');
		view.choose({ group: 'text', line: 3, cell: at(3, 2) });
		expect(view.said).toBe('Column 3 of 3. empty');
		view.choose({ group: 'title', line: 1, word: { line: 1, word: 0 } });
		expect(view.said).toBe('Protokoll. The model was 95 % sure');
		view.choose({ group: 'title', line: 1 });
		expect(view.said).toBe('');
		view.edit(2);
		view.choose({ group: 'text', line: 2, cell: at(2, 0) });
		expect(view.said).toBe('');
	});
});

it('a word is not pointed at any more once a field has taken its place', () => {
	const word = { group: 'text', line: 2, word: { line: 2, word: 0 } };
	focus.point(word);
	view.edit(2);
	expect([focus.hoveredWord, focus.hoveredLine]).toEqual([null, null]);
	focus.point({ ...word, line: 3, word: { line: 3, word: 1 } });
	view.save(2, 'Anno 1751', 1);
	expect([view.editing, focus.hoveredWord]).toEqual([3, null]);
	focus.point(word);
	view.goBack('undo');
	expect([view.editing, focus.hoveredWord]).toEqual([null, null]);
});

it('a line that is saved leads on to the next of those that are shown', () => {
	view.query = 'den';
	view.edit(2);
	view.save(2, 'Anno 1751 den 14 Januarii', 1);
	expect([view.editing, focus.chosenLine]).toEqual([3, 3]);
	view.save(3, 'den hustru som den', 1);
	expect(view.editing).toBeNull();
	// Written as it was: the person says that it is right.
	expect(page.lines[2]).toMatchObject({ checked: true });
});

it('the doubts are gone through one by one, round to the first, and each that is gone on from is right', () => {
	page.lines[0] = line(1, 'Protokoll', 0.5);
	page.lines[3] = line(4, 'sid 14', 0.5);
	focus.choose({ group: 'text', line: 2 });
	const states = () => page.lines.map(({ checked }) => checked ?? false);
	// The model was sure of the second line: it is only left.
	expect(view.checkOn()?.line).toBe(3);
	expect(states()).toEqual([false, false, false, false]);
	expect(view.checkOn()?.line).toBe(4);
	expect(view.checkOn()?.line).toBe(1);
	expect(states()).toEqual([false, false, true, true]);
	expect(view.isInDoubt).toBe(true);
	// The last one stays chosen, and there is nowhere to go from it.
	expect(view.checkOn()?.line).toBe(1);
	expect(states()).toEqual([true, false, true, true]);
	expect(view.isInDoubt).toBe(false);
	expect(view.checkOn()).toBeNull();
});

it('the first doubt is gone to from nowhere', () => {
	focus.clear();
	expect(view.checkOn()?.line).toBe(3);
	expect(page.lines[2].checked).toBeUndefined();
});

it('a tab that is pasted into a line makes no table of its block, and in a row it parts the cells', () => {
	view.save(2, 'Anno\t1750', 0);
	expect(page.lines[1].text).toBe('Anno 1750');
	expect(view.tables.size).toBe(0);
	page.lines[1].text = 'Anno\t1750';
	view.save(2, 'Anno\t1751', 0);
	expect(page.lines[1].text).toBe('Anno\t1751');
});

it('a line is corrected in the list of lines, in a block that is open', () => {
	look.textAs = 'text';
	page.groups[1].collapsed = true;
	// None is chosen: the text stays as the person reads it.
	view.edit(null);
	expect(look.textAs).toBe('text');
	view.edit(2);
	expect([look.textAs, view.editing, page.groups[1].collapsed]).toEqual(['lines', 2, false]);
});

describe('a line that is corrected', () => {
	const texts = () => page.groups[1].lineIds.map((id) => view.textOf(id));

	beforeEach(() => {
		page.lineCounter = 5;
		view.edit(3);
	});

	it('is divided at the cursor, and the person goes on at the beginning of the second', () => {
		expect(view.breakLine(3, ['den hustru ', ' som den'])).toMatchObject({
			group: 'text',
			line: 5,
		});
		expect(texts()).toEqual(['Anno 1750 den 14 Januarii', 'den hustru', 'som den']);
		expect([view.editing, view.caret, focus.chosenLine]).toEqual([5, 0, 5]);
	});

	it('is saved with the cursor at its end, and a new one is begun after it', () => {
		view.breakLine(3, ['den hustru som der', '']);
		expect(texts()).toEqual(['Anno 1750 den 14 Januarii', 'den hustru som der', '']);
		expect([view.editing, focus.chosenLine]).toEqual([5, 5]);
		// So a person writes line after line.
		view.breakLine(5, ['ett', '']);
		view.breakLine(6, ['två', '']);
		view.save(7, '', 0);
		expect(texts().slice(1)).toEqual(['den hustru som der', 'ett', 'två']);
		expect([view.editing, focus.chosenLine]).toEqual([null, 6]);
	});

	it('has a new one before it with the cursor at its beginning', () => {
		view.breakLine(3, ['', 'den hustru som den']);
		expect(page.groups[1].lineIds).toEqual([2, 5, 3]);
		expect(view.editing).toBe(5);
		view.edit(null);
		expect(page.groups[1].lineIds).toEqual([2, 3]);
		view.breakLine(2, ['', 'Anno 1750 den 14 Januarii']);
		expect(page.groups[1].lineIds).toEqual([6, 2, 3]);
	});

	it('takes each line of a text that is pasted into it as one', () => {
		view.breakLine(3, ['den ett', '', 'två\ttre', 'fyra som den'], 4);
		expect(texts().slice(1)).toEqual(['den ett', 'två tre', 'fyra som den']);
		expect([view.editing, view.caret]).toEqual([6, 4]);
	});

	it('is joined with the one above it, and the person goes on where the two meet', () => {
		expect([view.canJoin(3), view.canJoin(2), view.canJoin(4)]).toEqual([true, false, false]);
		expect(view.joinAbove(3, 'den hustru')).toMatchObject({ group: 'text', line: 2 });
		expect(texts()).toEqual(['Anno 1750 den 14 Januarii den hustru']);
		expect([view.editing, view.caret]).toEqual([2, 'Anno 1750 den 14 Januarii '.length]);
		expect(view.joinAbove(2, 'Anno')).toBeNull();
		// What was changed in it meanwhile is no step of its own.
		view.goBack('undo');
		expect(texts()).toEqual(['Anno 1750 den 14 Januarii', 'den hustru som den']);
		expect(edits.canUndo(page)).toBe(false);
	});

	it('that was begun and left empty is gone, and the one above it is corrected again', () => {
		view.breakLine(3, ['den hustru som den', '']);
		expect(view.joinAbove(5, '')).toMatchObject({ line: 3 });
		expect([page.groups[1].lineIds, view.editing, view.caret]).toEqual([[2, 3], 3, 18]);
		expect(edits.canUndo(page)).toBe(false);
	});

	it('that was begun is shown whatever is asked for, and written with what is in it', () => {
		view.query = 'hustru';
		view.breakLine(3, ['den hustru som den', '']);
		expect(shown()).toEqual([[2, [3, 5]]]);
		view.joinAbove(5, 'nytt');
		expect(texts()).toEqual(['Anno 1750 den 14 Januarii', 'den hustru som den nytt']);
	});

	it('that was begun is gone when the person leaves the page, and what was written in it is not', () => {
		view.begin({ group: 'foot', line: 4 });
		view.keep(view.editing!, '', true);
		expect(page.groups[2].lineIds).toEqual([4]);
		view.begin({ group: 'foot', line: 4 });
		view.keep(view.editing!, 'Anno', true);
		expect(page.groups[2].lineIds).toHaveLength(2);
		expect(edits.canUndo(page)).toBe(true);
	});

	it('leaves the person at its block where that has no other line', () => {
		page.groups[2].lineIds = [];
		view.begin({ group: 'foot', line: null });
		expect(focus.chosenLine).toBe(5);
		view.edit(null);
		expect([focus.chosenLine, focus.chosenGroup]).toEqual([null, 'foot']);
	});

	it('stays one while the page is read, and in a table', () => {
		page.lines[2].text = 'den\thustru';
		expect([view.canBreak(3), view.breakLine(3, ['a', 'b'])]).toEqual([false, null]);
		state.pages = [page];
		expect([view.canBreak(1), view.breakLine(1, ['Proto', 'koll'])]).toEqual([false, null]);
		expect(view.begin({ group: 'title', line: 1 })).toBeNull();
	});
});

describe('the row whose editor is left by a press on another line', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		return () => vi.useRealTimers();
	});
	/** Pressed on another line, which closes the editor. */
	const press = () => {
		view.edit(2);
		view.press(130);
		view.edit(null);
	};

	it('keeps its height until the click is over, and a double click may still follow', () => {
		press();
		vi.advanceTimersByTime(5000);
		expect(view.held).toEqual({ line: 2, height: 130 });
		view.lift();
		vi.advanceTimersByTime(400);
		view.press();
		vi.advanceTimersByTime(5000);
		expect(view.held).toEqual({ line: 2, height: 130 });
		view.lift();
		vi.advanceTimersByTime(1000);
		expect(view.held).toBeNull();
	});

	it('is as high as its text once the click has opened another line', () => {
		press();
		view.lift();
		view.edit(3);
		expect(view.held).toBeNull();
	});

	it('is held for no press while nothing is corrected', () => {
		view.press();
		expect(view.held).toBeNull();
	});
});

it('a line that is left as it was says nothing', () => {
	view.keep(3, 'den hustru som den', true);
	expect(page.lines[2].checked).toBeUndefined();
});

describe('beside another one of the page’s texts', () => {
	/** Give the page a text that says something else here and there, and have it beside its own. */
	async function compare(change: (text: Content) => void): Promise<TextVersion> {
		page.lineCounter = 6;
		const text = contentOf(page);
		change(text);
		const version = library.putVersion(page, text)!;
		comparing.with(page, version);
		expect(await view.compareWith(version)).toBe(true);
		return version;
	}
	const rows = () =>
		view.compared?.rows.map((row) => (row.kind === 'pair' ? row.pair.id : row.kind)) ?? [];
	/** One line is another, and between two of them it has one more. */
	const usual = (text: Content): void => {
		text.lines[2].text = 'den hustrun som den';
		text.lines.push({ ...line(5, 'i Upsala'), bbox: { ...line(5, '').bbox, y: 250 } });
		text.lines.at(-1)!.words = [];
		text.groups[1].lineIds = [2, 5, 3];
		text.groups[1].reader = false;
	};
	const extra = { x: 0, y: 250, w: 1000, h: 40, confidence: 1 };

	it('all of it is there, whatever was asked for', async () => {
		view.query = 'Protokoll';
		asked({ states: ['unsure'] });
		expect(shown()).toEqual([]);
		await compare(usual);
		expect(rows()).toEqual(['fold', 'other-2', 'line-3', 'line-4']);
		expect([view.wanted, view.finds]).toEqual(['', []]);
		comparing.end();
		expect(view.compared).toBeNull();
		expect(view.wanted).toBe('Protokoll');
	});

	it('it is by itself while it is written', async () => {
		await compare(usual);
		state.result = null;
		view = new TextView(page, focus);
		expect([view.isCompared, view.compared]).toEqual([false, null]);
	});

	it('a line that differs is gone to, on the page too, and so is one that only the other text has', async () => {
		await compare(usual);
		expect(view.stepApart(1)).toEqual(extra);
		expect([view.chosenPair, focus.chosenLine, view.chosen]).toEqual(['other-2', null, extra]);
		expect(view.stepApart(1)).toMatchObject({ group: 'text', line: 3 });
		expect([view.chosenPair, focus.chosenLine]).toEqual(['line-3', 3]);
		expect(view.chosen).toMatchObject({ group: 'text', line: 3 });
		expect(view.stepApart(1)).toEqual(extra);
		view.stepApart(-1);
		expect(view.chosenPair).toBe('line-3');
		// The keys that go from line to line pass over what is folded away.
		view.stepLine(1);
		expect(view.chosenPair).toBe('line-4');
		view.clear();
		expect([view.chosenPair, view.chosen]).toEqual([null, null]);
	});

	it('nothing is chosen any more of a line that only the other text has once one of the page is', async () => {
		await compare(usual);
		view.stepApart(1);
		view.choose({ group: 'foot', line: 4 });
		expect(view.chosenPair).toBe('line-4');
		focus.clear();
		expect(view.chosenPair).toBeNull();
	});

	it('the page shows what differs, and where it is pointed at', async () => {
		await compare(usual);
		const lit = () => view.found.filter(({ isLit }) => isLit).map(({ rect }) => rect);
		const word = { x: 100, y: 300, w: 90, h: 40 };
		expect(view.found.map(({ rect }) => rect)).toEqual([word, extra]);
		expect(lit()).toEqual([]);
		view.pointAt(view.compared!.pair('other-2')!);
		expect([view.pointedPair, lit(), focus.hoveredLine]).toEqual(['other-2', [extra], null]);
		view.pointAt(view.compared!.of(3)!);
		expect([view.pointedPair, lit(), focus.hoveredLine]).toEqual(['line-3', [], 3]);
		// The word that the pointer is on, and not only its line.
		view.pointAt(view.compared!.of(3)!, { group: 'text', line: 3, word: { line: 3, word: 1 } });
		expect(focus.hoveredWord).toEqual({ line: 3, word: 1 });
		view.pointAt(null);
		expect([view.pointedPair, focus.hoveredLine]).toEqual([null, null]);
		view.stepApart(1);
		expect(lit()).toEqual([extra]);
	});

	describe('what that has can be taken', () => {
		const take = (id: string) => view.takeOther(view.compared!.pair(id));
		const fromFile = (text: Content): void => {
			usual(text);
			text.made = { at: 1, file: 'facit.xml' };
		};

		it('for a line of the page, which is there still', async () => {
			await compare(fromFile);
			expect(view.compared!.count).toBe(2);
			take('line-3');
			expect(page.lines[2]).toMatchObject({ text: 'den hustrun som den', edited: true });
			expect(page.lines[2].takenFrom).toBe('facit.xml');
			expect(rows()).toEqual(['fold', 'other-2', 'line-3', 'line-4']);
			expect(view.compared!.count).toBe(1);
			view.goBack('undo');
			expect(page.lines[2].text).toBe('den hustru som den');
			expect(view.compared!.count).toBe(2);
		});

		it('for a line that the page has not, which is chosen then if it was before', async () => {
			await compare(fromFile);
			view.stepApart(1);
			take('other-2');
			expect(page.groups[1].lineIds).toEqual([2, 6, 3]);
			expect(page.lines.find(({ id }) => id === 6)?.takenFrom).toBe('facit.xml');
			expect([view.chosenPair, focus.chosenLine]).toEqual(['line-6', 6]);
			expect(rows()).toEqual(['fold', 'line-6', 'line-3', 'line-4']);
			expect(view.goBack('undo')).toBeNull();
			expect(rows()).toEqual(['fold', 'other-2', 'line-3', 'line-4']);
			// Another one that is chosen stays so.
			view.choosePair(view.compared!.of(3)!);
			take('other-2');
			expect(view.chosenPair).toBe('line-3');
		});

		it('but not where the two are the same, or where that has nothing', async () => {
			await compare((text) => (text.groups[2].lineIds = []));
			const may = (line: number) => view.canTake(view.compared!.of(line)!);
			expect([may(1), may(4)]).toEqual([false, false]);
			const before = contentOf(page);
			for (const pair of ['line-1', 'line-4', 'line-99']) take(pair);
			expect(contentOf(page)).toEqual(before);
		});

		it('nor a line more while the page’s lines are counted', async () => {
			await compare(usual);
			const may = (id: string) => view.canTake(view.compared!.pair(id)!);
			expect([may('other-2'), may('line-3')]).toEqual([true, true]);
			state.pages = [page];
			expect([may('other-2'), may('line-3')]).toEqual([false, true]);
			take('other-2');
			expect(page.groups[1].lineIds).toEqual([2, 3]);
		});
	});

	it('a line is corrected there, and not in the list of lines', async () => {
		await compare(usual);
		look.textAs = 'text';
		view.edit(1);
		// It was folded away.
		expect(rows()).toEqual(['line-1', 'line-2', 'other-2', 'line-3', 'line-4']);
		expect(look.textAs).toBe('text');
		view.save(1, 'Protokoll', 0);
		view.edit(null);
		comparing.end();
		view.edit(1);
		expect(look.textAs).toBe('lines');
	});

	it('where the page has no other one its lines are shown once one of them is asked for', () => {
		look.textAs = 'text';
		comparing.start();
		// It was pressed on the page, and nothing said what the model had read there.
		view.choose({ group: 'text', line: 3 });
		expect(view.checkOn()).toMatchObject({ line: 3 });
		expect([comparing.isOn, page.lines[2].checked]).toEqual([false, undefined]);
		comparing.start();
		view.edit(3);
		expect([comparing.isOn, look.textAs, view.editing]).toEqual([false, 'lines', 3]);
	});

	it('it stays as it is until the next one is there, and that is the one asked for last', async () => {
		const first = await compare(usual);
		const second = library.putVersion(page, contentOf(page))!;
		const both = [view.compareWith(first), view.compareWith(second)];
		expect(view.compared?.version.id).toBe(first.id);
		const third = view.compareWith(first);
		expect(await Promise.all([...both, third])).toEqual([true, true, true]);
		expect(view.compared?.version.id).toBe(first.id);
		await view.compareWith(null);
		expect(view.compared).toBeNull();
	});

	it('it says so where the other one cannot be had any more', async () => {
		const version = await compare(usual);
		await view.compareWith(null);
		library.putVersion(page, null, version);
		expect(await view.compareWith(version)).toBe(false);
		expect(view.compared).toBeNull();
	});
});

describe('the words that are to be tagged', () => {
	const tags = (line: number) => page.lines.find(({ id }) => id === line)!.tags;

	it('are the word that is chosen', () => {
		view.choose({ group: 'text', line: 2, word: { line: 2, word: 0 } });
		expect(view.tags.markedText).toBe('Anno');
		// The page shows by itself which word is chosen.
		expect(view.tags.markedPlaces).toEqual([]);
		view.tags.tagAs('date');
		expect(tags(2)).toEqual([{ kind: 'date', from: 0, to: 1 }]);
		expect([view.tags.isTagged('date'), view.tags.isTagged('place')]).toEqual([true, false]);
	});

	it('are all that are tagged with it, once it is', () => {
		view.choose({ group: 'text', line: 2 });
		view.drawn = [{ line: 2, range: [6, 24] }];
		expect(view.tags.markedText).toBe('1750 den 14 Januarii');
		expect(view.tags.markedPlaces).toEqual([
			boundsOf(page.lines[1].words!.slice(1, 5).map((w) => w.bbox)),
		]);
		view.tags.tagAs('date');
		view.drawn = [];
		view.choose({ group: 'text', line: 2, word: { line: 2, word: 4 } });
		expect(view.tags.markedText).toBe('1750 den 14 Januarii');
		view.tags.tagAs(null);
		expect(tags(2)).toBeUndefined();
	});

	it('are those that were drawn over, in every line of them', () => {
		view.drawn = [
			{ line: 2, range: [17, Infinity] },
			{ line: 3, range: [0, 2] },
		];
		expect(view.tags.markedText).toBe('Januarii den');
		view.tags.tagAs('date');
		expect([tags(2), tags(3)]).toEqual([
			[{ kind: 'date', from: 4, to: 5 }],
			[{ kind: 'date', from: 0, to: 1 }],
		]);
	});

	it('are none where only a line is chosen, and are left alone while the page is read', () => {
		view.choose({ group: 'text', line: 2 });
		expect(view.tags.markedText).toBe('');
		view.choose({ group: 'text', line: 2, word: { line: 2, word: 0 } });
		state.pages = [page];
		view.tags.tagAs('date');
		expect(tags(2)).toBeUndefined();
	});
});

describe('what a model suggests to tag', () => {
	const tags = (line: number) => page.lines.find(({ id }) => id === line)!.tags;
	const maybe = () =>
		view.tags.suggested.map(({ line, tag }) => `${line} ${tag.kind} ${tag.from}-${tag.to}`);

	beforeEach(async () => {
		found.names = [
			{ line: 0, kind: 'place', from: 0, to: 1 },
			{ line: 1, kind: 'date', from: 0, to: 5 },
			{ line: 2, kind: 'person', from: 1, to: 2 },
		];
		await suggestions.ask(page, ['person']);
	});

	it('is no tag until a person says so, and is then gone from the suggestions', () => {
		expect(maybe()).toEqual(['1 place 0-1', '2 date 0-5', '3 person 1-2']);
		expect(page.lines.some(({ tags }) => tags)).toBe(false);
		view.tags.toSuggestion(1);
		expect(view.tags.markedText).toBe('Anno 1750 den 14 Januarii');
		view.tags.decide('date');
		expect(tags(2)).toEqual([{ kind: 'date', from: 0, to: 5 }]);
		expect(maybe()).toEqual(['1 place 0-1', '3 person 1-2']);
		expect(view.tags.markedText).toBe('hustru');
		edits.undo(page);
		expect(maybe()).toHaveLength(3);
	});

	it('can be something else, or nothing', () => {
		view.tags.toSuggestion(0);
		view.tags.decide('person');
		expect(tags(1)).toEqual([{ kind: 'person', from: 0, to: 1 }]);
		view.tags.decide(null);
		expect([tags(2), maybe()]).toEqual([undefined, ['3 person 1-2']]);
		expect(view.tags.decide(null)).toBeNull();
		expect([maybe(), suggestions.of(page)]).toEqual([[], 'done']);
	});

	it('is accepted all at once, and taken back so', () => {
		view.tags.acceptAll();
		expect([tags(1), tags(2), tags(3)].every((all) => all?.length === 1)).toBe(true);
		expect(maybe()).toEqual([]);
		edits.undo(page);
		expect(maybe()).toHaveLength(3);
	});

	it('holds no longer for a line that is corrected, or a word that is tagged by hand', () => {
		edits.write(page, page.lines[1], 'Anno 1751');
		view.choose({ group: 'text', line: 3, word: { line: 3, word: 1 } });
		edits.tag(page, page.lines[2], [1, 2], 'ship');
		expect(maybe()).toEqual(['1 place 0-1']);
	});

	it('is what there was before where the model fails', async () => {
		found.names = 'broken';
		await suggestions.ask(page, ['person']);
		expect([maybe().length, suggestions.of(page)]).toEqual([3, 'broken']);
	});
});

describe('lines that are sorted', () => {
	const order = () => view.order.map(({ line }) => line);
	/** Another line in the region of the text, surer than the second and less sure than the first. */
	beforeEach(() => {
		page.lines.push(line(5, 'och barnen', 0.7));
		page.groups[1].lineIds.push(5);
	});

	it('are so within their region: the regions stay where they are', () => {
		expect(order()).toEqual([1, 2, 3, 5, 4]);
		view.sort = 'up';
		expect(shown()).toEqual([
			[1, [1]],
			[2, [3, 5, 2]],
			[3, [4]],
		]);
		view.sort = 'down';
		expect(order()).toEqual([1, 2, 5, 3, 4]);
		view.sort = null;
		expect(order()).toEqual([1, 2, 3, 5, 4]);
	});

	it('are never the rows of a table', () => {
		for (const [i, text] of ['Namn\tSumma', 'Anna\t3', 'Olof\t7'].entries())
			Object.assign(
				page.lines.find(({ id }) => id === [2, 3, 5][i])!,
				{ text },
			);
		view.sort = 'up';
		expect(view.tables.has('text')).toBe(true);
		expect(order()).toEqual([1, 2, 3, 5, 4]);
		expect(view.canSort).toBe(false);
	});

	it('stay where they are while one is corrected, and are gone through as they stand', () => {
		view.sort = 'up';
		expect(order()).toEqual([1, 3, 5, 2, 4]);
		view.choose({ group: 'text', line: 3 });
		view.keep(3, 'den hustru som dem');
		expect(order()).toEqual([1, 3, 5, 2, 4]);
		expect(view.stepLine(1)?.line).toBe(5);
		// Sorted once more, it is one that is certain now.
		view.sort = 'down';
		expect(order()).toEqual([1, 3, 2, 5, 4]);
	});

	it('have what is searched for in their own order', () => {
		view.sort = 'up';
		view.query = 'den';
		expect(order()).toEqual([3, 2]);
		expect(view.finds.map(({ line }) => line)).toEqual([3, 3, 2]);
	});

	it('are as they are read where the text is formatted, and where nothing is known', () => {
		view.sort = 'up';
		look.textAs = 'text';
		expect(order()).toEqual([1, 2, 3, 5, 4]);
		look.textAs = 'lines';
		expect(order()).toEqual([1, 3, 5, 2, 4]);
		for (const line of page.lines) line.confidence = 0;
		expect(order()).toEqual([1, 2, 3, 5, 4]);
	});
});

describe('what is being written when the reading of the page goes on', () => {
	/** The lines are gone from the page, and the one that somebody writes in with them. */
	const begin = () => {
		library.hold(page);
		Object.assign(page, { lines: [], groups: [] });
	};
	const former = () => library.formerOf(page)?.lines.map(({ text }) => text);

	it('is taken into the text that the page had', () => {
		begin();
		expect(view.keep(3, 'den hustru som dog', true)).toBe(true);
		expect(former()).toContain('den hustru som dog');
		expect(view.keep(3, 'den hustru som dog', true)).toBe(false);
		expect(view.keep(99, 'of no line')).toBe(false);
	});

	it('is taken into the cell of a table, too', () => {
		page.lines = [line(1, 'a\tb'), line(2, 'c\td')];
		page.groups = [block('table', 'Table', [1, 2])];
		begin();
		expect(view.cells.writeCell({ line: 2, cell: 1 }, 'D', true)).toBe(true);
		expect(former()).toEqual(['a\tb', 'c\tD']);
	});
});
