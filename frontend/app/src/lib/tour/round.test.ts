/** The tour, on the letter as it comes with the app: what there is to do, and what counts as done. */
// @vitest-environment node
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageFocus } from '@ra-atr/page-viewer';
import { readingIn } from '#lib/library/examples.ts';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument } from '#lib/types.ts';
import { look } from '#lib/workspace/look.svelte.ts';
import { TextView } from '#lib/workspace/text-view.svelte.ts';
import { lineOf, Round, SOUGHT } from './round.svelte.ts';

vi.mock('#lib/engine/reading.svelte.ts', () => ({
	reading: { resultOf: () => 'read', pages: [] },
}));

const LETTER = readFileSync('static/examples/letter-1882.json', 'utf8');
/** The letter's second line: its first word was misread. */
const SECOND = 1;
const RIGHT = 'Älskade Syster samt Svåger';

let page: ImageDocument;
let view: TextView;
let round: Round;

/** Look at what the person has done, as the box does whenever something changes. */
const see = (isExporting = false): void => round.look(view, isExporting);
const now = () => [round.number, round.total, round.step, round.isDone];

function begin(): void {
	view = new TextView(page, new PageFocus());
	round = new Round(view);
	see();
}
/** Go on until there is this to do. */
function goTo(step: Round['step']): void {
	for (let i = 0; i < 9 && round.step !== step; i++) round.next(view);
	see();
}

beforeEach(() => {
	library.remove('R1');
	const size = { width: 1511, height: 2413 };
	[page] = library.addArchive({ id: 'R1', title: '', pages: [{ number: 1, size }] }).pages;
	Object.assign(page, readingIn(LETTER));
	begin();
});

it('leads from one step to the next, and each of them waits until the person has done it', () => {
	expect(now()).toEqual([1, 6, 'point', false]);
	view.focus.point({ group: page.groups[0].id, line: 4 });
	see();
	expect(now()).toEqual([1, 6, 'point', true]);

	round.next(view);
	see();
	expect(now()).toEqual([2, 6, 'correct', false]);
	view.save(SECOND, RIGHT, 0);
	see();
	expect(now()).toEqual([2, 6, 'correct', true]);

	round.next(view);
	see();
	expect(now()).toEqual([3, 6, 'unsure', false]);
	view.checkOn();
	see();
	expect(now()).toEqual([3, 6, 'unsure', true]);

	round.next(view);
	see();
	expect(now()).toEqual([4, 6, 'search', false]);
	view.query = SOUGHT;
	see();
	expect(now()).toEqual([4, 6, 'search', true]);

	round.next(view);
	see();
	expect(now()).toEqual([5, 6, 'look', false]);
	look.turn('words');
	see();
	expect(now()).toEqual([5, 6, 'look', true]);

	round.next(view);
	see();
	expect(now()).toEqual([6, 6, 'export', false]);
	// The window for that lies over everything: when it is closed, there is nothing left to do.
	see(true);
	expect(round.step).toBeNull();
});

it('can be gone through without doing any of it', () => {
	const steps = [round.step];
	for (let i = 0; i < 9 && round.step; i++) {
		round.next(view);
		steps.push(round.step);
	}
	expect(steps).toEqual(['point', 'correct', 'unsure', 'search', 'look', 'export', null]);
	expect(page.lines.some(({ edited, checked }) => edited || checked)).toBe(false);
});

it('begins with nothing chosen and nothing searched for', () => {
	view.stepLine(1);
	view.query = 'gåfvan';
	round = new Round(view);
	expect([view.focus.chosenLine, view.query]).toEqual([null, '']);
});

it('has nothing to do on a page without a text', () => {
	Object.assign(page, { lines: [], groups: [] });
	begin();
	expect(round.step).toBeNull();
});

describe('the text that is pointed at', () => {
	it('stays done when the pointer has gone on', () => {
		view.focus.point({ group: page.groups[0].id, line: 4 });
		see();
		view.focus.point(null);
		see();
		expect(round.isDone).toBe(true);
	});

	it('can be chosen with a key', () => {
		view.stepLine(1);
		see();
		expect(round.isDone).toBe(true);
	});
});

describe('the word that was misread', () => {
	beforeEach(() => goTo('correct'));

	it('is the one that the letter’s own hint is about, in its second line', () => {
		expect(lineOf(view)).toBe(SECOND);
		expect(view.places.get(SECOND)).toBe(2);
		expect(page.lines[SECOND].text).toMatch(/^Ålstrade /);
	});

	it('is not put right by a change elsewhere, nor by finding the line right', () => {
		view.save(4, 'att sända eder bref', 0);
		view.save(SECOND, page.lines[SECOND].text, 0);
		see();
		expect(round.isDone).toBe(false);
	});

	it('is left out where a person has put it right before', () => {
		page.lines[SECOND].text = RIGHT;
		begin();
		expect(round.total).toBe(5);
		round.next(view);
		expect([round.number, round.step]).toEqual([2, 'unsure']);
	});
});

describe('the lines that the model was unsure of', () => {
	it('are gone on to: the one that is chosen already does not count', () => {
		goTo('correct');
		view.goTo({ group: page.groups[0].id, line: SECOND });
		goTo('unsure');
		expect(round.isDone).toBe(false);
		view.checkOn();
		see();
		expect([view.focus.chosenLine, round.isDone]).toEqual([2, true]);
	});

	it('are done when the last of them was found right', () => {
		for (const { id } of page.lines) if (id !== SECOND) page.lines[id].checked = true;
		begin();
		goTo('correct');
		view.goTo({ group: page.groups[0].id, line: SECOND });
		goTo('unsure');
		expect(round.isDone).toBe(false);
		view.checkOn();
		see();
		expect(round.isDone).toBe(true);
	});

	it('are left out where none is left', () => {
		for (const line of page.lines) line.checked = true;
		begin();
		expect(round.total).toBe(5);
		goTo('correct');
		round.next(view);
		expect(round.step).toBe('search');
	});

	it('are left out, too, where the last one went with the word that was put right', () => {
		for (const { id } of page.lines) if (id !== SECOND) page.lines[id].checked = true;
		begin();
		goTo('correct');
		view.save(SECOND, RIGHT, 0);
		round.next(view);
		expect([round.number, round.total, round.step]).toEqual([4, 6, 'search']);
	});
});

describe('the search', () => {
	beforeEach(() => goTo('search'));

	it('is asked for with a word that stands on the letter more than once', () => {
		view.query = SOUGHT;
		expect(view.finds.length).toBeGreaterThan(2);
	});

	it('shows the places of the word and nothing else, whatever the person had before them', () => {
		const lines = () => view.blocks.flatMap((block) => block.lines.map(({ id }) => id));
		view = new TextView(page, new PageFocus());
		round = new Round(view);
		view.save(SECOND, RIGHT, 0);
		goTo('unsure');
		view.checkOn();
		goTo('search');
		view.query = SOUGHT;
		expect(lines()).toEqual([4, 6, 13, 14]);
	});

	it('has to find something', () => {
		view.query = 'elefant';
		see();
		expect(round.isDone).toBe(false);
		view.query = 'gåfvan';
		see();
		expect(round.isDone).toBe(true);
	});

	it('gives way to the whole text when the person goes on', () => {
		view.query = SOUGHT;
		see();
		round.next(view);
		expect(view.query).toBe('');
	});
});

it('the export counts where it is its turn, and not before', () => {
	see(true);
	expect([round.step, round.isDone]).toEqual(['point', false]);
});
