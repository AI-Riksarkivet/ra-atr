import { expect, it } from 'vitest';
import type { ImageDocument } from '#lib/types.ts';
import { failureInWords } from './failure-in-words.ts';

const page = (about: object) => ({ groups: [], lines: [], ...about }) as unknown as ImageDocument;

it('a page that could not be read says why: in the app’s words where it has some, or the program’s own', () => {
	const failure = { detail: 'Internal Server Error' };
	expect(failureInWords(page({ failure }))).toBe('Internal Server Error');
	expect(failureInWords(page({ reads: [{ status: 'error', failure }] }))).toBe(
		'Internal Server Error',
	);
	const full = page({ failure: { trouble: 'busy', detail: '503' } });
	expect(failureInWords(full)).toBe('The server cannot read right now');
	expect(failureInWords(page({ reads: [{ status: 'done' }] }))).toBe('');
});
