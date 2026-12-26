import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note } from './note.ts';
import { forgetVisits, keepVisit, keptVisits, lastBrokenOff, type Visit } from './visits.ts';

const kept = new Map<string, string>();
beforeEach(() => {
	kept.clear();
	vi.stubGlobal('localStorage', {
		getItem: (name: string) => kept.get(name) ?? null,
		setItem: (name: string, value: string) => kept.set(name, value),
		removeItem: (name: string) => kept.delete(name),
	});
});
afterEach(() => vi.unstubAllGlobals());

const note: Note = { at: 5, level: 'info', name: 'app.open', what: 'The app was opened' };
const visit = (id: string, from: number, more: Partial<Visit> = {}): Visit => ({
	id,
	from,
	notes: [note],
	...more,
});
const idsOf = (visits: readonly Visit[]) => visits.map(({ id }) => id);

describe('what a browser keeps of the log', () => {
	it('is there again with all that a note has', () => {
		const whole = visit('a', 1, {
			doing: { what: 'read', engine: 'Swemotron-HTR' },
			brokeOff: { what: 'load', engine: 'Swemotron-HTR' },
			notes: [
				{
					...note,
					level: 'error',
					facts: { engine: 'x', lines: 3 },
					took: 12,
					steps: { download: 7, session: 5 },
					fault: { type: 'TypeError', message: 'no', stack: 'at f' },
					times: 2,
				},
			],
		});
		keepVisit(whole);
		expect(keptVisits()).toEqual([whole]);
	});

	it('is of the last three visits, in their order, each in its own place', () => {
		// The window that was opened first is the last to write.
		keepVisit(visit('b', 2));
		keepVisit(visit('a', 1));
		expect(idsOf(keptVisits())).toEqual(['a', 'b']);
		keepVisit(visit('a', 1, { notes: [note, note] }));
		expect(keptVisits().map(({ notes }) => notes.length)).toEqual([2, 1]);
		keepVisit(visit('d', 4));
		keepVisit(visit('c', 3));
		expect(idsOf(keptVisits())).toEqual(['b', 'c', 'd']);
	});

	it.each([
		['{"no":"list"}'],
		['[{"id":"a","from":1}]'],
		['[{"id":"a","from":1,"notes":[{"at":1,"level":"loud","name":"a","what":"b"}]}]'],
		[
			'[{"id":"a","from":1,"notes":[{"at":1,"level":"info","name":"a","what":"b","facts":{"x":{}}}]}]',
		],
		['no JSON'],
	])('is nothing where something else stands in its place: %s', (what) => {
		kept.set('ra-atr-log', what);
		expect(keptVisits()).toEqual([]);
		keepVisit(visit('a', 1));
		expect(idsOf(keptVisits())).toEqual(['a']);
	});

	it('is gone when it is emptied', () => {
		keepVisit(visit('a', 1));
		forgetVisits();
		expect(kept.size).toBe(0);
	});
});

describe('a visit that broke off', () => {
	const doing = { what: 'read', engine: 'Swemotron-HTR' } as const;
	const query = vi.fn(async (): Promise<object> => ({ held: [] }));
	const locks = (held: string[]) => {
		query.mockClear().mockResolvedValue({ held: held.map((name) => ({ name })) });
		vi.stubGlobal('navigator', { locks: { query } });
	};

	it('was busy, and its window is gone: the last one of these', async () => {
		locks([]);
		const visits = [visit('a', 1, { doing }), visit('b', 2, { doing }), visit('c', 3)];
		expect(await lastBrokenOff(visits)).toBe(visits[1]);
	});

	it('is none where the window is still there', async () => {
		locks(['ra-atr-visit-b', 'another']);
		expect(await lastBrokenOff([visit('b', 2, { doing })])).toBeUndefined();
	});

	it('is none where nothing was going on: the browser is not even asked', async () => {
		locks([]);
		expect(await lastBrokenOff([visit('a', 1)])).toBeUndefined();
		expect(query).not.toHaveBeenCalled();
	});

	it('is not known where the browser does not say which windows are there', async () => {
		vi.stubGlobal('navigator', {});
		expect(await lastBrokenOff([visit('a', 1, { doing })])).toBeUndefined();
	});
});
