import { expect, it } from 'vitest';
import { inReader, READER_NAME, readerIn } from './wire.ts';

it('the text says the name of its reader, and the reader finds it there', () => {
	const name = '0123456789abcdef';
	expect(readerIn(`Anno 1688\n\n${inReader(name)}`)).toBe(name);
	expect(name).toMatch(READER_NAME);
	// What was read on the page comes before it.
	expect(readerIn(`reader aaaaaaaaaaaaaaaa\n\n${inReader(name)}`)).toBe(name);
	expect(readerIn('Anno 1688')).toBeNull();
});
