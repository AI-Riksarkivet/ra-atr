// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { PageFocus } from '@ra-atr/page-viewer';
import { isChecked } from '#lib/engine/page-status.ts';
import { setLocale } from '#lib/i18n.svelte.ts';
import { library } from '#lib/library/library.svelte.ts';
import type { ImageDocument, Line } from '#lib/types.ts';

interface Notice {
	action?: { label: string; onClick: () => void };
}
const { reading, toast } = vi.hoisted(() => ({
	reading: { pages: [] as unknown[], resultOf: () => 'read' },
	toast: Object.assign(
		vi.fn((_what: string, _with: Notice) => {}),
		{ dismiss: vi.fn() },
	),
}));
vi.mock('#lib/engine/reading.svelte.ts', () => ({ reading }));
vi.mock('@ui-kit/core/toast', () => ({ toast }));
vi.mock('#lib/engine/outcome.svelte.ts', () => ({
	outcomeOf: (page: ImageDocument) => (isChecked(page) ? 'checked' : 'read'),
}));

const { checkOn } = await import('./check-on.ts');
const { checkPage, mayCheck } = await import('./check-page.ts');
const { TextView } = await import('./text-view.svelte.ts');

const line = (id: number, confidence: number): Line => ({
	id,
	text: `line ${id}`,
	bbox: { x: 0, y: 100 * id, w: 900, h: 50, confidence: 1 },
	confidence,
	complete: true,
});

let page: ImageDocument;
const seen = () => page.lines.map(({ checked }) => !!checked);
/** The last notice, and what can be done there. */
const said = () => toast.mock.lastCall!;

beforeEach(() => {
	setLocale('en');
	library.remove('R1');
	const size = { width: 1000, height: 1000 };
	[page] = library.addArchive({ id: 'R1', title: 'Volume', pages: [{ number: 7, size }] }).pages;
	page.lines = [line(1, 0.5), line(2, 0.99)];
	page.groups = [{ id: 'group-1', name: 'Text', lineIds: [1, 2], collapsed: false }];
	vi.clearAllMocks();
	reading.pages = [];
});

it('all of a page is taken as right in one step, with the way back', () => {
	checkPage(page);
	expect(seen()).toEqual([true, true]);
	expect(said()[0]).toBe('Page 7 is marked as checked');
	said()[1].action?.onClick();
	expect(seen()).toEqual([false, false]);
});

it('who says it again hears that they have', () => {
	checkPage(page);
	checkPage(page);
	expect(said()[0]).toBe('You have checked this page');
});

it('not while the page is read, nor where something is missing', () => {
	reading.pages = [page];
	checkPage(page);
	reading.pages = [];
	page.lines[1].complete = false;
	checkPage(page);
	expect([mayCheck(page), seen(), toast.mock.calls]).toEqual([false, [false, false], []]);
});

it('whoever has seen to the last unsure line is asked whether the page is right', () => {
	const view = new TextView(page, new PageFocus());
	checkOn(view);
	expect(toast).not.toHaveBeenCalled();
	checkOn(view);
	expect(said()[0]).toBe('No unsure line is left on this page');
	expect(said()[1].action?.label).toBe('Mark the page as checked');
	said()[1].action?.onClick();
	expect(seen()).toEqual([true, true]);
	checkOn(view);
	expect(said()[1].action).toBeUndefined();
});
