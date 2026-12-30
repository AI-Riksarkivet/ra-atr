import { flushSync } from 'svelte';
import { beforeEach, expect, it, vi } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';

vi.mock('#lib/scans/scans.svelte.ts', () => ({
	scans: {
		leftOutAs: ({ finding }: ImageDocument) =>
			finding?.kind === 'card' ? 'cover' : finding?.empty?.[0] ? 'empty' : null,
	},
}));

const lookedAt: object[] = [];
vi.mock('./page-status.ts', async (original) => {
	const real = await original<typeof import('./page-status.ts')>();
	const standingOf: typeof real.standingOf = (page) => {
		lookedAt.push(page);
		return real.standingOf(page);
	};
	return { ...real, standingOf };
});

const { library } = await import('#lib/library/library.svelte.ts');
const { isLeft, outcomeOf } = await import('./outcome.svelte.ts');

const line = { id: 1, text: 'a', bbox: { x: 0, y: 0, w: 1, h: 1 }, confidence: 1, complete: true };
const group = { id: 'group-1', name: '', lineIds: [1], collapsed: false };

let pages: ImageDocument[];
beforeEach(() => {
	const numbers = [1, 2].map((number) => ({ number }));
	library.remove('R1');
	({ pages } = library.addArchive({ id: 'R1', title: '', pages: numbers }));
});

/** See what these say, each time that it changes, until the effect is stopped. */
function watch(what: () => unknown): { said: unknown[]; stop: () => void } {
	const said: unknown[] = [];
	const stop = $effect.root(() => {
		$effect(() => void said.push(what()));
	});
	flushSync();
	return { said, stop };
}

it('a cover or an empty page is left out, unless it is picked', () => {
	const [page] = pages;
	expect([outcomeOf(page), isLeft(page), isLeft(page, true)]).toEqual(['unread', true, true]);
	page.finding = { kind: 'card', opening: 0, fold: 0.5, turns: [0] };
	expect([outcomeOf(page), isLeft(page), isLeft(page, true)]).toEqual(['cover', false, true]);
	page.finding = { kind: 'one', opening: 0, fold: 0.5, turns: [0], empty: [true] };
	expect([outcomeOf(page), isLeft(page), isLeft(page, true)]).toEqual(['empty', false, true]);
	Object.assign(page, { groups: [group], lines: [line] });
	expect([outcomeOf(page), isLeft(page), isLeft(page, true)]).toEqual(['read', false, false]);
});

it('a page that has no picture is not read, picked or not, and keeps what is on it', () => {
	const [page, other] = pages;
	const hasNone = vi.spyOn(library, 'hasNoPicture').mockImplementation((each) => each === page);
	page.finding = { kind: 'card', opening: 0, fold: 0.5, turns: [0] };
	expect([outcomeOf(page), isLeft(page), isLeft(page, true)]).toEqual(['noPicture', false, false]);
	expect([outcomeOf(other), isLeft(other)]).toEqual(['unread', true]);
	page.failure = { detail: 'It is not a picture.' };
	expect(outcomeOf(page)).toBe('noPicture');
	Object.assign(page, {
		failure: undefined,
		groups: [group],
		lines: [{ ...line, complete: false }],
	});
	expect([outcomeOf(page), isLeft(page)]).toEqual(['partly', false]);
	hasNone.mockRestore();
	expect(isLeft(page)).toBe(true);
});

it('a page is checked once a person has seen to each of its lines, and is not read again', () => {
	const [page] = pages;
	Object.assign(page, { groups: [group], lines: [line, { ...line, id: 2, edited: true }] });
	expect(outcomeOf(page)).toBe('read');
	page.lines[0].checked = true;
	expect([outcomeOf(page), isLeft(page)]).toEqual(['checked', false]);
});

it('is worked out anew when the page changes, and for no other page', () => {
	const [first, second] = pages;
	const { said, stop } = watch(() => pages.map(outcomeOf).join(' '));
	lookedAt.length = 0;
	Object.assign(first, { groups: [group], lines: [line] });
	flushSync();
	first.lines[0].complete = false;
	flushSync();
	expect(said).toEqual(['unread unread', 'read unread', 'partly unread']);
	expect(lookedAt).toContain(first);
	expect(lookedAt).not.toContain(second);
	stop();
});

it('goes on when the one that was the first to ask is gone', () => {
	const [page] = pages;
	const first = watch(() => outcomeOf(page));
	first.stop();
	const second = watch(() => outcomeOf(page));
	Object.assign(page, { groups: [group], lines: [line] });
	flushSync();
	expect(second.said).toEqual(['unread', 'read']);
	expect(outcomeOf(page)).toBe('read');
	second.stop();
});
