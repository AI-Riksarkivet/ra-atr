import { describe, expect, it } from 'vitest';
import type { OwnPrompt } from '@ra-atr/reading';
import type { ImageDocument, PageRead } from '#lib/types.ts';
import { notesOn } from './read-notes.ts';

type About = Parameters<typeof notesOn>[1];

const rect = { x: 0, y: 0, w: 100, h: 100 };
const page = (its: Partial<ImageDocument> = {}) =>
	({ id: 'R1/1', groups: [], lines: [], ...its }) as unknown as ImageDocument;
const read = (its: Partial<PageRead>): PageRead => ({
	id: 'read-1',
	rect,
	whole: true,
	status: 'done',
	groupIds: [],
	...its,
});
const kinds = (of: ImageDocument, about: Partial<About> = {}) =>
	notesOn(of, { status: 'read', phase: 'ready', ...about }).map(({ kind }) => kind);

const full = { trouble: 'memory', detail: 'out of memory' } as const;
const odd = { detail: 'no such picture' };

describe('what there is to say of a page', () => {
	it('is nothing where all went well, and before anything was read', () => {
		expect(kinds(page({ reads: [read({})] }))).toEqual([]);
		expect(kinds(page(), { status: 'unread', phase: 'off' })).toEqual([]);
	});

	it('is how the engine does, where it is loaded for this page', () => {
		const loading = { phase: 'loading' } as const;
		expect(kinds(page(), { ...loading, status: 'waiting' })).toEqual(['engine']);
		expect(kinds(page(), { ...loading, status: 'read' })).toEqual([]);
	});

	it('is that the boxes seem to lie beside the writing, until a person has moved one', () => {
		const reads = [read({ astray: true })];
		const group = {
			id: 'g',
			lineIds: [],
			rect,
			readId: 'read-1',
		} as unknown as ImageDocument['groups'][0];
		expect(kinds(page({ groups: [group], reads }))).toEqual(['astray']);
		expect(kinds(page({ groups: [{ ...group, reshaped: true }], reads }))).toEqual([]);
	});

	it('is that a server is away, where the page waits for it, and not that it failed before', () => {
		const away = { phase: 'away' } as const;
		const gone = page({ failure: { trouble: 'unreachable', detail: '' } });
		expect(kinds(gone, { ...away, status: 'waiting' })).toEqual(['engine']);
		expect(kinds(page(), { ...away, status: 'read' })).toEqual([]);
	});

	it('is that the archive gives no pictures, where the page waits for its own', () => {
		const picturesAway = true;
		expect(kinds(page(), { status: 'waiting', picturesAway })).toEqual(['pictures']);
		expect(kinds(page(), { status: 'read', picturesAway })).toEqual([]);
		// What reads comes first: with that away the picture is of no use.
		const both = { phase: 'away', picturesAway } as const;
		expect(kinds(page(), { ...both, status: 'waiting' })).toEqual(['engine']);
	});

	it('is what the engine asks, and that it cannot be started, whatever page is open', () => {
		expect(kinds(page(), { phase: 'asking' })).toEqual(['engine']);
		expect(kinds(page(), { phase: 'failed' })).toEqual(['engine']);
	});

	it('is that it waits for its turn, and not what came of the reading before', () => {
		const failed = page({ reads: [read({ status: 'error', failure: odd })] });
		expect(kinds(failed, { status: 'waiting' })).toEqual(['waiting']);
		expect(kinds(failed, { status: 'reading' })).toEqual([]);
	});

	it('is that nobody knows where its text stands, once a model has read it that does not say so', () => {
		const block = { id: 'group-1', name: 'Text 1', lineIds: [], collapsed: false };
		const [ofPage, ofRegion] = ['read-1', 'read-2'].map((readId) => ({ ...block, readId }));
		const reads = [read({}), read({ id: 'read-2', whole: false })];
		expect(kinds(page({ groups: [ofPage], reads }))).toEqual(['placeless']);
		// A region that a person drew has a place, and the rest has none still.
		expect(kinds(page({ groups: [ofPage, { ...ofRegion, rect }], reads }))).toEqual(['placeless']);
		expect(kinds(page({ groups: [ofPage, { ...ofPage, rect }], reads }))).toEqual([]);
		expect(kinds(page({ groups: [ofPage], reads }), { status: 'reading' })).toEqual([]);
		const regionFirst = reads.toReversed();
		expect(kinds(page({ groups: [{ ...ofRegion, rect }, ofPage], reads: regionFirst }))).toEqual([
			'placeless',
		]);
		// One block that broke off is no page without places, and neither are the regions of a line model.
		const stopped = page({ groups: [ofPage], reads: [read({ status: 'stopped' })] });
		expect(kinds(stopped)).toEqual(['stopped']);
		expect(kinds(page({ groups: [block] }))).toEqual([]);
	});

	it('knows whether a model that did not say where the text stands had been asked for it', () => {
		const block = {
			id: 'group-1',
			name: 'Text 1',
			lineIds: [],
			collapsed: false,
			readId: 'read-1',
		};
		const noted = (prompt?: OwnPrompt) =>
			notesOn(page({ groups: [block], reads: [read(prompt ? { prompt } : {})] }), {
				status: 'read',
				phase: 'ready',
			});
		expect(noted()).toEqual([{ kind: 'placeless', wasAsked: false }]);
		expect(noted({ words: 'Läs.' })).toEqual([{ kind: 'placeless', wasAsked: false }]);
		expect(noted({ asRegions: true })).toEqual([{ kind: 'placeless', wasAsked: true }]);
	});

	it('is what could not be read, and which part of the page that was', () => {
		const region = read({ whole: false, status: 'error', failure: odd });
		expect(notesOn(page({ reads: [region] }), { status: 'partly', phase: 'ready' })).toEqual([
			{ kind: 'failed', failure: odd, read: region, kept: false },
		]);
		expect(kinds(page({ failure: odd }))).toEqual(['failed']);
	});

	it('is that the former text is still there, and why', () => {
		expect(kinds(page(), { setback: { why: 'nothing' } })).toEqual(['setback']);
		expect(kinds(page(), { setback: { why: 'stopped' } })).toEqual([]);
		const [note] = notesOn(page(), {
			status: 'read',
			phase: 'ready',
			setback: { why: 'failed', failure: odd },
		});
		expect(note).toEqual({ kind: 'failed', failure: odd, read: undefined, kept: true });
	});

	it('says once what is wrong with the engine, and what else is wrong with the page', () => {
		const phase = 'failed';
		const setback = { why: 'failed', failure: full } as const;
		expect(kinds(page({ failure: full }), { phase })).toEqual(['engine']);
		expect(kinds(page(), { phase, setback })).toEqual(['engine', 'setback']);
		expect(kinds(page({ failure: odd }), { phase })).toEqual(['engine', 'failed']);
	});

	it('is once that the text is not all there is, and at what size it was read', () => {
		const reads = [
			read({ status: 'stopped' }),
			read({ status: 'stopped' }),
			read({ status: 'incomplete' }),
			read({ scaledTo: 1200 }),
		];
		expect(kinds(page({ reads }))).toEqual(['stopped', 'incomplete', 'scaled']);
	});
});
