import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf } from '@ra-atr/document';
import type { TranscriptionGroup } from '#lib/api.ts';
import { hearNotes } from '#lib/log/note.fixtures.ts';
import type { ImageDocument, Rect } from '#lib/types.ts';
import { edits } from './edits.svelte.ts';
import { library, type Volume } from './library.svelte.ts';
import { serverCopy } from './server-copy.svelte.ts';

/** What the server has of the volume, in the scans' own pixels. */
const { kept, save } = vi.hoisted(() => {
	const kept = { groups: [] as unknown[] };
	const save = vi.fn(async (_id: string, _reference: string, groups: unknown[]) => {
		kept.groups = groups;
		return { lines_added: groups.length, contributor: '' };
	});
	return { kept, save };
});
vi.mock('#lib/api.ts', () => ({
	fetchTranscriptions: async () => kept.groups,
	saveTranscriptions: save,
}));

const size = { width: 2000, height: 1000 };

/** A volume of one scan, an opening that is cut into its two pages. */
function open(): Volume {
	const volume = library.addArchive({ id: 'R1', title: 'Volume', pages: [{ number: 7, size }] });
	const cut = partsOf({ as: 'pages', turn: 0, at: 0.5 }, size);
	edits.arrange(volume.pages[0], cut, false);
	return volume;
}

function write(page: ImageDocument, text: string, { x, y, w, h }: Rect, more = {}): void {
	const bbox = { x, y, w, h, confidence: 1 };
	page.lines = [{ id: 0, bbox, text, confidence: 0.9, complete: true, ...more }];
	page.groups = [
		{ id: 'group-1', name: 'text', lineIds: [0], collapsed: false, rect: { x: 0, y: 0, w, h } },
	];
	library.changed(page);
}

const place = { x: 100, y: 200, w: 300, h: 40 };

beforeEach(() => {
	vi.useFakeTimers();
	library.remove('R1');
	kept.groups = [];
	save.mockClear();
	serverCopy.start();
});
afterEach(() => vi.useRealTimers());

it('the copy has the lines of a page that a person has written a region on, but for that one', async () => {
	const [left] = open().pages;
	write(left, 'read line by line', place);
	edits.addRegion(left, { x: 0, y: 500, w: 100, h: 100 });
	await vi.advanceTimersByTimeAsync(5000);
	expect(save.mock.lastCall?.[2]).toMatchObject([{ lines: [{ text: 'read line by line' }] }]);
});

describe('the copy of an opening that was cut', () => {
	it('has every line where it stands on the scan, and comes back onto its page', async () => {
		const [left, right] = open().pages;
		write(left, 'on the left', place);
		write(right, 'on the right', place, { edited: true });
		await vi.advanceTimersByTimeAsync(5000);
		expect(save).toHaveBeenCalledOnce();
		expect(kept.groups as TranscriptionGroup[]).toMatchObject([
			{ page_number: 7, lines: [{ text: 'on the left', bbox: place, source: 'htr' }] },
			{
				page_number: 7,
				lines: [{ text: 'on the right', bbox: { ...place, x: 1100 }, source: 'human' }],
			},
		]);

		library.remove('R1');
		const again = open();
		await serverCopy.fill(again);
		expect(again.pages.map(({ lines }) => lines)).toMatchObject([
			[{ text: 'on the left', bbox: place }],
			[{ text: 'on the right', bbox: place, edited: true }],
		]);
	});

	it('is not laid over what has been read here, or is being read', async () => {
		const [left, right] = open().pages;
		write(left, 'on the server', place);
		await vi.advanceTimersByTimeAsync(5000);
		write(left, '', place);
		left.groups = [];
		left.lines = [];
		write(right, 'here', place);
		await serverCopy.fill(library.volume('R1')!);
		expect(left.lines).toEqual([]);
		expect(right.lines).toMatchObject([{ text: 'here' }]);
		[right.lines, right.groups] = [[], []];
		library.hold(right);
		await serverCopy.fill(library.volume('R1')!);
		expect(left.lines).toEqual([]);
		library.release(right);
		const keep = vi.spyOn(library, 'keep');
		await serverCopy.fill(library.volume('R1')!);
		expect(left.lines).toMatchObject([{ text: 'on the server' }]);
		// It is there at the next visit without the server, too.
		expect(keep).toHaveBeenCalledWith(left);
	});
});

it('says of a person’s words that they are certain, and gives the lines back in their order', async () => {
	const [left] = open().pages;
	const texts = ['written', 'found right', 'read'];
	write(left, '', place);
	left.lines = texts.map((text, id) => ({
		id,
		text,
		bbox: { ...place, confidence: 1 },
		confidence: 0.4,
		complete: true,
		...(id === 0 && { edited: true }),
		...(id === 1 && { checked: true }),
	}));
	// A block that nobody has drawn a box for, and whose second column stands higher than the first one ends.
	Object.assign(left.groups[0], { lineIds: [2, 0, 1], rect: undefined });
	library.changed(left);
	await vi.advanceTimersByTimeAsync(5000);
	const [{ lines }] = kept.groups as TranscriptionGroup[];
	expect(lines.map(({ text, confidence, source }) => [text, confidence, source])).toEqual([
		['read', 0.4, 'htr'],
		['written', 1, 'human'],
		['found right', 1, 'htr'],
	]);
	lines.reverse();
	library.remove('R1');
	const [again] = open().pages;
	await serverCopy.fill(library.volume('R1')!);
	expect(again.lines.map(({ text }) => text)).toEqual(['read', 'written', 'found right']);
	expect(again.groups[0].rect).toBeUndefined();
});

it('the same is not sent twice, and a block without places for its lines not at all', async () => {
	const [left, right] = open().pages;
	write(left, 'text', place);
	await vi.advanceTimersByTimeAsync(5000);
	library.changed(left);
	await vi.advanceTimersByTimeAsync(5000);
	expect(save).toHaveBeenCalledOnce();
	write(right, 'a block', place);
	right.groups[0].reader = true;
	await vi.advanceTimersByTimeAsync(5000);
	expect(save).toHaveBeenCalledOnce();
});

it('that cannot be made is said, and noted without what was to go there', async () => {
	const notes = hearNotes();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	const [left] = open().pages;
	write(left, 'on the left', place);
	save.mockRejectedValueOnce(new Error('Save failed: 500'));
	await vi.advanceTimersByTimeAsync(5000);
	expect(serverCopy.error).toBe('Save failed: 500');
	expect(notes).toMatchObject([
		{ level: 'warning', name: 'copy.send', fault: { message: 'Save failed: 500' } },
	]);
	expect(JSON.stringify(notes)).not.toMatch(/on the left|R1/);
});
