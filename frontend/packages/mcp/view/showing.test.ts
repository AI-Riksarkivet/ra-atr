import { describe, expect, it } from 'vitest';
import { byLines, opening } from '../src/reading.fixtures.ts';
import { pagesOf } from '../src/reading.ts';
import type { Reading, Wanted } from '../src/wire.ts';
import { showing, type Open } from './showing.ts';

const show = (wanted: Wanted, more: Partial<Open> = {}, reading: Reading = opening) => {
	const next = showing(wanted, {
		reading,
		pages: pagesOf(reading),
		page: 0,
		marks: ['regions'],
		...more,
	});
	if (typeof next === 'string') throw new Error(next);
	return next;
};

describe('what the model wants shown', () => {
	it('is the whole page, where it wants nothing more', () => {
		expect(show({})).toEqual({
			page: 0,
			at: 'page',
			said: 'The whole of the left page of scan 10 is in view.',
		});
		expect(show({ side: 'right' })).toMatchObject({
			page: 1,
			at: 'page',
			said: 'The whole of the right page of scan 10 is in view.',
		});
		expect(show({}, {}, byLines).said).toBe('The whole of letter.jpg is in view.');
	});

	it('is a word or a passage: all are marked, and the first on the open page is gone to', () => {
		const next = show({ find: ['och', 'han ney', 'Nils'] });
		expect(next).toMatchObject({
			page: 0,
			query: 'och | han ney | Nils',
			at: { group: 'group-2', line: 1, word: { line: 1, word: 2 } },
		});
		expect(next.said.split('\n')).toEqual([
			'The first place on the left page of scan 10 is in view.',
			'Found: “och” in line 3 of the right page of scan 10; “han ney” in line 2 of the left page of scan 10.',
			expect.stringMatching(/^Not in the text as it was read: “Nils”\./),
		]);
	});

	it('is one place: a line that is named besides goes before the first find', () => {
		const next = show({ find: ['ney'], line: 1 });
		expect(next).toMatchObject({ query: 'ney', at: { line: 0 } });
		expect(next.said).not.toContain('first place');
		expect(next.said).toContain('Line 1 of the left page of scan 10 is in view');
		// And it is one of the page that is open, wherever the find is.
		const region = show({ find: ['och'], region: 1 });
		expect(region).toMatchObject({ page: 0, query: 'och', at: { group: 'group-1', line: null } });
		expect(region.said).not.toContain('first place');
	});

	it('is on the other page, where it does not stand on the open one', () => {
		// Of this line nobody knows the words.
		expect(show({ find: ['och'] })).toMatchObject({ page: 1, at: { line: 2, word: null } });
		expect(show({ find: ['an'] }, { page: 1 })).toMatchObject({ page: 1, at: { line: 2 } });
		expect(show({ find: ['ney'] }, { page: 1 })).toMatchObject({ page: 0, at: { line: 2 } });
	});

	it('is not gone to on another page than the one that was asked for', () => {
		const next = show({ find: ['och'], side: 'left' });
		expect(next).toMatchObject({ page: 0, query: 'och', at: null });
		expect(next.said).toBe('Found: “och” in line 3 of the right page of scan 10.');
		expect(show({ find: ['ney'], side: 'right' })).toMatchObject({ page: 1, at: 'page' });
		expect(show({ find: ['ney'], side: 'left' })).toMatchObject({ page: 0, at: { line: 2 } });
	});

	it('is marked no more', () => {
		const next = show({ find: [] });
		expect(next).toMatchObject({ query: '', at: null, said: 'Nothing is marked any more.' });
	});

	it('is a line or a region, by the number that the user sees', () => {
		expect(show({ line: 2 })).toMatchObject({
			at: { group: 'group-2', line: 1 },
			said: 'Line 2 of the left page of scan 10 is in view: Commendera,[?] swarade han',
		});
		expect(show({ line: 1, side: 'right' })).toMatchObject({
			page: 1,
			at: { group: 'group-2', line: 0 },
			said: 'Line 1 of the right page of scan 10 is in view: Rogh[?] | 12 t:r[?]',
		});
		expect(show({ region: 2, side: 'right' })).toMatchObject({
			page: 1,
			at: { group: 'group-2', line: null },
			said: 'Region 2 (Table) of the right page of scan 10 is in view.',
		});
	});

	it('is refused in words where there is none', () => {
		const refusal = (wanted: Wanted, reading = opening) =>
			showing(wanted, { reading, pages: pagesOf(reading), page: 0, marks: ['regions'] });
		expect(refusal({ line: 4 })).toBe('There is no line 4 on the left page of scan 10: it has 3.');
		expect(refusal({ region: 3 })).toMatch(/^There is no region 3 on .*: it has 2\.$/);
		expect(refusal({ side: 'left' }, byLines)).toMatch(
			/^This scan is not cut .*: letter\.jpg is all/,
		);
	});
});

describe('what is drawn', () => {
	it('is what this reading knows, over the regions', () => {
		expect(show({ draw: 'attention' })).toMatchObject({
			marks: ['regions', 'attention'],
			at: null,
		});
		expect(show({ draw: 'words' }).marks).toEqual(['regions', 'words']);
		expect(show({ draw: 'regions' }).marks).toEqual(['regions']);
		expect(show({ draw: 'nothing' })).toMatchObject({
			marks: [],
			said: 'Nothing is drawn over it now.',
		});
		const lines = show({ draw: 'lines' });
		expect(lines.marks).toBeUndefined();
		expect(lines.said).toMatch(/does not say where its lines are/);
		// Of the right page nothing is known but its regions.
		expect(show({ draw: 'attention', side: 'right' })).toMatchObject({ page: 1, at: 'page' });
		expect(show({ draw: 'attention', side: 'right' }).marks).toBeUndefined();
		expect(show({ draw: 'words', side: 'right' }).said).toMatch(/where its words are/);
		expect(show({ draw: 'lines' }, {}, byLines).marks).toEqual(['regions', 'lines']);
		expect(show({ draw: 'words' }, {}, byLines).marks).toEqual(['regions', 'words']);
	});

	it('has the colour that was asked for: what is marked, or else what is drawn', () => {
		const colour = '#ff0000';
		expect(show({ colour })).toMatchObject({
			at: null,
			colour: { of: 'areas', colour },
			said: 'The colour of its regions and lines is #ff0000 now.',
		});
		expect(show({ colour }, { marks: ['regions', 'lines'] }).colour?.of).toBe('areas');
		expect(show({ colour }, { marks: ['regions', 'words'] }).colour?.of).toBe('words');
		expect(show({ colour, draw: 'attention' }).colour?.of).toBe('words');
		expect(show({ colour, draw: 'regions' }, { marks: ['words'] }).colour?.of).toBe('areas');
		// A line or a region that is pointed out is marked too.
		expect(show({ colour, line: 1 }).colour?.of).toBe('words');
		expect(show({ colour, region: 1 }).colour?.of).toBe('words');
		expect(show({ colour: '#16A34A' }).colour?.colour).toBe('#16a34a');
		const marked = show({ colour, find: ['ney'] });
		expect(marked.colour?.of).toBe('words');
		expect(marked.said).toMatch(/what is marked is #ff0000 now\.$/);
	});
});
