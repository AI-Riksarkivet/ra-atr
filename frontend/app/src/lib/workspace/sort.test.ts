import { expect, it } from 'vitest';
import { beginWith, BY_NUMBER, figureInWords, inOrder } from './gallery-sort.ts';
import { sorted } from './sort.ts';

it('what has no figure is last both ways, and those that are alike stay as they were', () => {
	const all = [
		{ id: 'a', n: 2 },
		{ id: 'b', n: null },
		{ id: 'c', n: 1 },
		{ id: 'd', n: 2 },
	];
	const ids = (down: boolean) => sorted(all, ({ n }) => n, down).map(({ id }) => id);
	expect(ids(false).join('')).toBe('cadb');
	expect(ids(true).join('')).toBe('adcb');
});

const page = (pageNumber: number, certainty: number | null, unsure: number | null) => ({
	pageNumber,
	certainty,
	unsure,
	length: 10,
	regions: 1,
	notes: 0,
});
const scans = [
	[page(1, 90, 2)],
	[page(2, 95, 2), page(2, 60, 3)],
	[page(3, null, null)],
	[page(4, 80, 4)],
];
const numbers = (sort: typeof BY_NUMBER) =>
	inOrder(scans, sort).map(([{ pageNumber }]) => pageNumber);

it('the two pages of a scan stay together: by the less sure of them, and by their unsure lines together', () => {
	expect(numbers(BY_NUMBER)).toEqual([1, 2, 3, 4]);
	expect(numbers(beginWith('certainty'))).toEqual([2, 4, 1, 3]);
	expect(numbers(beginWith('unsure'))).toEqual([2, 4, 1, 3]);
	expect(numbers({ by: 'unsure', down: false })).toEqual([1, 4, 2, 3]);
});

it('a card says what the pages are sorted by, unless it does so anyway', () => {
	const [[first], , [unread]] = scans;
	expect(figureInWords(first, 'unsure')).toEqual({ n: 2, said: '2 unsure lines' });
	expect(figureInWords(first, 'certainty')).toBeNull();
	expect(figureInWords(unread, 'unsure')).toBeNull();
});
