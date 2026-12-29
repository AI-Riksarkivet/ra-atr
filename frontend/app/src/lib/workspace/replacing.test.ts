import { beforeEach, describe, expect, it } from 'vitest';
import { PageText } from '@ra-atr/document';
import { edits } from '#lib/library/edits.svelte.ts';
import { library, type Volume } from '#lib/library/library.svelte.ts';
import type { Line } from '#lib/types.ts';
import {
	formsOf,
	isMeant,
	placesOf,
	replacementsFor,
	typedAs,
	whyNot,
	writtenIn,
	type Place,
} from './replacing.ts';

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

	it('are left alone where they go over the end of a line or of a cell', () => {
		write(['en gam¬', 'mal kvarn', 'Anna\tBerg']);
		volume.pages[0]!.groups[0]!.blockClass = 'Table';
		expect(find('anna berg').map(({ leftAlone }) => leftAlone)).toEqual(['cells']);
		volume.pages[0]!.groups[0]!.blockClass = 'Text';
		expect(find('gammal').map(({ leftAlone }) => leftAlone)).toEqual(['cut']);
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

	it('are together by how they are written, what is meant first', () => {
		write(['qwarn qwarn kvarnen', 'Kvarn kvarn kvarn']);
		expect(
			formsOf(find('kvarn')).map(({ written, isWhole, places }) => [
				written,
				isWhole,
				places.length,
			]),
		).toEqual([
			['kvarn', true, 2],
			['Kvarn', true, 1],
			['kvarn', false, 1],
			['qwarn', true, 2],
		]);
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
		expect(whyNot(find('gammal')[0]!, 'gammal', 'ny')).toBe('cut');
	});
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
