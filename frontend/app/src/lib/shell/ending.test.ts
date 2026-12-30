import { describe, expect, it } from 'vitest';
import { endingOf, type EndedPage } from './ending.ts';

const page = (its: Partial<EndedPage> = {}): EndedPage => ({ number: 3, result: 'read', ...its });

describe('the end of a reading', () => {
	it('of one page says how that went', () => {
		expect(endingOf([page()])).toEqual({ kind: 'success', title: 'Page 3 is read' });
		expect(endingOf([page({ result: 'failed' })])).toMatchObject({
			kind: 'error',
			title: 'Page 3 could not be read',
		});
		expect(endingOf([page({ result: 'partly' })])).toMatchObject({
			kind: 'warning',
			title: 'Page 3 is read, but not all of it',
		});
	});

	it('says how many lines were left out as guesses, of all pages together', () => {
		expect(endingOf([page({ guesses: 1 })]).description).toMatch(/^1 line was left out/);
		expect(endingOf([page({ guesses: 2 }), page(), page({ guesses: 3 })])).toMatchObject({
			kind: 'success',
			description: '5 lines were left out: the model had only guessed them',
		});
		expect(endingOf([page({ guesses: 0 })]).description).toBeUndefined();
	});

	it('says why pages could not be read, where that is one reason for all of them', () => {
		const failed = page({ result: 'failed', why: 'Internal Server Error' });
		expect(endingOf([failed])).toEqual({
			kind: 'error',
			title: 'Page 3 could not be read',
			description: 'Internal Server Error',
		});
		expect(endingOf([failed, failed])).toEqual({
			kind: 'error',
			title: '2 pages could not be read',
			description: 'Internal Server Error',
		});
		expect(endingOf([page(), failed])).toMatchObject({
			title: '1 page is read',
			description: '1 page could not be read: Internal Server Error',
		});
		// Each page says its own.
		const other = page({ result: 'failed', why: 'Not enough memory' });
		expect(endingOf([failed, other])).toEqual({
			kind: 'error',
			title: '2 pages could not be read',
		});
	});

	it('of one page that has its former text still says so, and why', () => {
		const { kind, title, description } = endingOf([page({ setback: 'corrected' })]);
		expect([kind, title]).toEqual(['warning', 'Page 3 was not read again']);
		expect(description).toContain('you have corrected, checked or tagged');
	});

	it('of several counts them, and says how many went otherwise', () => {
		expect(endingOf([page(), page()])).toEqual({ kind: 'success', title: '2 pages are read' });
		const { kind, title, description } = endingOf([
			page(),
			page({ result: 'partly' }),
			page({ result: 'failed' }),
			page({ setback: 'failed' }),
			page({ setback: 'corrected', result: 'partly' }),
		]);
		expect([kind, title]).toEqual(['warning', '2 pages are read']);
		expect(description?.split('. ')).toEqual([
			'1 of them is incomplete',
			'1 page could not be read',
			'2 pages were not read again and have their former text',
		]);
	});

	it('of several of which none was read says first what became of them', () => {
		const failed = page({ result: 'failed' });
		expect(endingOf([failed, failed])).toEqual({
			kind: 'error',
			title: '2 pages could not be read',
		});
		const kept = page({ setback: 'nothing' });
		expect(endingOf([kept, kept])).toMatchObject({
			kind: 'warning',
			title: '2 pages were not read again and have their former text',
		});
		expect(endingOf([failed, kept])).toMatchObject({
			kind: 'warning',
			title: '1 page could not be read',
			description: '1 page was not read again and has its former text',
		});
	});
});
