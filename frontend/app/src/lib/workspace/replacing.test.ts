import { beforeEach, describe, expect, it } from 'vitest';
import { PageText } from '@ra-atr/document';
import { edits } from '#lib/library/edits.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import type { Line } from '#lib/types.ts';
import {
	formsOf,
	hasCaseOf,
	isMeant,
	placesOf,
	placesWithin,
	replacementsFor,
	typedAs,
	whyNot,
	writtenIn,
	type Place,
} from './replacing.ts';
import { ALL_TEXT, type TextFilter } from './text-filter.ts';

let volume: Volume;

/** The volume's pages with these lines, each page as one region. */
function write(...pages: (string | Partial<Line>)[][]): void {
	for (const [i, lines] of pages.entries()) {
		const page = volume.pages[i]!;
		page.lines = lines.map((of, id) => ({
			id,
			bbox: { x: 0, y: 50 * id, w: 900, h: 40, confidence: 1 },
			text: '',
			confidence: 0.9,
			complete: true,
			...(typeof of === 'string' ? { text: of } : of),
		}));
		page.groups = [
			{ id: 'group-1', name: 'text', lineIds: page.lines.map(({ id }) => id), collapsed: false },
		];
	}
}

const find = (query: string): Place[] =>
	placesOf(
		volume.pages.map((page) => ({ page, text: new PageText(page) })),
		query,
	);
const texts = () => volume.pages.map(({ lines }) => lines.map(({ text }) => text));

beforeEach(() => {
	library.remove('R1');
	const size = { width: 1000, height: 1000 };
	const pages = [1, 2, 3].map((number) => ({ number, size }));
	volume = library.addArchive({ id: 'R1', title: 'Volume', pages });
});

describe('the places of a word in a volume', () => {
	it('are only those that the filter lets through', () => {
		write(['silver', { text: 'silver', edited: true }], ['silver']);
		volume.pages[1]!.groups = [{ ...volume.pages[1]!.groups[0]!, blockClass: 'marginalia' }];
		const within = (only: Partial<TextFilter>) =>
			placesWithin(find('silver'), { ...ALL_TEXT, ...only }).map(({ page, line }) => [
				page.pageNumber,
				line,
			]);
		expect(within({})).toHaveLength(3);
		expect(within({ kinds: ['marginalia'] })).toEqual([[2, 0]]);
		expect(within({ states: ['corrected'] })).toEqual([[1, 1]]);
		expect(within({ kinds: ['marginalia'], states: ['corrected'] })).toEqual([]);
	});

	it('are told one by one, with what each is written as', () => {
		write(['en zing', 'zing och Zing'], [], ['zink zing']);
		expect(
			find('zing').map(({ page, number, written, range }) => [
				page.pageNumber,
				number,
				written,
				range[0],
			]),
		).toEqual([
			[1, 1, 'zing', 3],
			[1, 2, 'zing', 0],
			[1, 2, 'Zing', 9],
			[3, 1, 'zing', 5],
		]);
	});

	it('are picked by themselves only where nothing else can be meant', () => {
		write(['kvarn Kvarn kvarnen qwarn', { text: 'kvarn', checked: true }, 'kvarn-', 'huset']);
		expect(find('kvarn').map((place) => [place.written, isMeant(place)])).toEqual([
			['kvarn', true],
			['Kvarn', true],
			// A part of a longer word.
			['kvarn', false],
			// Another spelling.
			['qwarn', false],
			// A person has found it right.
			['kvarn', false],
			// It goes on in the next line.
			['kvarn', false],
		]);
	});

	it('are left alone where they go over the end of a cell, or into a third line', () => {
		write(['en gam¬', 'mal kvarn', 'Anna\tBerg', 'till¬', 'sam¬', 'mans']);
		volume.pages[0]!.groups[0]!.blockClass = 'Table';
		expect(find('anna berg').map(({ leftAlone }) => leftAlone)).toEqual(['cells']);
		volume.pages[0]!.groups[0]!.blockClass = 'Text';
		expect(find('tillsammans').map(({ leftAlone }) => leftAlone)).toEqual(['cut']);
		expect(find('gammal').map(({ leftAlone, written }) => [leftAlone, written])).toEqual([
			[null, 'gammal'],
		]);
		expect(find('kvarn').map(({ leftAlone }) => leftAlone)).toEqual([null]);
	});

	it('are others once their line says something else', () => {
		write(['en zing', 'zing']);
		const before = find('zing').map(({ key }) => key);
		volume.pages[0]!.lines[0]!.text = 'en zing till';
		const now = find('zing').map(({ key }) => key);
		expect(now[0]).not.toBe(before[0]);
		expect(now[1]).toBe(before[1]);
	});

	it('are together by how near they come to what was typed, each with what stands there', () => {
		write(['qwarn qwarn kvarnen', 'Kvarn kvarn kvarn']);
		expect(
			formsOf(find('kvarn')).map(({ how, places, such }) => [how, places.length, such]),
		).toEqual([
			['word', 3, ['Kvarn', 'kvarn']],
			['spelling', 2, ['qwarn']],
			['within', 1, ['kvarnen']],
		]);
	});
});

