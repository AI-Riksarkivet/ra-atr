// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageFocus } from '@ra-atr/page-viewer';
import { isChecked } from '#lib/engine/page-status.ts';
import { setLocale } from '#lib/i18n.svelte.ts';
import { contentOf } from '#lib/library/content.ts';
import { edits } from '#lib/library/edits.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument, Line } from '#lib/types.ts';

interface Notice {
	description?: string;
	action?: { label: string; onClick: () => void };
}
const { goto, reading, toast } = vi.hoisted(() => ({
	goto: vi.fn(async (_path: string) => {}),
	/** The pages that are read now. */
	reading: {
		pages: [] as unknown[],
		resultOf(page: unknown): string | null {
			return this.pages.includes(page) ? null : 'read';
		},
	},
	toast: Object.assign(
		vi.fn((_what: string, _with: Notice) => {}),
		{ dismiss: vi.fn() },
	),
}));
vi.mock('$app/navigation', () => ({ goto }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('#lib/engine/reading.svelte.ts', () => ({ reading }));
vi.mock('@ui-kit/core/toast', () => ({ toast }));
vi.mock('#lib/engine/outcome.svelte.ts', () => ({
	outcomeOf: (page: ImageDocument) =>
		isChecked(page) ? 'checked' : page.lines.length > 0 ? 'read' : 'unread',
}));

const { arrive, checkOn } = await import('./check-on.ts');
const { comparing } = await import('./comparing.svelte.ts');
const { look } = await import('./look.svelte.ts');
const { leaveGallery } = await import('./round.ts');
const { ALL_TEXT } = await import('./text-filter.ts');
const { TextView } = await import('./text-view.svelte.ts');

const SURE = 0.99;
const UNSURE = 0.5;

/** A volume whose pages have lines that the model was so sure of; a page without any is not read. */
function volumeOf(...pages: number[][]): ImageDocument[] {
	const size = { width: 1000, height: 1000 };
	const made = library.addArchive({
		id: 'R1',
		title: 'Volume',
		pages: pages.map((_, i) => ({ number: i + 1, size })),
	}).pages;
	for (const [i, sure] of pages.entries()) {
		made[i].lines = sure.map((confidence, at): Line => {
			const bbox = { x: 0, y: 100 * at, w: 900, h: 50, confidence: 1 };
			return { id: at + 1, text: `line ${at + 1}`, bbox, confidence, complete: true };
		});
		made[i].lineCounter = sure.length + 1;
		const lineIds = made[i].lines.map(({ id }) => id);
		if (sure.length === 0) continue;
		made[i].groups = [{ id: 'one', name: 'Text', blockClass: 'Text', lineIds, collapsed: false }];
	}
	return made;
}

const open = (page: ImageDocument, query = '') => {
	const view = new TextView(page, new PageFocus(), query);
	arrive(view);
	return view;
};
/** The key is pressed so many times. */
function press(view: InstanceType<typeof TextView>, times = 1): void {
	for (let i = 0; i < times; i++) checkOn(view);
}
/** The last notice: what it says, and what stands below. */
const said = () => {
	const [what, { description }] = toast.mock.lastCall!;
	return [what, description];
};
const DONE = 'No unsure line is left on this page';

beforeEach(() => {
	setLocale('en');
	library.remove('R1');
	look.only = ALL_TEXT;
	reading.pages = [];
	vi.clearAllMocks();
	vi.spyOn(library, 'picture').mockResolvedValue(null);
});

it('says that a page is done, and which page has the next unsure line', () => {
	const [page] = volumeOf([UNSURE, SURE], [SURE], [SURE, UNSURE, UNSURE]);
	const view = open(page);
	press(view);
	expect(toast).not.toHaveBeenCalled();
	press(view);
	expect(said()).toEqual([DONE, 'Press K again to go on to page 3, where 2 lines are unsure.']);
	expect([page.lines[0].checked, goto.mock.calls]).toEqual([true, []]);
});

it('names the side of an opening only where the other one is before the person', () => {
	const pages = volumeOf([UNSURE], [UNSURE], [UNSURE]);
	const scan = { width: 1000, height: 1000 };
	const half = { x: 0, y: 0, w: 500, h: 1000 };
	pages[1].part = { scan, rect: half, turn: 0, side: 'left' };
	pages[2].part = { scan, rect: { ...half, x: 500 }, turn: 0, side: 'right' };
	pages[2].pageNumber = 2;
	press(open(pages[0]), 2);
	expect(said()[1]).toBe('Press K again to go on to page 2, where 1 line is unsure.');
	press(open(pages[1]), 2);
	expect(said()[1]).toBe('Press K again to go on to page 2 right, where 1 line is unsure.');
});

it('has the picture of that page fetched meanwhile', () => {
	const pages = volumeOf([UNSURE], [SURE], [UNSURE]);
	press(open(pages[0]), 2);
	expect(library.picture).toHaveBeenCalledExactlyOnceWith(pages[2]);
});

it('leads there when it is pressed again, to the first of them', () => {
	const pages = volumeOf([UNSURE], [SURE], [SURE, UNSURE, UNSURE]);
	press(open(pages[0]), 3);
	expect(goto.mock.lastCall![0]).toBe('/viewer?volume=R1&page=3');
	const there = open(pages[2]);
	expect(there.focus.chosenLine).toBe(2);
	// Nothing on it has been taken as right by going there.
	expect(pages[2].lines.some(({ checked }) => checked)).toBe(false);
});

it('goes on in the order of the gallery that the page was opened from, and then to the rest', () => {
	const pages = volumeOf([UNSURE], [UNSURE], [SURE], [UNSURE]);
	leaveGallery(library.volumeOf(pages[0])!, [pages[3], pages[0], pages[2]]);
	press(open(pages[3]), 3);
	expect(goto.mock.lastCall![0]).toBe('/viewer?volume=R1&page=1');
	// Of those from the gallery none has one any more.
	press(open(pages[0]), 3);
	expect(goto.mock.lastCall![0]).toBe('/viewer?volume=R1&page=2');
	expect(open(pages[1]).focus.chosenLine).toBe(1);
});

it('chooses nothing on a page that the person goes to by themselves', () => {
	const pages = volumeOf([UNSURE], [UNSURE], [UNSURE]);
	expect(open(pages[1]).focus.chosenLine).toBeNull();
	press(open(pages[0]), 3);
	// They have turned to the third one meanwhile, and come to the second later.
	expect(open(pages[2]).focus.chosenLine).toBeNull();
	expect(open(pages[1]).focus.chosenLine).toBeNull();
});

it('leaves no page without a word, also where that had no unsure line from the beginning', () => {
	const pages = volumeOf([SURE], [UNSURE]);
	const view = open(pages[0]);
	press(view);
	expect(said()).toEqual([DONE, 'Press K again to go on to page 2, where 1 line is unsure.']);
	expect(goto).not.toHaveBeenCalled();
	press(view);
	expect(goto).toHaveBeenCalledOnce();
});

it('goes round from the last page to the first', () => {
	const pages = volumeOf([UNSURE], [SURE], [UNSURE]);
	press(open(pages[2]), 2);
	expect(said()[1]).toBe('Press K again to go on to page 1, where 1 line is unsure.');
});

it('says when the volume has none left, and that there can be more on what is not read', () => {
	const pages = volumeOf([UNSURE], [SURE], [], []);
	const view = open(pages[0]);
	press(view, 2);
	const NONE = 'No unsure line is left in this volume';
	expect(said()).toEqual([NONE, '2 pages are not read yet, so there can be more.']);
	press(view);
	expect(goto).not.toHaveBeenCalled();
	for (const page of pages.slice(2)) page.lines = pages[1].lines;
	press(view);
	expect(said()).toEqual([NONE, undefined]);
});

it('says so on a page that is not read as well, but nothing of a volume that is not read at all', () => {
	press(open(volumeOf([SURE], [], [])[1]));
	const MORE = '2 pages are not read yet, so there can be more.';
	expect(said()).toEqual(['No unsure line is left in this volume', MORE]);
	library.remove('R1');
	press(open(volumeOf([], [])[0]));
	expect(said()).toEqual(['The page is not read', undefined]);
});

it('says of a volume with one page only that the page is done', () => {
	const [page] = volumeOf([UNSURE]);
	press(open(page), 2);
	expect(said()).toEqual([DONE, undefined]);
});

/** On the page: a header beside its text, whose line the model was unsure of too. */
function addHeader(page: ImageDocument): void {
	const bbox = { x: 0, y: 900, w: 900, h: 50, confidence: 1 };
	page.lines.push({ id: 90, text: 'header', bbox, confidence: UNSURE, complete: true });
	const group = { id: 'header', name: 'Page header', blockClass: 'Page-header', lineIds: [90] };
	page.groups.push({ ...group, collapsed: false });
}
const HIDDEN = 'None of the lines shown is unsure';

it('says what a search leaves out on the page, and goes on without it', () => {
	const pages = volumeOf([UNSURE], [UNSURE]);
	addHeader(pages[0]);
	addHeader(pages[1]);
	const view = open(pages[0], 'line');
	press(view, 2);
	expect(said()).toEqual([HIDDEN, 'Press K again to go on to page 2, where 2 lines are unsure.']);
	pages[0].lines[1].checked = true;
	press(view);
	expect(goto).toHaveBeenCalledOnce();
});

it('goes by the filter, which stays on from page to page', () => {
	const pages = volumeOf([UNSURE], [], [UNSURE, UNSURE]);
	addHeader(pages[1]);
	addHeader(pages[2]);
	look.only = { ...ALL_TEXT, kinds: ['text'], states: ['unsure'] };
	press(open(pages[0]), 2);
	expect(said()).toEqual([DONE, 'Press K again to go on to page 3, where 2 lines are unsure.']);
});

it('says what the filter leaves out, here and on other pages', () => {
	const pages = volumeOf([UNSURE], []);
	for (const page of pages) addHeader(page);
	look.only = { ...ALL_TEXT, kinds: ['text'] };
	const view = open(pages[0]);
	press(view, 2);
	const ELSEWHERE = 'The filter hides unsure lines on other pages.';
	expect(said()).toEqual([HIDDEN, ELSEWHERE]);
	pages[0].lines[1].checked = true;
	press(view);
	expect(said()).toEqual([DONE, ELSEWHERE]);
	pages[1].lines[0].checked = true;
	press(view);
	expect(said()).toEqual(['No unsure line is left in this volume', undefined]);
	expect(goto).not.toHaveBeenCalled();
});

describe('beside another text', () => {
	/** Give the page a text that has something else for that line, and compare them. */
	function compare(page: ImageDocument, line: number): void {
		// Lines that are not mistaken for each other.
		const TEXTS = ['Kära Syster', 'och Svåger', 'jag mår', 'ganska väl'];
		for (const [i, each] of page.lines.entries()) each.text = TEXTS[i]!;
		const text = contentOf(page);
		text.lines[line - 1].text = 'something else';
		comparing.with(page, library.putVersion(page, text)!);
	}
	/** Open it as the app does. */
	const openBeside = async (page: ImageDocument) => {
		const view = open(page);
		await view.compareWith(comparing.otherOf(page));
		return view;
	};
	beforeEach(() => () => comparing.end());

	it('goes through what differs, and offers no page as right with unsure lines that are folded away', async () => {
		const [page] = volumeOf([UNSURE, SURE, SURE, UNSURE], [UNSURE]);
		compare(page, 1);
		const view = await openBeside(page);
		press(view, 2);
		expect(said()).toEqual([HIDDEN, 'Press K again to go on to page 2, where 1 line is unsure.']);
		expect(toast.mock.lastCall![1].action).toBeUndefined();
		expect(page.lines.map(({ checked }) => checked)).toEqual([
			true,
			undefined,
			undefined,
			undefined,
		]);
	});

	it('goes on beside it where the next page has another text too, and else by its lines', async () => {
		const pages = volumeOf([UNSURE], [SURE, UNSURE], [UNSURE]);
		compare(pages[1], 2);
		compare(pages[0], 1);
		press(await openBeside(pages[0]), 3);
		const second = await openBeside(pages[1]);
		expect([comparing.isOn, second.focus.chosenLine]).toEqual([true, 2]);
		expect(second.compared).not.toBeNull();
		press(second, 3);
		const third = await openBeside(pages[2]);
		expect([comparing.isOn, third.focus.chosenLine]).toEqual([false, 1]);
	});
});

it('stays where a line is unsure again, and says anew when that is done', () => {
	const pages = volumeOf([UNSURE], [UNSURE]);
	const view = open(pages[0]);
	press(view, 2);
	edits.undo(pages[0]);
	toast.mockClear();
	press(view);
	expect([toast.mock.calls.length, goto.mock.calls.length]).toEqual([1, 0]);
});

it('does not lead to a page that is being read, but says that it is', () => {
	const pages = volumeOf([UNSURE], [UNSURE], [UNSURE]);
	reading.pages = [pages[1]];
	const view = open(pages[0]);
	press(view, 2);
	expect(said()[1]).toBe('Press K again to go on to page 3, where 1 line is unsure.');
	pages[2].lines[0].checked = true;
	press(view);
	expect(said()[1]).toBe('1 page is not read yet, so there can be more.');
});

it('leads on from a page whose text says nothing of how sure the model was, or that has none', () => {
	const pages = volumeOf([0], [], [UNSURE]);
	const NEXT = 'Press K again to go on to page 3, where 1 line is unsure.';
	press(open(pages[0]));
	expect(said()).toEqual([expect.stringContaining('does not say how sure each line is'), NEXT]);
	press(open(pages[1]));
	expect(said()).toEqual(['The page is not read', NEXT]);
});

it('takes back what it said of a page once another one is open', () => {
	const pages = volumeOf([UNSURE], [UNSURE]);
	press(open(pages[0]), 2);
	toast.dismiss.mockClear();
	open(pages[1]);
	expect(toast.dismiss).toHaveBeenCalledOnce();
});

it('asks whether the page is right, until the person has said so', () => {
	const [page] = volumeOf([UNSURE, SURE]);
	const view = open(page);
	press(view, 2);
	const { action } = toast.mock.lastCall![1];
	expect(action?.label).toBe('Mark the page as checked');
	action?.onClick();
	expect(page.lines.every(({ checked }) => checked)).toBe(true);
	press(view);
	expect(toast.mock.lastCall![1].action).toBeUndefined();
});
