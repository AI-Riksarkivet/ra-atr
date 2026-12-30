import { flushSync } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { edits } from '#lib/library/edits.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import { tellTogether } from './replace-notice.svelte.ts';

interface Notice {
	action?: { onClick: () => void };
	description?: string;
}
const { toast } = vi.hoisted(() => ({
	toast: Object.assign(
		vi.fn((_what: string, _with: Notice) => {}),
		{ dismiss: vi.fn(), warning: vi.fn((_what: string, _with: Notice) => {}) },
	),
}));
vi.mock('@ui-kit/core/toast', () => ({ toast }));

let volume: Volume;
const texts = () => volume.pages.map(({ lines }) => lines[0].text);
const replace = (from: string, by: string): void => {
	edits.replace(
		'R1',
		volume.pages.map((page) => ({
			page,
			line: 1,
			text: from,
			changes: [{ range: [0, from.length] as const, by }],
		})),
	);
	flushSync();
};

beforeEach(() => {
	library.remove('R1');
	const size = { width: 1000, height: 1000 };
	const pages = [1, 2].map((number) => ({ number, size }));
	volume = library.addArchive({ id: 'R1', title: 'Volume', pages });
	for (const page of volume.pages) {
		const bbox = { x: 0, y: 0, w: 900, h: 50, confidence: 1 };
		page.lines = [{ id: 1, text: 'zing', bbox, confidence: 1, complete: true }];
		page.groups = [{ id: 'group-1', name: 'Region 1', lineIds: [1], collapsed: false }];
	}
	vi.clearAllMocks();
	edits.ontogether = tellTogether;
});
afterEach(() => {
	edits.ontogether = null;
});

it('says how much was replaced, with the way back from all of it', () => {
	replace('zing', 'zink');
	const [what, { action }] = toast.mock.calls[0];
	expect(what).toBe('Replaced in 2 places on 2 pages');
	const focus = vi.fn();
	vi.stubGlobal('document', { querySelector: () => ({ focus }) });
	action!.onClick();
	vi.unstubAllGlobals();
	expect(focus).toHaveBeenCalled();
	expect(texts()).toEqual(['zing', 'zing']);
	expect(toast.mock.calls[1][0]).toBe('Taken back in 2 places on 2 pages');
	expect(toast.mock.calls[1][1].action).toBeUndefined();
});

it('goes once there is nothing left to take back, and not before', () => {
	replace('zing', 'zink');
	edits.write(volume.pages[0], volume.pages[0].lines[0], 'zink i dag');
	flushSync();
	expect(toast.dismiss).not.toHaveBeenCalled();
	edits.write(volume.pages[1], volume.pages[1].lines[0], 'zink i går');
	flushSync();
	expect(toast.dismiss).toHaveBeenCalled();
});

it('is a warning where a page was changed since, and where nothing could be replaced', () => {
	replace('zing', 'zink');
	edits.write(volume.pages[0], volume.pages[0].lines[0], 'zink i dag');
	edits.undo(volume.pages[1]);
	expect(texts()).toEqual(['zink i dag', 'zing']);
	expect(toast.warning.mock.calls[0][0]).toBe('Taken back in 1 place on 1 page');
	expect(toast.warning.mock.calls[0][1].description).toMatch(/^On 1 page something else/);
	replace('something else', 'zink');
	const [what, { action, description }] = toast.warning.mock.calls[1];
	expect([what, action]).toEqual(['Nothing was replaced', undefined]);
	expect(description).toMatch(/^2 places were left as they are/);
});

it('says how many scans were changed, and how many were left', () => {
	const [first] = volume.pages;
	edits.arrangeAll('R1', new Map([[first, []]]), 2);
	const [what, { description }] = toast.warning.mock.calls[0];
	expect(what).toBe('1 scan is changed');
	expect(description).toMatch(/^1 was left alone/);
});
