/** What the export window tells of the pages that are not whole. */
import { afterEach, expect, it } from 'vitest';
import { setLocale } from '#lib/i18n.svelte.ts';
import type { ImageDocument, Line } from '#lib/types.ts';
import { readInPart, whatIsShown, withoutPicture } from './export-in-words.ts';

afterEach(() => setLocale('en'));

const numbered = (count: number) =>
	Array.from({ length: count }, (_, i) => ({ pageNumber: i + 1 }) as ImageDocument);

it('the pages without a picture are named, and of many the first ones', () => {
	expect(withoutPicture(numbered(1), 'pdf')).toMatch(/ page 1 has no picture /);
	expect(withoutPicture(numbered(5), 'pdf')).toMatch(/ 5 pages .*: 1, 2, 3, 4, and 5\./);
	expect(withoutPicture(numbered(1205), 'pdf')).toMatch(
		/ 1,205 pages .*: 1, 2, 3, 4, 5, and 1,200 more\./,
	);
	// Without its picture a line is of no use there.
	expect(withoutPicture(numbered(1), 'training')).toMatch(/ the lines of page 1 are not in it/);
	setLocale('sv');
	expect(withoutPicture(numbered(7), 'pdf')).toMatch(/ 7 sidor .*: 1, 2, 3, 4, 5 och 2 till\./);
});

it('one page is shown, and it is said how many there are and whether they become one file', () => {
	const pages = numbered(1205);
	expect(whatIsShown(pages[3]!, pages, true)).toBe('Page 4 is shown. The file has 1,205 pages.');
	expect(whatIsShown(pages[0]!, pages.slice(0, 2), false)).toMatch(
		/^Page 1 is shown\. Each of the 2 pages gets a file of its own/,
	);
	setLocale('sv');
	expect(whatIsShown(pages[3]!, pages.slice(0, 12), true)).toMatch(/^Sidan 4 visas\. .* 12 sidor/);
	// Where there is no other, nothing has to be said.
	expect(whatIsShown(pages[0]!, pages.slice(0, 1), true)).toBeNull();
});

it('the pages that were read only in part are named, but not those that a person has found right', () => {
	const pageOf = (pageNumber: number, line: Partial<Line>, status = 'done') =>
		({
			pageNumber,
			groups: [{ id: 'group-1' }],
			lines: [{ text: 'jag', complete: true, ...line }],
			reads: [{ status }],
		}) as unknown as ImageDocument;
	const whole = pageOf(1, {});
	const cut = pageOf(2, { complete: false, failed: 'out of memory' });
	const long = pageOf(3, {}, 'incomplete');
	expect(readInPart([whole])).toBeNull();
	expect(readInPart([whole, cut])).toMatch(/^Page 2 was only read in part\./);
	expect(readInPart([whole, cut, long])).toMatch(/^2 pages were only read in part: 2 and 3\./);
	expect(readInPart([pageOf(3, { checked: true }, 'incomplete')])).toBeNull();
});
