import { flushSync } from 'svelte';
import { beforeEach, expect, it, vi } from 'vitest';
import { edits } from '#lib/library/edits.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument, Line } from '#lib/types.ts';
import { tellChange } from './change-notice.svelte.ts';

interface Notice {
	action: { onClick: () => void };
	description?: string;
	duration?: number;
}
const { toast } = vi.hoisted(() => ({
	toast: Object.assign(
		vi.fn((_what: string, _with: Notice) => {}),
		{ dismiss: vi.fn(), warning: vi.fn((_what: string, _with: Notice) => {}) },
	),
}));
vi.mock('@ui-kit/core/toast', () => ({ toast }));

const line = (id: number): Line => ({
	id,
	text: `line ${id}`,
	bbox: { x: 0, y: 100 * id, w: 900, h: 50, confidence: 1 },
	confidence: 1,
	complete: true,
});

let page: ImageDocument;
/** The text of its lines, by their ids. */
const texts = () => Object.fromEntries(page.lines.map(({ id, text }) => [id, text]));

/** Take a line away, and say so. */
const remove = (id: number): void => {
	edits.removeLine(
		page,
		page.lines.find((line) => line.id === id)!,
	);
	tellChange(page, `Line ${id} is removed`);
	flushSync();
};
/** Whether the notice goes with this. */
const goes = (change: () => void): boolean => {
	toast.dismiss.mockClear();
	change();
	flushSync();
	return toast.dismiss.mock.calls.length > 0;
};

beforeEach(() => {
	library.remove('R1');
	const size = { width: 1000, height: 1000 };
	[page] = library.addArchive({ id: 'R1', title: 'Volume', pages: [{ number: 1, size }] }).pages;
	page.lines = [line(1), line(2)];
	page.groups = [{ id: 'group-1', name: 'Region 1', lineIds: [1, 2], collapsed: false }];
	vi.clearAllMocks();
});

it('says what was changed, with the way back', () => {
	remove(1);
	expect(toast.mock.calls[0][0]).toBe('Line 1 is removed');
	expect(texts()).toEqual({ 2: 'line 2' });
	expect(goes(() => toast.mock.calls[0][1].action.onClick())).toBe(true);
	expect(texts()).toEqual({ 1: 'line 1', 2: 'line 2' });
});

it('is a warning, and stays longer, where something came of it that one would not expect', () => {
	edits.removeLine(page, page.lines[0]);
	tellChange(page, 'The text is on the page', 'omslag.txt fits no page.');
	flushSync();
	expect(toast).not.toHaveBeenCalled();
	const [what, about] = toast.warning.mock.calls[0];
	expect([what, about.description]).toEqual([
		'The text is on the page',
		'omslag.txt fits no page.',
	]);
	expect(about.duration).toBeGreaterThan(4000);
	expect(goes(() => about.action.onClick())).toBe(true);
	expect(texts()).toEqual({ 1: 'line 1', 2: 'line 2' });
});

it('goes when the change is taken back in another way, or is no longer the last one', () => {
	remove(1);
	expect(goes(() => edits.undo(page))).toBe(true);
	remove(1);
	expect(goes(() => edits.write(page, page.lines[0], 'corrected'))).toBe(true);
});

it('stays when a new one takes its place', () => {
	remove(1);
	expect(goes(() => remove(2))).toBe(false);
});

it('takes back no change but its own', () => {
	edits.write(page, page.lines[1], 'corrected');
	remove(1);
	const { onClick } = toast.mock.calls[0][1].action;
	onClick();
	onClick();
	expect(texts()).toEqual({ 1: 'line 1', 2: 'corrected' });
});
