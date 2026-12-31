import { describe, expect, it } from 'vitest';
import type { OwnPrompt } from '@ra-atr/reading';
import type { ImageDocument, PageRead } from '#lib/types.ts';
import {
	canBeChecked,
	foundNothing,
	guessesOf,
	isAsReadBy,
	isChecked,
	resultOf,
	wantsReading,
} from './page-status.ts';

const line = (complete: boolean, edited = false) => ({ text: 'a', complete, edited });
const read = (status: PageRead['status']) => ({ status });

/** A page with these lines in one group, and none without lines. */
function page(lines: ReturnType<typeof line>[], more: Record<string, unknown> = {}): ImageDocument {
	const groups = lines.length > 0 ? [{ id: 'group-1' }] : [];
	return { groups, lines, ...more } as unknown as ImageDocument;
}

describe('the result of a page', () => {
	it.each([
		['nothing was tried', page([]), 'unread', true],
		['every line is read', page([line(true)]), 'read', false],
		['a frame was drawn to write in', page([], { groups: [{ id: 'group-1' }] }), 'unread', true],
		[
			'a model found a region without text',
			page([], { groups: [{ id: 'group-1', model: 'm' }] }),
			'read',
			false,
		],
		['some lines are not read yet', page([line(true), line(false)]), 'partly', true],
		['the reading failed', page([], { failure: { detail: 'why' } }), 'failed', true],
		['a read of the page reader failed', page([], { reads: [read('error')] }), 'failed', true],
		[
			'a region was read and another failed',
			page([line(true)], { reads: [read('error')] }),
			'partly',
			true,
		],
		['the reading was stopped', page([line(true)], { reads: [read('stopped')] }), 'partly', true],
		['the pipeline found no text', page([], { nothingFound: true }), 'read', false],
		['the page reader found no text', page([], { reads: [read('done')] }), 'read', false],
	] as const)('%s', (_, document, result, again) => {
		expect(resultOf(document)).toBe(result);
		expect(wantsReading(document)).toBe(again);
	});

	it('does not read again what a person has written in, though a part is missing', () => {
		expect(wantsReading(page([line(true, true), line(false)]))).toBe(false);
	});

	it('does not read again a page that was cut off: it would be cut off at the same place', () => {
		const cut = page([line(true)], { reads: [read('incomplete')] });
		expect(resultOf(cut)).toBe('partly');
		expect(wantsReading(cut)).toBe(false);
	});

	it('can be checked where nothing is left to be read, also what a model has not come to the end of', () => {
		const seen = line(true, true);
		const said = (one: ImageDocument) => [canBeChecked(one), isChecked(one)];
		expect(said(page([seen, line(true)]))).toEqual([true, false]);
		expect(said(page([seen, seen]))).toEqual([true, true]);
		expect(said(page([seen], { reads: [read('incomplete')] }))).toEqual([true, true]);
		expect(said(page([seen, line(false)]))).toEqual([false, false]);
		expect(said(page([seen], { reads: [read('stopped')] }))).toEqual([false, false]);
		expect(said(page([seen], { reads: [read('done'), read('error')] }))).toEqual([false, false]);
		expect(said(page([], { reads: [read('done')] }))).toEqual([false, false]);
	});

	it('says that there is no text only of a page that was read', () => {
		expect(foundNothing(page([]))).toBe(false);
		expect(foundNothing(page([], { reads: [read('error')] }))).toBe(false);
		expect(foundNothing(page([], { reads: [read('done')] }))).toBe(true);
		// A frame that was drawn on it since is as empty as the page.
		const framed = page([], { reads: [read('done')], groups: [{ id: 'group-1' }] });
		expect([foundNothing(framed), resultOf(framed)]).toEqual([true, 'read']);
	});
});

describe('a page that a model would only say the same of again', () => {
	const [model, other] = ['Gabriel/diffu-nemotron-parse-htr', 'nvidia/Nemotron-3.5-Parse'];
	const by = (...models: (string | undefined)[]) => ({
		groups: models.map((model, i) => ({ id: `group-${i}`, model })),
	});
	const isAsRead = (more: Record<string, unknown>, lines = [line(true)]) =>
		isAsReadBy(page(lines, more), model);

	it('is one that it alone has read, here or on a server', () => {
		expect(isAsRead(by(model, model))).toBe(true);
		expect(isAsRead(by('swemotron-htr'))).toBe(true);
		// A region that a person has drawn and written has no model.
		expect(isAsRead(by(model, undefined))).toBe(true);
		expect(isAsRead(by(other))).toBe(false);
		expect(isAsRead(by(model, other))).toBe(false);
		expect(isAsRead(by(undefined))).toBe(false);
	});

	it('is one on which it has found nothing', () => {
		const found = (model: string) => isAsRead({ reads: [{ ...read('done'), model }] }, []);
		expect([found(model), found(other)]).toEqual([true, false]);
	});

	it('is none that it was asked in other words for, or in another form', () => {
		const words = 'Läs sidan.';
		const asked = (prompt?: OwnPrompt) => ({
			...by(model),
			reads: [{ ...read('done'), model, ...(prompt && { prompt }) }],
		});
		const isAsReadWith = (then?: OwnPrompt, now?: OwnPrompt) =>
			isAsReadBy(page([line(true)], asked(then)), model, now);
		expect(isAsReadWith()).toBe(true);
		expect(isAsReadWith({ words }, { words })).toBe(true);
		expect(isAsReadWith(undefined, { words })).toBe(false);
		expect(isAsReadWith({ words })).toBe(false);
		expect(isAsReadWith({ words: '' })).toBe(false);
		expect(isAsReadWith({ words, asRegions: true }, { words })).toBe(false);
		expect(isAsReadWith(undefined, { asRegions: true })).toBe(false);
		// A table on it was asked for in words of its own.
		const [first] = asked({ words }).reads;
		const both = { ...by(model), reads: [first, { ...read('done'), model, asTable: true }] };
		expect(isAsReadBy(page([line(true)], both), model, { words })).toBe(true);
	});

	it('is none that is not what it has read, to the end', () => {
		expect(isAsRead(by(model), [line(true), line(true, true)])).toBe(false);
		expect(isAsRead(by(model), [line(true), line(false)])).toBe(false);
		expect(isAsRead({ ...by(model), reads: [read('stopped')] })).toBe(false);
		// What was corrected before it was saved does not say so in every file.
		expect(isAsRead({ ...by(model), made: { at: 1, file: '0001.xml' } })).toBe(false);
		expect(isAsRead({ ...by(model), made: { at: 1 } })).toBe(true);
	});
});

describe('What the page reader only guessed', () => {
	const guessed = (...of: [text: string, confidence: number][]) =>
		guessesOf(of.map(([text, confidence]) => ({ text, confidence }))).map(({ text }) => text);

	it('is what it hardly believes in on a page that has little else', () => {
		expect(guessed(['1500000', 0.02], ['160000', 0.18])).toEqual(['1500000', '160000']);
		expect(guessed(['Namn och yrke', 0.7], ['En', 0.01], ['', 0.9], ['En', 0.04])).toEqual([
			'En',
			'En',
		]);
	});

	it('is no line that is hard to read among others, and none of which nothing is known', () => {
		expect(guessed(['204.', 0.7])).toEqual([]);
		expect(guessed(['skolråd den 12 Maj', 0.98], ['Justeradt', 0.1], ['Ordf.', 0.6])).toEqual([]);
		expect(guessed(['Lij', 0])).toEqual([]);
		expect(guessed()).toEqual([]);
	});
});
