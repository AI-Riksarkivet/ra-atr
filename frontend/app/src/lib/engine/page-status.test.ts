import { describe, expect, it } from 'vitest';
import type { ImageDocument, PageRead } from '#lib/types.ts';
import { canBeChecked, foundNothing, isChecked, resultOf, wantsReading } from './page-status.ts';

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
	});
});