describe('the capitals of a place', () => {
	const those = (query: string) =>
		find(query)
			.filter((place) => hasCaseOf(place, query))
			.map(({ written }) => written);

	it('are those of the search, or not', () => {
		write(['Berg berg BERG']);
		expect(find('Berg')).toHaveLength(3);
		expect(those('Berg')).toEqual(['Berg']);
		expect(those('berg')).toEqual(['berg']);
		expect(those('BERG')).toEqual(['BERG']);
	});

	it('are told in other spellings by how the word begins', () => {
		write(['Wexiö wexiö WEXIÖ Växjö']);
		expect(those('Växjö')).toEqual(['Wexiö', 'Växjö']);
	});
});

describe('what comes to stand there', () => {
	const as = (written: string, query: string, by: string) => writtenIn({ written }, query, by);

	it('has the capitals of the place, where the search was typed without', () => {
		expect(as('zing', 'zing', 'zink')).toBe('zink');
		expect(as('Zing', 'zing', 'zink')).toBe('Zink');
		expect(as('ZING', 'zing', 'zink')).toBe('ZINK');
		expect(as('Öfver', '"öfver"', 'över')).toBe('Över');
	});

	it('is as it was typed, where that says what capitals are meant', () => {
		expect(as('johanson', 'johanson', 'Johansson')).toBe('Johansson');
		expect(as('Zing', 'Zing', 'zink')).toBe('zink');
		expect(as('N', 'n', 'nr')).toBe('Nr');
	});

	it('has one blank between two words, and no end of a line', () => {
		expect(typedAs('  den \t gamla\nkvarn ')).toBe('den gamla kvarn');
	});

	it('is nothing new where the same stands there', () => {
		write(['zink Zing', 'gam¬', 'mal']);
		const [there, other] = find('zink | zing');
		expect(whyNot(there!, 'zink | zing', 'zink')).toBe('same');
		expect(whyNot(other!, 'zink | zing', 'zink')).toBeNull();
		expect(whyNot(there!, 'zink | zing', '')).toBeNull();
		expect(whyNot(find('gammal')[0]!, 'gammal', 'gammal')).toBe('same');
		expect(whyNot(find('gammal')[0]!, 'gammal', 'ny')).toBeNull();
		// Of one letter there are no two halves.
		expect(whyNot(find('gammal')[0]!, 'gammal', 'å')).toBe('cut');
	});
});

it('one that goes over the end of a line is replaced in both, as one place, and comes back at once', () => {
	write(['Mom-', 'mouth den 29', 'Anna', 'Berg']);
	const before = texts();
	const told: number[] = [];
	edits.ontogether = ({ places }) => told.push(places);
	edits.replace('R1', replacementsFor(find('mommouth'), 'mommouth', 'monmouth'));
	expect(texts()[0]).toEqual(['Mon-', 'mouth den 29', 'Anna', 'Berg']);
	expect(told).toEqual([1]);
	edits.ontogether = null;
	edits.replace('R1', replacementsFor(find('anna berg'), 'anna berg', 'Hanna Bergh'));
	expect(texts()[0]).toEqual(['Mon-', 'mouth den 29', 'Hanna', 'Bergh']);
	edits.undo(volume.pages[0]!);
	edits.undo(volume.pages[0]!);
	expect(texts()).toEqual(before);
});

it('only what was picked is replaced, also of two in a line, and comes back at once', () => {
	write(['zing och Zing och zing', 'zingen'], ['ingen zing']);
	const before = texts();
	const [first, , third, , last] = find('zing');
	edits.replace('R1', replacementsFor([first!, third!, last!], 'zing', 'zinkplåt'));
	expect(texts()).toEqual([['zinkplåt och Zing och zinkplåt', 'zingen'], ['ingen zinkplåt'], []]);
	edits.undo(volume.pages[1]!);
	expect(texts()).toEqual(before);
});
